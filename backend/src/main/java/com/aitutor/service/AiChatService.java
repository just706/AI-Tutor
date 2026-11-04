package com.aitutor.service;

import com.aitutor.dto.AiChatRequest;
import com.aitutor.ai.AiStreamConsumer;
import com.aitutor.ai.TutorTurnContext;
import com.aitutor.vo.AiChatVO;

public interface AiChatService {

    AiChatVO chat(AiChatRequest request);

    AiChatVO chat(AiChatRequest request, TutorTurnContext context);

    AiChatVO chatStream(AiChatRequest request, TutorTurnContext context, AiStreamConsumer consumer);

    com.aitutor.ai.TutorLearningFlow.Lesson generateLesson(String topic, String source);

    void recordExchange(Long conversationId, String message, String answer);
    void recordExchange(Long conversationId, String message, String answer, String sources);
}
