package com.aitutor.controller;

import com.aitutor.ai.AiStreamConsumer;
import com.aitutor.exception.AiServiceException;
import com.aitutor.exception.BusinessException;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import java.io.IOException;
import java.util.Map;
import java.util.function.Function;

@Component
public class ChatStreamResponse {
    private static final Logger log = LoggerFactory.getLogger(ChatStreamResponse.class);
    private final ObjectMapper mapper;

    public ChatStreamResponse(ObjectMapper mapper) { this.mapper = mapper; }

    // 在请求线程上执行，保留 UserContext 和原有事务边界；逐事件刷新响应。
    public <T> void write(HttpServletResponse response, Function<AiStreamConsumer, T> action) {
        response.setContentType("text/event-stream");
        response.setCharacterEncoding("UTF-8");
        response.setHeader("Cache-Control", "no-cache, no-transform");
        response.setHeader("X-Accel-Buffering", "no");
        var sink = new Sink(response);
        try {
            sink.status("已收到，正在准备回答…");
            T result = action.apply(sink);
            // Service 代理返回时事务已提交，done 携带持久化后的权威结果。
            sink.send("done", result);
        } catch (Disconnected ex) {
            // 客户端已离开；模型消费回调会中止，业务层负责回滚或记录失败。
        } catch (BusinessException ex) {
            sink.error(ex.getCode(), ex.getMessage());
        } catch (Exception ex) {
            log.error("Chat stream failed ({})", ex.getClass().getSimpleName());
            sink.error(500, "回答生成失败，请稍后检查会话记录。");
        }
    }

    private final class Sink implements AiStreamConsumer {
        private final HttpServletResponse response;
        private Sink(HttpServletResponse response) { this.response = response; }
        public void accept(String fragment) { send("delta", Map.of("text", fragment)); }
        public void status(String message) { send("status", Map.of("message", message)); }
        private void send(String event, Object data) {
            try {
                var writer = response.getWriter();
                writer.write("event: " + event + "\ndata: " + mapper.writeValueAsString(data) + "\n\n");
                response.flushBuffer();
            } catch (IOException ex) { throw new Disconnected(); }
        }
        private void error(int code, String message) {
            try { send("error", Map.of("code", code, "message", message)); }
            catch (Disconnected ignored) { }
        }
    }

    private static final class Disconnected extends AiServiceException {
        private Disconnected() { super("聊天连接已断开"); }
    }
}
