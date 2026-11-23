package com.aitutor.service.impl;

import com.aitutor.ai.AiPromptBuilder;
import com.aitutor.ai.DeepSeekClient;
import com.aitutor.config.FeatureFlags;
import com.aitutor.config.RagProperties;
import com.aitutor.dto.RegisterRequest;
import com.aitutor.dto.TutorAgentChatRequest;
import com.aitutor.exception.BusinessException;
import com.aitutor.mapper.AiCallLogMapper;
import com.aitutor.mapper.ConversationMapper;
import com.aitutor.mapper.DocumentChunkMapper;
import com.aitutor.mapper.LearningSessionMapper;
import com.aitutor.mapper.LearningSessionStepMapper;
import com.aitutor.mapper.LearningDocumentMapper;
import com.aitutor.mapper.PersonalGraphExtractionMapper;
import com.aitutor.mapper.PersonalKnowledgeEdgeMapper;
import com.aitutor.mapper.PersonalKnowledgeNodeMapper;
import com.aitutor.mapper.UserMapper;
import com.aitutor.security.JwtTokenProvider;
import com.aitutor.service.KnowledgeMapService;
import com.aitutor.service.LearnerMemoryService;
import com.aitutor.service.PersonalGraphService;
import com.aitutor.service.TeachingStrategyService;
import com.aitutor.service.TutorOrchestratorService;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;

class FeatureGateServiceTest {

    @Test
    void registrationIsRejectedByServiceWhenDisabled() {
        AuthServiceImpl service = new AuthServiceImpl(
                mock(UserMapper.class), mock(BCryptPasswordEncoder.class), mock(JwtTokenProvider.class));
        service.setFeatureFlags(disabledFlags());

        RegisterRequest request = new RegisterRequest();
        request.setUsername("student");
        request.setPassword("password123");

        BusinessException ex = assertThrows(BusinessException.class, () -> service.register(request));
        assertEquals(403, ex.getCode());
    }

    @Test
    void sequentialLearningIsRejectedByServiceWhenDisabled() {
        TutorAgentServiceImpl service = new TutorAgentServiceImpl(
                mock(TutorOrchestratorService.class),
                mock(TeachingStrategyService.class),
                mock(KnowledgeMapService.class),
                mock(LearnerMemoryService.class),
                mock(ConversationMapper.class),
                mock(LearningSessionMapper.class),
                mock(LearningSessionStepMapper.class),
                new ObjectMapper(),
                mock(LearningFlowService.class));
        service.setFeatureFlags(disabledFlags());

        TutorAgentChatRequest request = new TutorAgentChatRequest();
        request.setConversationId(1L);
        request.setMessage("开始学习");
        request.setFlowAction("start");

        BusinessException ex = assertThrows(BusinessException.class, () -> service.chat(request));
        assertEquals(403, ex.getCode());
    }

    @Test
    void automaticGraphExtractionIsSkippedWhenDisabled() {
        PersonalGraphService graphService = mock(PersonalGraphService.class);
        DocumentServiceImpl service = new DocumentServiceImpl(
                mock(LearningDocumentMapper.class),
                mock(DocumentChunkMapper.class),
                mock(RagProperties.class),
                graphService);
        service.setFeatureFlags(disabledFlags());

        assertNull(service.startAutomaticGraph(1L, 1));
        verifyNoInteractions(graphService);
    }

    @Test
    void personalGraphEntryPointsAreRejectedWhenDisabled() {
        PersonalGraphServiceImpl service = new PersonalGraphServiceImpl(
                mock(LearningDocumentMapper.class),
                mock(DocumentChunkMapper.class),
                mock(PersonalGraphExtractionMapper.class),
                mock(PersonalKnowledgeNodeMapper.class),
                mock(PersonalKnowledgeEdgeMapper.class),
                mock(AiCallLogMapper.class),
                mock(DeepSeekClient.class),
                mock(AiPromptBuilder.class),
                new ObjectMapper());
        service.setFeatureFlags(disabledFlags());

        BusinessException ex = assertThrows(BusinessException.class, () -> service.createExtraction(1L));
        assertEquals(403, ex.getCode());
        assertThrows(BusinessException.class, () -> service.publish(1L));
        assertThrows(BusinessException.class, () -> service.graph(1L));
    }

    private FeatureFlags disabledFlags() {
        FeatureFlags flags = new FeatureFlags();
        flags.getAuth().setRegistrationEnabled(false);
        flags.getFeatures().setSequentialLearningEnabled(false);
        flags.getFeatures().setPersonalGraphEnabled(false);
        return flags;
    }
}
