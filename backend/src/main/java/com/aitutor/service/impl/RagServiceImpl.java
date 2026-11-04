package com.aitutor.service.impl;

import com.aitutor.ai.AiChatResult;
import com.aitutor.ai.AiStreamConsumer;
import com.aitutor.ai.AiMessage;
import com.aitutor.ai.AiPromptBuilder;
import com.aitutor.ai.DeepSeekClient;
import com.aitutor.ai.RagKeywordScorer;
import com.aitutor.ai.RagFollowUpResolver;
import com.aitutor.config.RagProperties;
import com.aitutor.agent.AgentContracts.Context;
import com.fasterxml.jackson.databind.JsonNode;
import com.aitutor.dto.RagChatRequest;
import com.aitutor.entity.AiCallLog;
import com.aitutor.entity.ChatHistory;
import com.aitutor.entity.Conversation;
import com.aitutor.entity.DocumentChunk;
import com.aitutor.entity.LearningDocument;
import com.aitutor.exception.AiServiceException;
import com.aitutor.exception.BusinessException;
import com.aitutor.mapper.AiCallLogMapper;
import com.aitutor.mapper.ChatHistoryMapper;
import com.aitutor.mapper.ConversationMapper;
import com.aitutor.mapper.DocumentChunkMapper;
import com.aitutor.security.UserContext;
import com.aitutor.service.RagService;
import com.aitutor.service.ConversationDocumentBinding;
import com.aitutor.service.RagCitationService;
import com.aitutor.service.LearningFlowGuard;
import com.aitutor.vo.RagChatVO;
import com.aitutor.vo.RagSourceVO;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import com.aitutor.ai.DeepSeekProperties;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.core.JsonProcessingException;
import java.util.UUID;
import java.util.Objects;

import java.time.LocalDateTime;
import java.util.Comparator;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
public class RagServiceImpl implements RagService {

    private static final String ROLE_SYSTEM = "system";
    private static final String ROLE_USER = "user";
    private static final String ROLE_ASSISTANT = "assistant";
    private static final String MODE_RAG = "rag";
    private static final String PROVIDER_DEEPSEEK = "DeepSeek";
    private static final String REQUEST_TYPE_RAG_CHAT = "rag_chat";

    private final ConversationDocumentBinding documentBinding;
    private final DocumentChunkMapper documentChunkMapper;
    private final ConversationMapper conversationMapper;
    private final ChatHistoryMapper chatHistoryMapper;
    private final AiCallLogMapper aiCallLogMapper;
    private final DeepSeekClient deepSeekClient;
    private final AiPromptBuilder aiPromptBuilder;
    private final RagProperties ragProperties;
    private final RagCitationService citationService;
    private final LearningFlowGuard flowGuard;

    private final TransactionTemplate transactions;
    private final ObjectMapper objectMapper;
    private final DeepSeekProperties modelProperties;
    private final com.aitutor.agent.PythonAgentGateway agentGateway;
    private final com.aitutor.agent.PythonAgentClient agentClient;

