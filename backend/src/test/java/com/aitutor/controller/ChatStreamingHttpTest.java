package com.aitutor.controller;

import com.aitutor.ai.AiStreamConsumer;
import com.aitutor.config.SecurityConfig;
import com.aitutor.entity.User;
import com.aitutor.exception.GlobalExceptionHandler;
import com.aitutor.mapper.UserMapper;
import com.aitutor.security.*;
import com.aitutor.service.*;
import com.aitutor.vo.TutorAgentChatVO;
import com.aitutor.vo.RagChatVO;
import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.boot.autoconfigure.jdbc.DataSourceAutoConfiguration;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import java.net.URI;
import java.net.http.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@SpringBootTest(classes = ChatStreamingHttpTest.Config.class,
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {"logging.level.root=WARN", "logging.level.org.springframework=WARN", "debug=false"})
class ChatStreamingHttpTest {
    @Configuration
    @EnableAutoConfiguration(exclude = DataSourceAutoConfiguration.class)
    @Import({TutorAgentController.class, RagController.class, ChatStreamResponse.class,
            SecurityConfig.class, AuthInterceptor.class, GlobalExceptionHandler.class})
    static class Config {}

    @LocalServerPort int port;
    @MockBean TutorAgentService tutor;
    @MockBean RagService rag;
    @MockBean JwtTokenProvider jwt;
    @MockBean UserMapper users;

    private void authenticate() {
        when(jwt.parseToken("fixture")).thenReturn(new CurrentUser(7L, "reader", "student"));
        User user = new User(); user.setId(7L); user.setUsername("reader"); user.setRole("student"); user.setStatus(1);
        when(users.selectById(7L)).thenReturn(user);
    }
    private HttpRequest request(String path, String json, boolean authorized) {
        var builder = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/api/" + path))
                .header("Content-Type", "application/json").header("Accept", "text/event-stream, application/json")
                .POST(HttpRequest.BodyPublishers.ofString(json));
        if (authorized) builder.header("Authorization", "Bearer fixture");
        return builder.build();
    }

    @Test void servletFlushesTokensBeforeTheServiceReturns() throws Exception {
        authenticate();
        var release = new CountDownLatch(1);
        when(tutor.chatStream(any(), any())).thenAnswer(invocation -> {
            assertEquals(7L, UserContext.getRequired().getId());
            ((AiStreamConsumer) invocation.getArgument(1)).accept("第一段");
            if (!release.await(5, TimeUnit.SECONDS)) throw new IllegalStateException("未收到客户端释放信号");
            var result = new TutorAgentChatVO(); result.setAnswer("第一段完整回答"); return result;
        });
        var executor = Executors.newSingleThreadExecutor();
        try (var response = HttpClient.newHttpClient().send(
                request("tutor-agent/chat/stream", "{\"conversationId\":8,\"message\":\"你好\"}", true),
                HttpResponse.BodyHandlers.ofInputStream()).body()) {
            var reader = new BufferedReader(new InputStreamReader(response, StandardCharsets.UTF_8));
            var prefix = executor.submit(() -> {
                String line;
                while ((line = reader.readLine()) != null) if (line.contains("第一段")) return line;
                return "";
            });
            assertTrue(prefix.get(2, TimeUnit.SECONDS).contains("第一段"), "服务仍在等待时 HTTP 客户端应已收到正文");
            release.countDown();
            String tail = reader.lines().collect(java.util.stream.Collectors.joining("\n"));
            assertTrue(tail.contains("event: done"));
            assertTrue(tail.contains("第一段完整回答"));
        } finally { release.countDown(); executor.shutdownNow(); }
    }

    @Test void invalidAndUnauthenticatedRequestsRemainJsonAndNeverCallTheModel() throws Exception {
        var client = HttpClient.newHttpClient();
        var unauthorized = client.send(request("tutor-agent/chat/stream", "{\"conversationId\":8,\"message\":\"你好\"}", false),
                HttpResponse.BodyHandlers.ofString());
        assertTrue(unauthorized.body().contains("\"code\":401"));
        authenticate();
        var invalid = client.send(request("ai/rag/chat/stream", "{}", true), HttpResponse.BodyHandlers.ofString());
        assertTrue(invalid.body().contains("\"code\":400"));
        verifyNoInteractions(tutor, rag);
    }

    @Test void ragCompletionKeepsRequestIdAttemptAndSources() throws Exception {
        authenticate();
        when(rag.chatStream(any(), any())).thenAnswer(invocation -> {
            ((AiStreamConsumer) invocation.getArgument(1)).accept("教材回答");
            var value = new RagChatVO(8L, "教材回答", List.of());
            value.setRequestId("req-key"); value.setAttempt(1); return value;
        });
        var response = HttpClient.newHttpClient().send(request("ai/rag/chat/stream",
                "{\"conversationId\":8,\"question\":\"导数\"}", true), HttpResponse.BodyHandlers.ofString());
        assertTrue(response.headers().firstValue("content-type").orElse("").startsWith("text/event-stream"));
        assertTrue(response.body().contains("\"requestId\":\"req-key\""));
        assertTrue(response.body().contains("\"attempt\":1"));
        assertTrue(response.body().contains("\"sources\":[]"));
    }
}
