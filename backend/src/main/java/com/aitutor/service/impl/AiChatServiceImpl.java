package com.aitutor.service.impl;

import com.aitutor.ai.AiChatResult;
import com.aitutor.ai.AiMessage;
import com.aitutor.ai.AiStreamConsumer;
import com.aitutor.ai.AiPromptBuilder;
import com.aitutor.ai.TutorTurnContext;
import com.aitutor.ai.DeepSeekClient;
import com.aitutor.ai.DeepSeekProperties;
import com.aitutor.dto.AiChatRequest;
import com.aitutor.entity.AiCallLog;
import com.aitutor.entity.ChatHistory;
import com.aitutor.entity.Conversation;
import com.aitutor.entity.LearnerMemory;
import com.aitutor.entity.StudentProfile;
import com.aitutor.exception.AiServiceException;
import com.aitutor.exception.BusinessException;
import com.aitutor.mapper.AiCallLogMapper;
import com.aitutor.mapper.ChatHistoryMapper;
import com.aitutor.mapper.ConversationMapper;
import com.aitutor.mapper.StudentProfileMapper;
import com.aitutor.security.UserContext;
import com.aitutor.service.AiChatService;
import com.aitutor.service.LearnerMemoryService;
import com.aitutor.vo.AiChatVO;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

@Service
public class AiChatServiceImpl implements AiChatService {

    private static final String ROLE_SYSTEM = "system";
    private static final String ROLE_USER = "user";
    private static final String ROLE_ASSISTANT = "assistant";
    private static final String PROVIDER_DEEPSEEK = "DeepSeek";
    private static final String REQUEST_TYPE_CHAT = "chat";

    private final ConversationMapper conversationMapper;
    private final ChatHistoryMapper chatHistoryMapper;
    private final StudentProfileMapper studentProfileMapper;
    private final AiCallLogMapper aiCallLogMapper;
    private final DeepSeekClient deepSeekClient;
    private final DeepSeekProperties deepSeekProperties;
    private final AiPromptBuilder aiPromptBuilder;
    private final LearnerMemoryService learnerMemoryService;

    public AiChatServiceImpl(ConversationMapper conversationMapper,
                             ChatHistoryMapper chatHistoryMapper,
                             StudentProfileMapper studentProfileMapper,
                             AiCallLogMapper aiCallLogMapper,
                             DeepSeekClient deepSeekClient,
                             DeepSeekProperties deepSeekProperties,
                             AiPromptBuilder aiPromptBuilder,
                             LearnerMemoryService learnerMemoryService) {
        this.conversationMapper = conversationMapper;
        this.chatHistoryMapper = chatHistoryMapper;
        this.studentProfileMapper = studentProfileMapper;
        this.aiCallLogMapper = aiCallLogMapper;
        this.deepSeekClient = deepSeekClient;
        this.deepSeekProperties = deepSeekProperties;
        this.aiPromptBuilder = aiPromptBuilder;
        this.learnerMemoryService = learnerMemoryService;
    }

    @Override
    public AiChatVO chat(AiChatRequest request) {
        return chat(request, null);
    }

    @Override
    public AiChatVO chat(AiChatRequest request, TutorTurnContext context) {
        return chatStream(request, context, null);
    }

    @Override
    public AiChatVO chatStream(AiChatRequest request, TutorTurnContext context, AiStreamConsumer consumer) {
        Long userId = UserContext.getRequired().getId();
        Conversation conversation = requireOwnedConversation(userId, request.getConversationId());
        String userMessage = request.getMessage().trim();

        // Persist the user message first so an AI failure still leaves an auditable conversation trail.
        saveMessage(userId, conversation.getId(), ROLE_USER, userMessage);

        StudentProfile profile = findProfile(userId);
        List<AiMessage> messages = buildMessages(profile, userId, conversation.getId(), context);

        long requestStartedAt = System.nanoTime();
        try {
            AiChatResult result = consumer == null ? deepSeekClient.chat(messages) : deepSeekClient.stream(messages, consumer);
            Long answerId = saveMessage(userId, conversation.getId(), ROLE_ASSISTANT, result.getContent());
            touchConversation(conversation.getId());
            saveAiCallLog(userId, result.getPromptTokens(), result.getCompletionTokens(), "success", null,
                    elapsedMilliseconds(requestStartedAt));
            AiChatVO response = new AiChatVO(result.getContent());
            response.setAnswerId(answerId);
            return response;
        } catch (AiServiceException ex) {
            touchConversation(conversation.getId());
            saveAiCallLog(userId, null, null, "failed", ex.getMessage(), elapsedMilliseconds(requestStartedAt));
            throw ex;
        }
    }

    private Conversation requireOwnedConversation(Long userId, Long conversationId) {
        Conversation conversation = conversationMapper.selectOne(new LambdaQueryWrapper<Conversation>()
                .eq(Conversation::getId, conversationId)
                .eq(Conversation::getUserId, userId)
                .last("LIMIT 1"));
        if (conversation == null) {
            throw new BusinessException(404, "Conversation not found");
        }
        return conversation;
    }

