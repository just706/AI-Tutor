package com.aitutor.ai;

import com.aitutor.exception.AiServiceException;
import com.sun.net.httpserver.HttpServer;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.ArrayList;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicReference;
import static org.junit.jupiter.api.Assertions.*;

class DeepSeekStreamingTest {
    private HttpServer server;
    private final CountDownLatch release = new CountDownLatch(1);
    private final AtomicReference<String> body = new AtomicReference<>();
    private final String first = "data: {\"choices\":[{\"delta\":{\"content\":\"你好\"}}]}\n\n";
    private final String end = "data: {\"choices\":[{\"delta\":{},\"finish_reason\":\"stop\"}],\"usage\":{\"prompt_tokens\":7,\"completion_tokens\":2}}\n\ndata: [DONE]\n\n";

    @AfterEach void close() { release.countDown(); if (server != null) server.stop(0); }

    private DeepSeekClient serve(String start, String tail, boolean gated) throws Exception {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/chat/completions", exchange -> {
            body.set(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            exchange.getResponseHeaders().set("Content-Type", "text/event-stream; charset=utf-8");
            exchange.sendResponseHeaders(200, 0);
            try (var out = exchange.getResponseBody()) {
                out.write(start.getBytes(StandardCharsets.UTF_8)); out.flush();
                if (gated) {
                    try { release.await(5, TimeUnit.SECONDS); }
                    catch (InterruptedException ex) { Thread.currentThread().interrupt(); }
                }
                out.write(tail.getBytes(StandardCharsets.UTF_8));
            }
        });
        server.start();
        var properties = new DeepSeekProperties();
        properties.setBaseUrl("http://127.0.0.1:" + server.getAddress().getPort());
        properties.setApiKey("local-stub"); properties.setTimeoutMs(1500);
        return new DeepSeekClient(properties);
    }

    @Test void deliversTextBeforeUpstreamCompletesAndRetainsUsage() throws Exception {
        var client = serve(": keepalive\n\n" + first, end, true);
        var arrived = new CountDownLatch(1);
        var fragments = new CopyOnWriteArrayList<String>();
        var executor = Executors.newSingleThreadExecutor();
        try {
            var result = executor.submit(() -> client.stream(List.of(new AiMessage("user", "你好")), text -> {
                fragments.add(text); arrived.countDown();
            }));
            assertTrue(arrived.await(2, TimeUnit.SECONDS), "首片必须在服务端释放最终结果前到达");
            assertFalse(result.isDone());
            assertEquals(List.of("你好"), fragments);
            release.countDown();
            var answer = result.get(2, TimeUnit.SECONDS);
            assertEquals("你好", answer.getContent());
            assertEquals(7, answer.getPromptTokens());
            assertEquals(2, answer.getCompletionTokens());
            var sent = new ObjectMapper().readTree(body.get());
            assertTrue(sent.path("stream").asBoolean());
            assertTrue(sent.path("stream_options").path("include_usage").asBoolean());
        } finally { release.countDown(); executor.shutdownNow(); }
    }

    @Test void eofAfterPartialTextIsNotSuccess() throws Exception {
        var client = serve(first, "", false);
        var fragments = new ArrayList<String>();
        assertThrows(AiServiceException.class, () -> client.stream(List.of(), fragments::add));
        assertEquals(List.of("你好"), fragments);
    }

    @Test void truncatedModelCompletionIsNotSuccess() throws Exception {
        var client = serve(first, end.replace("\"stop\"", "\"length\""), false);
        assertThrows(AiServiceException.class, () -> client.stream(List.of(), ignored -> {}));
    }

    @Test void invalidEventDoesNotExposeUpstreamData() throws Exception {
        var client = serve(first, "data: {\"error\":\"secret-material\"}\n\n", false);
        var ex = assertThrows(AiServiceException.class, () -> client.stream(List.of(), ignored -> {}));
        assertFalse(ex.getMessage().contains("secret-material"));
    }

    @Test void stalledBodyHonorsReadTimeout() throws Exception {
        var client = serve(first, end, true);
        var executor = Executors.newSingleThreadExecutor();
        try {
            var result = executor.submit(() -> client.stream(List.of(), ignored -> {}));
            var failure = assertThrows(ExecutionException.class, () -> result.get(4, TimeUnit.SECONDS));
            assertInstanceOf(AiServiceException.class, failure.getCause());
        } finally { release.countDown(); executor.shutdownNow(); }
    }
}
