package com.aitutor.controller;

import com.aitutor.exception.BusinessException;
import com.aitutor.security.CurrentUser;
import com.aitutor.security.UserContext;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletResponse;
import java.util.Map;
import static org.junit.jupiter.api.Assertions.*;

class ChatStreamResponseTest {
    @Test void flushesFragmentsBeforeCompletionAndKeepsRequestIdentity() {
        var response = new MockHttpServletResponse();
        UserContext.set(new CurrentUser(7L, "reader", "student"));
        try {
            new ChatStreamResponse(new ObjectMapper()).write(response, stream -> {
                assertEquals(7L, UserContext.getRequired().getId());
                assertTrue(response.isCommitted());
                stream.accept("第一行\n第二行");
                String partial = new String(response.getContentAsByteArray(), java.nio.charset.StandardCharsets.UTF_8);
                assertTrue(partial.contains("event: delta"));
                assertFalse(partial.contains("event: done"));
                return Map.of("answer", "第一行\n第二行", "sources", java.util.List.of());
            });
            String result = new String(response.getContentAsByteArray(), java.nio.charset.StandardCharsets.UTF_8);
            assertTrue(result.contains("event: done"));
            assertTrue(result.contains("\\n第二行"));
            assertEquals("no", response.getHeader("X-Accel-Buffering"));
        } finally { UserContext.clear(); }
    }

    @Test void reportsFailureWithoutCompletion() {
        var response = new MockHttpServletResponse();
        new ChatStreamResponse(new ObjectMapper()).write(response, stream -> {
            stream.accept("部分回答");
            throw new BusinessException(409, "请求状态已变化");
        });
        String result = new String(response.getContentAsByteArray(), java.nio.charset.StandardCharsets.UTF_8);
        assertTrue(result.contains("event: error"));
        assertTrue(result.contains("\"code\":409"));
        assertFalse(result.contains("event: done"));
    }
}