    public RagServiceImpl(ConversationDocumentBinding documentBinding,
                          DocumentChunkMapper documentChunkMapper,
                          ConversationMapper conversationMapper,
                          ChatHistoryMapper chatHistoryMapper,
                          AiCallLogMapper aiCallLogMapper,
                          DeepSeekClient deepSeekClient,
                          AiPromptBuilder aiPromptBuilder,
                          RagProperties ragProperties,
                          RagCitationService citationService, PlatformTransactionManager transactionManager,
                          ObjectMapper objectMapper, DeepSeekProperties modelProperties, LearningFlowGuard flowGuard,
                          com.aitutor.agent.PythonAgentGateway agentGateway, com.aitutor.agent.PythonAgentClient agentClient) {
        this.agentGateway=agentGateway;
        this.agentClient=agentClient;
        this.flowGuard = flowGuard;
        this.transactions = new TransactionTemplate(transactionManager);
        this.objectMapper = objectMapper;
        this.modelProperties = modelProperties;
        this.documentBinding = documentBinding;
        this.documentChunkMapper = documentChunkMapper;
        this.conversationMapper = conversationMapper;
        this.chatHistoryMapper = chatHistoryMapper;
        this.aiCallLogMapper = aiCallLogMapper;
        this.deepSeekClient = deepSeekClient;
        this.aiPromptBuilder = aiPromptBuilder;
        this.ragProperties = ragProperties;
        this.citationService = citationService;
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public LessonContext retrieveForLesson(Long conversationId, String topic) {
        Long userId = UserContext.getRequired().getId();
        Conversation conversation = requireOwnedRagConversation(userId, conversationId);
        List<Long> ids = documentBinding.documentIds(conversation);
        if (ids.isEmpty()) throw new BusinessException(400, "请先为当前会话选择教材。");
        var documents = documentBinding.validateForLesson(userId, ids);
        var chunks = retrieveChunks(topic, documents);
        if (chunks.isEmpty()) throw new BusinessException(400, "所选教材中没有找到相关资料，请补充教材或换个更具体的主题。");
        String context = buildSourceContext(chunks);
        if (context.length() > 4000) throw new BusinessException(400, "相关资料篇幅过长，请缩小学习主题或减少所选教材。");
        return new LessonContext(context, List.copyOf(ids), toSources(chunks));
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public void validateLessonDocuments(Long conversationId, List<Long> expectedIds) {
        Long userId = UserContext.getRequired().getId();
        var conversation = requireOwnedRagConversation(userId, conversationId);
        if (expectedIds == null || expectedIds.isEmpty() || !expectedIds.equals(documentBinding.documentIds(conversation)))
            throw new BusinessException(409, "本轮学习的教材选择已变化，请结束本轮循序学习后重新开始。");
        documentBinding.validateForLesson(userId, expectedIds);
    }

    @Override
    public RagChatVO chat(RagChatRequest request) {
        return chatStream(request, null);
    }

    @Override
    public RagChatVO chatStream(RagChatRequest request, AiStreamConsumer consumer) {
        Long userId = UserContext.getRequired().getId();
        String key = request.getRequestId() == null ? UUID.randomUUID().toString() : request.getRequestId();
        Start start = transactions.execute(tx -> claim(userId, key, request));
        if (start.cached() != null) return start.cached();
        ChatHistory turn = start.turn();
        try {
            Outcome outcome = answer(userId, turn, start.context(), consumer);
            return transactions.execute(tx -> {
                requireOwnedRagConversation(userId, turn.getConversationId());
                ChatHistory current = requestMessage(userId, turn.getConversationId(), key, ROLE_USER);
                requireCurrentAttempt(current, turn);
                RagChatVO reply = outcome.agentResult() == null ? outcome.answer()
                        : agentGateway.finish(current,start.context().agent(),outcome.agentResult());
                ChatHistory assistant = message(userId, turn.getConversationId(), ROLE_ASSISTANT, reply.getAnswer());
                assistant.setRagRequestId(key);
                assistant.setRagSources(citationService.serialize(reply.getSources()));
                chatHistoryMapper.insert(assistant);
                current.setRagStatus("completed");
                chatHistoryMapper.updateById(current);
                if (outcome.model() != null) saveAiCallLog(userId, outcome.model().getPromptTokens(),
                        outcome.model().getCompletionTokens(), "success", null);
                if (outcome.agentResult()!=null) saveAgentCallLog(userId,outcome.agentResult(),null);
                touchConversation(turn.getConversationId());
                return response(current, assistant);
            });
        } catch (RuntimeException ex) {
            try {
                transactions.executeWithoutResult(tx -> {
                    requireOwnedRagConversation(userId, turn.getConversationId());
                    ChatHistory current = requestMessage(userId, turn.getConversationId(), key, ROLE_USER);
                    if (isCurrentAttempt(current, turn)) {
                        current.setRagStatus("failed");
                        chatHistoryMapper.updateById(current);
                        if (start.context().usesAgent()) saveAgentCallLog(userId,null,"教材 Agent 本次执行未完成");
                        else if (ex instanceof AiServiceException) saveAiCallLog(userId, null, null, "failed", ex.getMessage());
                        touchConversation(turn.getConversationId());
                    }
                });
            } catch (RuntimeException persistenceFailure) { ex.addSuppressed(persistenceFailure); }
            throw ex;
        }
    }

    // 会话行锁仅用于短事务；问题和状态先落库，再在事务外调用模型。
    private Start claim(Long userId, String key, RagChatRequest request) {
        Conversation conversation = requireOwnedRagConversation(userId, request.getConversationId());
        flowGuard.requireNoActiveFlow(userId, conversation.getId());
        String question = request.getQuestion().trim();
        int attempt = request.getAttempt() == null ? 1 : request.getAttempt();
        ChatHistory current = requestMessage(userId, conversation.getId(), key, ROLE_USER);
        Context context;
        if (current != null) {
            context = readContext(current);
            if (!question.equals(current.getMessageContent()) || (request.getDocumentIds() != null
                    && !request.getDocumentIds().equals(context.documentIds()))) {
                throw new BusinessException(409, "同一请求不能更换问题或教材，请重新提问");
            }
            if ("completed".equals(current.getRagStatus())) {
                ChatHistory assistant = requestMessage(userId, conversation.getId(), key, ROLE_ASSISTANT);
                if (assistant == null) throw new BusinessException(500, "回答记录不完整");
                return new Start(current, context, response(current, assistant));
            }
            boolean active = "processing".equals(current.getRagStatus())
                    && current.getRagRetryAfter().isAfter(LocalDateTime.now());
            if (active) throw new BusinessException(409, "回答仍在处理中，请稍后检查结果");
            if (attempt != current.getRagAttempt() + 1) {
                if ("failed".equals(current.getRagStatus()) && attempt == current.getRagAttempt())
                    throw new AiServiceException("上次回答失败，请使用重试入口");
                throw new BusinessException(409, "请求状态已变化，请刷新后重试");
            }
            documentBinding.validateDocuments(userId, context.documentIds());
        } else {
            if (attempt != 1) throw new BusinessException(409, "请求不存在，请刷新会话");
            List<Long> ids = request.getDocumentIds() == null ? documentBinding.documentIds(conversation) : request.getDocumentIds();
            if (ids.isEmpty()) throw new BusinessException(400, "请先为当前会话选择教材");
            List<LearningDocument> documents = documentBinding.validateDocuments(userId, ids);
            if (request.getDocumentIds() != null) {
                Conversation update = new Conversation();
                update.setId(conversation.getId()); update.setDocumentIds(documentBinding.serialize(documents));
                conversationMapper.updateById(update);
            }
            if (agentGateway.isEnabled()) {
                if (question.length()>2000) throw new BusinessException(400,"Agent 试验的问题上限为2000字符，请缩短问题。");
                context=new Context(List.copyOf(ids),question,null,"python-v1",recentUserQuestions(userId,conversation.getId()),null);
            } else {
                RagFollowUpResolver.Resolution resolution = resolveQuestion(userId, conversation.getId(), question);
                context = new Context(List.copyOf(ids), resolution.question(), resolution.clarification(),null,null,null);
            }
            current = message(userId, conversation.getId(), ROLE_USER, question);
            current.setRagRequestId(key);
        }
        if (context.usesAgent()) context=context.withAgent(agentGateway.prepare(userId,context.documentIds(),context.agent()));
        try { current.setRagContext(objectMapper.writeValueAsString(context)); }
        catch (JsonProcessingException ex) { throw new BusinessException(500, "无法保存请求上下文"); }
        current.setRagAttempt(attempt);
        current.setRagStatus("processing");
        int timeout = modelProperties.getTimeoutMs() == null ? 60000 : modelProperties.getTimeoutMs();
        current.setRagRetryAfter(LocalDateTime.now().plusSeconds(Math.max(180, (2L * timeout + 30000) / 1000)));
        if (current.getId() == null) chatHistoryMapper.insert(current);
        else chatHistoryMapper.updateById(current);
        touchConversation(conversation.getId());
        return new Start(current, context, null);
    }

    private Context readContext(ChatHistory turn) {
        try { return objectMapper.readValue(turn.getRagContext(), Context.class); }
        catch (JsonProcessingException ex) { throw new BusinessException(500, "请求上下文无法读取"); }
    }

    private ChatHistory requestMessage(Long userId, Long conversationId, String key, String role) {
        return chatHistoryMapper.selectOne(new LambdaQueryWrapper<ChatHistory>()
                .eq(ChatHistory::getUserId, userId).eq(ChatHistory::getConversationId, conversationId)
                .eq(ChatHistory::getRagRequestId, key).eq(ChatHistory::getRole, role).last("LIMIT 1"));
    }

    private boolean isCurrentAttempt(ChatHistory current, ChatHistory turn) {
        return current != null && "processing".equals(current.getRagStatus())
                && Objects.equals(current.getRagAttempt(), turn.getRagAttempt());
    }

    private void requireCurrentAttempt(ChatHistory current, ChatHistory turn) {
        if (!isCurrentAttempt(current, turn)) throw new BusinessException(409, "请求状态已变化，请刷新查看回答");
    }

    private RagChatVO response(ChatHistory turn, ChatHistory assistant) {
        RagChatVO result = new RagChatVO(turn.getConversationId(), assistant.getMessageContent(),
                citationService.restoreMessages(turn.getUserId(), List.of(assistant)).get(0).getSources());
        result.setRequestId(turn.getRagRequestId()); result.setAttempt(turn.getRagAttempt());
        return result;
    }

    private Outcome answer(Long userId, ChatHistory turn, Context context, AiStreamConsumer consumer) {
        if (context.usesAgent()) {
            if (consumer != null) consumer.status("正在检索教材并核验引用…");
            // 每个持久化尝试只分派一次；失败由原协议记录，不回退或自动重发。
            Map<String,Object> request=new LinkedHashMap<>();
            request.put("version","1"); request.put("request_id",turn.getRagRequestId()); request.put("attempt",turn.getRagAttempt());
            request.put("user_id",userId); request.put("conversation_id",turn.getConversationId());
            request.put("document_ids",context.documentIds()); request.put("question",context.question());
            request.put("recent_user_questions",context.recentQuestions()); request.put("scope_version",context.agent().scopeVersion());
            request.put("scope_token",agentGateway.capability(turn,context.agent()));
            return new Outcome(null,null,agentClient.run(request));
        }
        List<LearningDocument> documents = documentBinding.validateDocuments(userId, context.documentIds());
        Long conversationId = turn.getConversationId();
        if (context.clarification() != null) return new Outcome(new RagChatVO(conversationId, context.clarification(), List.of()), null);
        String resolvedQuestion = context.question();
        String contextNote = turn.getMessageContent().equals(resolvedQuestion) ? "" : "本次按“" + resolvedQuestion + "”理解你的追问。\n\n";
        if (consumer != null) consumer.status("正在查找相关教材…");
        List<ScoredChunk> retrievedChunks = retrieveChunks(resolvedQuestion, documents);
        if (retrievedChunks.isEmpty()) return new Outcome(new RagChatVO(conversationId,
                contextNote + "资料中没有找到足够依据，请补充相关资料或换个更具体的问题。", List.of()), null);
        List<AiMessage> modelMessages = List.of(
                new AiMessage(ROLE_SYSTEM, aiPromptBuilder.buildRagPrompt(resolvedQuestion, buildSourceContext(retrievedChunks))),
                new AiMessage(ROLE_USER, resolvedQuestion));
        if (consumer != null) {
            consumer.status("正在根据教材生成回答…");
            if (!contextNote.isEmpty()) consumer.accept(contextNote);
        }
        AiChatResult result = consumer == null ? deepSeekClient.chat(modelMessages)
                : deepSeekClient.stream(modelMessages, consumer);
        return new Outcome(new RagChatVO(conversationId, contextNote + result.getContent(), toSources(retrievedChunks)), result);
    }

    private record Start(ChatHistory turn, Context context, RagChatVO cached) {}
    private record Outcome(RagChatVO answer, AiChatResult model, JsonNode agentResult) {
        Outcome(RagChatVO answer,AiChatResult model) { this(answer,model,null); }
    }

    private List<String> recentUserQuestions(Long userId,Long conversationId) {
        var questions=new ArrayList<>(chatHistoryMapper.selectList(new LambdaQueryWrapper<ChatHistory>()
                .eq(ChatHistory::getUserId,userId).eq(ChatHistory::getConversationId,conversationId).eq(ChatHistory::getRole,ROLE_USER)
                .orderByDesc(ChatHistory::getCreateTime).orderByDesc(ChatHistory::getId).last("LIMIT 10"))
                .stream().filter(message->userId.equals(message.getUserId()) && conversationId.equals(message.getConversationId())
                        && ROLE_USER.equals(message.getRole()) && message.getMessageContent()!=null && !message.getMessageContent().isBlank())
                .map(ChatHistory::getMessageContent).map(text->text.substring(0,Math.min(text.length(),2000))).toList());
        java.util.Collections.reverse(questions);
        return List.copyOf(questions);
    }

    private void saveAgentCallLog(Long userId,JsonNode result,String error) {
        AiCallLog log=new AiCallLog(); log.setUserId(userId); log.setProvider("PythonAgent");
        log.setModelName("python-agent-v1"); log.setRequestType("rag_agent_chat");
        log.setPromptTokens(result==null?0:result.path("prompt_tokens").asInt());
        log.setCompletionTokens(result==null?0:result.path("completion_tokens").asInt());
        log.setStatus(error==null?"success":"failed"); log.setErrorMessage(error); aiCallLogMapper.insert(log);
    }

    private RagFollowUpResolver.Resolution resolveQuestion(Long userId, Long conversationId, String question) {
        if (!RagFollowUpResolver.needsContext(question)) return new RagFollowUpResolver.Resolution(question, null);
        List<String> recentQuestions = chatHistoryMapper.selectList(new LambdaQueryWrapper<ChatHistory>()
                        .eq(ChatHistory::getUserId, userId).eq(ChatHistory::getConversationId, conversationId)
                        .orderByDesc(ChatHistory::getCreateTime).orderByDesc(ChatHistory::getId).last("LIMIT 10"))
                .stream().filter(message -> userId.equals(message.getUserId()) && conversationId.equals(message.getConversationId()))
                .filter(message -> ROLE_USER.equals(message.getRole())).map(ChatHistory::getMessageContent).toList();
        return RagFollowUpResolver.resolve(question, recentQuestions);
    }

    private Conversation requireOwnedRagConversation(Long userId, Long conversationId) {
        Conversation conversation = conversationMapper.selectOne(new LambdaQueryWrapper<Conversation>()
                .eq(Conversation::getId, conversationId)
                .eq(Conversation::getUserId, userId)
                .last("LIMIT 1 FOR UPDATE"));
        if (conversation == null) {
            throw new BusinessException(404, "Conversation not found");
        }
        if (!MODE_RAG.equals(conversation.getMode())) {
            throw new BusinessException(400, "Conversation is not a RAG conversation");
        }
        return conversation;
    }

    private List<ScoredChunk> retrieveChunks(String question, List<LearningDocument> documents) {
        List<Long> documentIds = documents.stream().map(LearningDocument::getId).toList();
        Map<Long, LearningDocument> documentMap = documents.stream()
                .collect(Collectors.toMap(LearningDocument::getId, Function.identity()));
        List<DocumentChunk> chunks = documentChunkMapper.selectList(new LambdaQueryWrapper<DocumentChunk>()
                .in(DocumentChunk::getDocumentId, documentIds)
                .orderByAsc(DocumentChunk::getDocumentId)
                .orderByAsc(DocumentChunk::getChunkIndex));

        List<String> parts = Arrays.stream(question.split("[？?；;]+"))
                .map(String::trim).filter(part -> !part.isEmpty()).toList();
        int topK = normalizedTopK();
        if (parts.size() > 4) return List.of();
        List<List<ScoredChunk>> groups = new ArrayList<>();
        for (String part : parts) {
            List<ScoredChunk> candidates = rankChunks(part, chunks, documentMap, null);
            if (!candidates.isEmpty()) {
                groups.add(candidates);
                continue;
            }
            // 双方分处不同片段时，各自必须有描述；不能只凭名单或另一方的资料补全比较。
            List<String> subjects = RagKeywordScorer.comparisonSubjects(part);
            if (subjects.size() != 2) return List.of();
            for (String subject : subjects) {
                List<ScoredChunk> descriptions = rankChunks(subject, chunks, documentMap, subject);
                if (descriptions.isEmpty()) return List.of();
                groups.add(descriptions);
            }
        }
        Map<Long, ScoredChunk> selected = new LinkedHashMap<>();
        // 先为每个子问题保留证据，再补充高分候选，避免一个问题占满全部引用位置。
        for (List<ScoredChunk> group : groups) selected.putIfAbsent(group.get(0).chunk().getId(), group.get(0));
        if (selected.size() > topK) return List.of();
        for (int position = 1; selected.size() < topK; position++) {
            boolean added = false;
            for (List<ScoredChunk> group : groups) {
                if (position >= group.size()) continue;
                added = true;
                ScoredChunk chunk = group.get(position);
                selected.putIfAbsent(chunk.chunk().getId(), chunk);
                if (selected.size() == topK) break;
            }
            if (!added) break;
        }
        return List.copyOf(selected.values());
    }

    private List<ScoredChunk> rankChunks(String question, List<DocumentChunk> chunks,
                                        Map<Long, LearningDocument> documentMap, String requiredDescription) {
        RagKeywordScorer scorer = new RagKeywordScorer(question, chunks.stream().map(DocumentChunk::getChunkText).toList());
        return chunks.stream()
                .filter(chunk -> requiredDescription == null || RagKeywordScorer.describesSubject(chunk.getChunkText(), requiredDescription))
                .map(chunk -> new ScoredChunk(chunk, documentMap.get(chunk.getDocumentId()), scorer.score(chunk.getChunkText())))
                .filter(scored -> scored.score() > 0)
                .sorted(Comparator.comparingDouble(ScoredChunk::score).reversed())
                .toList();
    }

    private String buildSourceContext(List<ScoredChunk> chunks) {
        StringBuilder builder = new StringBuilder();
        for (int index = 0; index < chunks.size(); index++) {
            ScoredChunk scoredChunk = chunks.get(index);
            builder.append("片段").append(index + 1)
                    .append("｜文档：").append(scoredChunk.document().getFileName())
                    .append("｜chunkIndex：").append(scoredChunk.chunk().getChunkIndex())
                    .append("\n")
                    .append(scoredChunk.chunk().getChunkText())
                    .append("\n\n");
        }
        return builder.toString().trim();
    }

    private List<RagSourceVO> toSources(List<ScoredChunk> chunks) {
        return chunks.stream()
                .map(chunk -> new RagSourceVO(
                        chunk.document().getId(),
                        chunk.document().getFileName(),
                        chunk.chunk().getChunkIndex(),
                        chunk.chunk().getChunkText()))
                .toList();
    }

    private int normalizedTopK() {
        Integer configured = ragProperties.getTopK();
        if (configured == null || configured < 1) {
            return 4;
        }
        return Math.min(configured, 8);
    }

    private ChatHistory message(Long userId, Long conversationId, String role, String content) {
        ChatHistory value = new ChatHistory();
        value.setUserId(userId); value.setConversationId(conversationId);
        value.setRole(role); value.setMessageContent(content);
        return value;
    }

    private void touchConversation(Long conversationId) {
        Conversation conversation = new Conversation();
        conversation.setId(conversationId);
        conversation.setUpdateTime(LocalDateTime.now());
        conversationMapper.updateById(conversation);
    }

    private void saveAiCallLog(Long userId,
                               Integer promptTokens,
                               Integer completionTokens,
                               String status,
                               String errorMessage) {
        AiCallLog log = new AiCallLog();
        log.setUserId(userId);
        log.setProvider(PROVIDER_DEEPSEEK);
        log.setModelName(deepSeekClient.getModelName());
        log.setRequestType(REQUEST_TYPE_RAG_CHAT);
        log.setPromptTokens(promptTokens == null ? 0 : promptTokens);
        log.setCompletionTokens(completionTokens == null ? 0 : completionTokens);
        log.setStatus(status);
        log.setErrorMessage(limitErrorMessage(errorMessage));
        aiCallLogMapper.insert(log);
    }

    private String limitErrorMessage(String errorMessage) {
        if (errorMessage == null || errorMessage.length() <= 1000) {
            return errorMessage;
        }
        return errorMessage.substring(0, 1000);
    }

    private record ScoredChunk(DocumentChunk chunk, LearningDocument document, double score) {
    }
}
