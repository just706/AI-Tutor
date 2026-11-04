package com.aitutor.service;

import com.aitutor.dto.TutorAgentChatRequest;
import com.aitutor.ai.AiStreamConsumer;
import com.aitutor.vo.TutorAgentChatVO;

public interface TutorAgentService {

    TutorAgentChatVO chat(TutorAgentChatRequest request);

    TutorAgentChatVO chatStream(TutorAgentChatRequest request, AiStreamConsumer consumer);
}
