package com.aitutor.service.impl;

import com.aitutor.dto.CreateConversationRequest;
import com.aitutor.entity.ChatHistory;
import com.aitutor.entity.Conversation;
import com.aitutor.exception.BusinessException;
import com.aitutor.mapper.ChatHistoryMapper;
import com.aitutor.mapper.ConversationMapper;
import com.aitutor.security.UserContext;
import com.aitutor.service.ConversationService;
import com.aitutor.service.ConversationDocumentBinding;
import com.aitutor.service.RagCitationService;
import com.aitutor.service.LearningFlowGuard;
import com.aitutor.vo.ChatMessageVO;
import com.aitutor.vo.ConversationCreateVO;
import com.aitutor.vo.ConversationVO;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Service
public class ConversationServiceImpl implements ConversationService {

    private static final String DEFAULT_MODE = "chat";
    private static final List<String> SUPPORTED_MODES = List.of("chat", "teaching", "rag");

    private final ConversationMapper conversationMapper;
    private final ChatHistoryMapper chatHistoryMapper;
    private final ConversationDocumentBinding documentBinding;
    private final RagCitationService citationService;
    private final LearningFlowGuard flowGuard;

    public ConversationServiceImpl(ConversationMapper conversationMapper,
                                   ChatHistoryMapper chatHistoryMapper,
                                   ConversationDocumentBinding documentBinding,
                                   RagCitationService citationService, LearningFlowGuard flowGuard) {
        this.conversationMapper = conversationMapper;
        this.chatHistoryMapper = chatHistoryMapper;
        this.documentBinding = documentBinding;
        this.citationService = citationService;
        this.flowGuard = flowGuard;
    }

    @Override
    @Transactional
    public ConversationCreateVO createConversation(CreateConversationRequest request) {
        Long userId = UserContext.getRequired().getId();
        String mode = normalizeMode(request.getMode());

        Conversation conversation = new Conversation();
        conversation.setUserId(userId);
        conversation.setTitle(request.getTitle().trim());
        conversation.setMode(mode);
        if (request.getDocumentIds() != null) {
            if (!"rag".equals(mode)) throw new BusinessException(400, "只有教材会话可以选择教材");
            conversation.setDocumentIds(documentBinding.serialize(
                    documentBinding.validateDocuments(userId, request.getDocumentIds())));
        }
        conversationMapper.insert(conversation);

        return new ConversationCreateVO(conversation.getId());
    }

    @Override
    @Transactional
    public ConversationCreateVO branchConversation(Long conversationId, Long answerId) {
        Long userId = UserContext.getRequired().getId();
        Conversation source = requireOwnedConversation(userId, conversationId, true);
        if (!"chat".equals(source.getMode())) throw new BusinessException(400, "目前仅普通对话支持分支。");
        flowGuard.requireNoActiveFlow(userId, conversationId);
        List<ChatHistory> history = chatHistoryMapper.selectList(new LambdaQueryWrapper<ChatHistory>()
                .eq(ChatHistory::getUserId, userId).eq(ChatHistory::getConversationId, conversationId)
                .le(ChatHistory::getId, answerId).orderByAsc(ChatHistory::getId));
        if (history.isEmpty() || !answerId.equals(history.get(history.size() - 1).getId())
                || !"assistant".equals(history.get(history.size() - 1).getRole())
                || history.stream().noneMatch(item -> "user".equals(item.getRole()))) {
            throw new BusinessException(404, "找不到可用于分支的完整回答。");
        }
        Conversation branch = new Conversation();
        branch.setUserId(userId);
        branch.setTitle((source.getTitle() == null ? "学习会话" : source.getTitle().substring(0, Math.min(120, source.getTitle().length()))) + " · 分支");
        branch.setMode("chat");
        branch.setParentConversationId(conversationId);
        branch.setParentMessageId(answerId);
        conversationMapper.insert(branch);
        for (ChatHistory original : history) {
            ChatHistory copy = new ChatHistory();
            copy.setUserId(userId); copy.setConversationId(branch.getId());
            copy.setRole(original.getRole()); copy.setMessageContent(original.getMessageContent());
            chatHistoryMapper.insert(copy);
        }
        return new ConversationCreateVO(branch.getId());
    }

    @Override
    public List<ConversationVO> listCurrentUserConversations() {
        Long userId = UserContext.getRequired().getId();
        return conversationMapper.selectList(new LambdaQueryWrapper<Conversation>()
                        .eq(Conversation::getUserId, userId)
                        .orderByDesc(Conversation::getUpdateTime)
                        .orderByDesc(Conversation::getId))
                .stream()
                .map(this::toVO)
                .toList();
    }

    @Override
    public List<ChatMessageVO> listCurrentUserMessages(Long conversationId) {
        Long userId = UserContext.getRequired().getId();
        // Conversation ownership is checked before reading messages to enforce per-user data isolation.
        requireOwnedConversation(userId, conversationId);

        List<ChatHistory> history = chatHistoryMapper.selectList(new LambdaQueryWrapper<ChatHistory>()
                        .eq(ChatHistory::getUserId, userId)
                        .eq(ChatHistory::getConversationId, conversationId)
                        .orderByAsc(ChatHistory::getCreateTime)
                        .orderByAsc(ChatHistory::getId));
        return citationService.restoreMessages(userId, history);
    }

    @Override
    public ConversationVO getCurrentUserConversation(Long conversationId) {
        return toVO(requireOwnedConversation(UserContext.getRequired().getId(), conversationId));
    }

    @Override
    @Transactional
    public ConversationVO updateDocuments(Long conversationId, List<Long> documentIds) {
        Long userId = UserContext.getRequired().getId();
        Conversation conversation = requireOwnedConversation(userId, conversationId, true);
        if (!"rag".equals(conversation.getMode())) throw new BusinessException(400, "只有教材会话可以选择教材");
        flowGuard.requireNoActiveFlow(userId, conversationId);
        String stored = documentBinding.serialize(documentBinding.validateDocuments(userId, documentIds));
        Conversation update = new Conversation();
        update.setId(conversationId);
        update.setDocumentIds(stored);
        conversationMapper.updateById(update);
        conversation.setDocumentIds(stored);
        return toVO(conversation);
    }

    private ConversationVO toVO(Conversation conversation) {
        ConversationVO vo = ConversationVO.from(conversation);
        vo.setDocumentIds(documentBinding.documentIds(conversation));
        return vo;
    }

    private Conversation requireOwnedConversation(Long userId, Long conversationId) {
        return requireOwnedConversation(userId, conversationId, false);
    }

    private Conversation requireOwnedConversation(Long userId, Long conversationId, boolean lock) {
        var query = new LambdaQueryWrapper<Conversation>()
                .eq(Conversation::getId, conversationId)
                .eq(Conversation::getUserId, userId);
        if (lock) query.last("FOR UPDATE");
        Conversation conversation = conversationMapper.selectOne(query);
        if (conversation == null) {
            throw new BusinessException(404, "Conversation not found");
        }
        return conversation;
    }

    private String normalizeMode(String mode) {
        if (mode == null || mode.trim().isEmpty()) {
            return DEFAULT_MODE;
        }
        String normalized = mode.trim();
        // Mode is deliberately constrained because later modules attach behavior to these values.
        if (!SUPPORTED_MODES.contains(normalized)) {
            throw new BusinessException(400, "Unsupported conversation mode");
        }
        return normalized;
    }
}