    @Override
    public com.aitutor.ai.TutorLearningFlow.Lesson generateLesson(String topic, String source) {
        Long userId = UserContext.getRequired().getId();
        long started = System.nanoTime();
        try {
            var mapper = new com.fasterxml.jackson.databind.ObjectMapper();
            String data = mapper.writeValueAsString(java.util.Map.of("topic", topic,
                    "source", com.aitutor.ai.TutorLessonPreparation.evidence(source)));
            AiChatResult result = deepSeekClient.chatJson(List.of(new AiMessage(ROLE_SYSTEM, aiPromptBuilder.buildLessonPrompt()),
                    new AiMessage(ROLE_USER, data)));
            var lesson = com.aitutor.ai.TutorLessonPreparation.parse(result.getContent(), source);
            saveAiCallLog(userId, result.getPromptTokens(), result.getCompletionTokens(), "success", null,
                    elapsedMilliseconds(started), "tutor_lesson");
            return lesson;
        } catch (BusinessException ex) { throw ex; }
        catch (Exception ex) {
            throw new AiServiceException("教学内容生成失败，请重试；原学习进度已保留。");
        }
    }

    @Override
    public void recordExchange(Long conversationId, String message, String answer) {
        recordExchange(conversationId, message, answer, null);
    }

    @Override
    public void recordExchange(Long conversationId, String message, String answer, String sources) {
        Long userId = UserContext.getRequired().getId();
        requireOwnedConversation(userId, conversationId);
        saveMessage(userId, conversationId, ROLE_USER, message);
        saveMessage(userId, conversationId, ROLE_ASSISTANT, answer, sources);
        touchConversation(conversationId);
    }

    private StudentProfile findProfile(Long userId) {
        return studentProfileMapper.selectOne(new LambdaQueryWrapper<StudentProfile>()
                .eq(StudentProfile::getUserId, userId)
                .last("LIMIT 1"));
    }

    private List<AiMessage> buildMessages(StudentProfile profile, Long userId, Long conversationId, TutorTurnContext context) {
        List<AiMessage> messages = new ArrayList<>();
        messages.add(new AiMessage(ROLE_SYSTEM, aiPromptBuilder.buildTutorPrompt(profile, context)));
        if (context != null) messages.add(new AiMessage(ROLE_SYSTEM, aiPromptBuilder.buildTutorTurnContext(context)));
        List<LearnerMemory> memories = learnerMemoryService.getActiveMemories(userId);
        String memoryContext = aiPromptBuilder.buildLearnerMemoryContext(memories);
        if (!memoryContext.isBlank()) {
            messages.add(new AiMessage(ROLE_SYSTEM, memoryContext));
        }

        // Keep only the recent window to control token usage while preserving short-term context.
        for (ChatHistory history : listRecentMessages(userId, conversationId)) {
            messages.add(new AiMessage(history.getRole(), history.getMessageContent()));
        }

        return messages;
    }

    private List<ChatHistory> listRecentMessages(Long userId, Long conversationId) {
        List<ChatHistory> recentMessages = chatHistoryMapper.selectList(new LambdaQueryWrapper<ChatHistory>()
                .eq(ChatHistory::getUserId, userId)
                .eq(ChatHistory::getConversationId, conversationId)
                .orderByDesc(ChatHistory::getId)
                .last("LIMIT " + maxContextMessages()));
        Collections.reverse(recentMessages);
        return recentMessages;
    }

    private int maxContextMessages() {
        Integer configured = deepSeekProperties.getMaxContextMessages();
        if (configured == null || configured < 1) {
            return 10;
        }
        return Math.min(configured, 30);
    }

    private Long saveMessage(Long userId, Long conversationId, String role, String content) {
        return saveMessage(userId, conversationId, role, content, null);
    }

    private Long saveMessage(Long userId, Long conversationId, String role, String content, String sources) {
        ChatHistory chatHistory = new ChatHistory();
        chatHistory.setRagSources(sources);
        chatHistory.setUserId(userId);
        chatHistory.setConversationId(conversationId);
        chatHistory.setRole(role);
        chatHistory.setMessageContent(content);
        chatHistoryMapper.insert(chatHistory);
        return chatHistory.getId();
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
                               String errorMessage,
                               int durationMs) {
        saveAiCallLog(userId, promptTokens, completionTokens, status, errorMessage, durationMs, REQUEST_TYPE_CHAT);
    }

    private void saveAiCallLog(Long userId, Integer promptTokens, Integer completionTokens,
                               String status, String errorMessage, int durationMs, String requestType) {
        AiCallLog log = new AiCallLog();
        log.setUserId(userId);
        log.setProvider(PROVIDER_DEEPSEEK);
        log.setModelName(deepSeekClient.getModelName());
        log.setRequestType(requestType);
        log.setDurationMs(durationMs);
        log.setPromptTokens(promptTokens == null ? 0 : promptTokens);
        log.setCompletionTokens(completionTokens == null ? 0 : completionTokens);
        log.setStatus(status);
        log.setErrorMessage(limitErrorMessage(errorMessage));
        aiCallLogMapper.insert(log);
    }

    private int elapsedMilliseconds(long requestStartedAt) {
        long elapsed = (System.nanoTime() - requestStartedAt) / 1_000_000;
        return (int) Math.min(Integer.MAX_VALUE, Math.max(0, elapsed));
    }

    private String limitErrorMessage(String errorMessage) {
        if (errorMessage == null || errorMessage.length() <= 1000) {
            return errorMessage;
        }
        return errorMessage.substring(0, 1000);
    }
}
