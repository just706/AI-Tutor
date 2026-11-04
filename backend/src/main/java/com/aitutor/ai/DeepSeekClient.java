package com.aitutor.ai;

import com.aitutor.exception.AiServiceException;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;

import java.util.List;
import java.util.Map;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.IOException;
import java.nio.charset.StandardCharsets;

@Component
public class DeepSeekClient {

    private static final Logger log = LoggerFactory.getLogger(DeepSeekClient.class);

    private final DeepSeekProperties properties;
    private final RestClient restClient;
    private final ObjectMapper objectMapper = new ObjectMapper();

    public DeepSeekClient(DeepSeekProperties properties) {
        this.properties = properties;
        SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory();
        int timeoutMs = properties.getTimeoutMs() == null ? 60000 : properties.getTimeoutMs();
        requestFactory.setConnectTimeout(timeoutMs);
        requestFactory.setReadTimeout(timeoutMs);
        this.restClient = RestClient.builder()
                .baseUrl(properties.getBaseUrl())
                .requestFactory(requestFactory)
                .build();
    }

    public AiChatResult chat(List<AiMessage> messages) {
        return chat(messages, false);
    }

    public AiChatResult chatJson(List<AiMessage> messages) {
        return chat(messages, true);
    }

    // 与普通请求共用连接及读取超时；只将正文增量传给调用者。
    public AiChatResult stream(List<AiMessage> messages, AiStreamConsumer consumer) {
        if (properties.getApiKey() == null || properties.getApiKey().isBlank()) {
            throw new AiServiceException("DeepSeek API key is not configured");
        }
        var request = new DeepSeekChatRequest(properties.getModelName(), messages, true,
                Map.of("type", "disabled"), null, 2048, Map.of("include_usage", true));
        try {
            return restClient.post().uri("/chat/completions")
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + properties.getApiKey())
                    .contentType(MediaType.APPLICATION_JSON).accept(MediaType.TEXT_EVENT_STREAM)
                    .body(request).exchange((outgoing, response) -> {
                        if (!response.getStatusCode().is2xxSuccessful()) {
                            throw new AiServiceException("AI service call failed (HTTP " + response.getStatusCode().value() + ")");
                        }
                        if (response.getHeaders().getContentType() == null
                                || !MediaType.TEXT_EVENT_STREAM.isCompatibleWith(response.getHeaders().getContentType())) {
                            throw new AiServiceException("AI service returned an invalid streaming response");
                        }
                        try (var reader = new BufferedReader(new InputStreamReader(response.getBody(), StandardCharsets.UTF_8))) {
                            return readStream(reader, consumer);
                        }
                    });
        } catch (AiServiceException ex) {
            throw ex;
        } catch (RestClientException ex) {
            log.warn("DeepSeek streaming request failed ({})", ex.getClass().getSimpleName());
            throw new AiServiceException("AI service is temporarily unavailable; please retry later");
        }
    }

    private AiChatResult readStream(BufferedReader reader, AiStreamConsumer consumer) throws IOException {
        StringBuilder content = new StringBuilder(), data = new StringBuilder();
        Integer promptTokens = null, completionTokens = null;
        boolean finished = false;
        int received = 0;
        String line;
        while ((line = reader.readLine()) != null) {
            received += line.length();
            if (received > 1_048_576) throw new AiServiceException("AI streaming response is too large");
            if (!line.isEmpty()) {
                if (line.startsWith("data:")) {
                    if (!data.isEmpty()) data.append('\n');
                    String value = line.substring(5);
                    data.append(value.startsWith(" ") ? value.substring(1) : value);
                }
                continue;
            }
            if (data.isEmpty()) continue;
            String event = data.toString();
            data.setLength(0);
            if ("[DONE]".equals(event.trim())) {
                if (!finished || content.toString().isBlank()) {
                    throw new AiServiceException("AI service returned an incomplete response");
                }
                return new AiChatResult(content.toString(), promptTokens, completionTokens);
            }
            JsonNode root;
            try { root = objectMapper.readTree(event); }
            catch (IOException ex) { throw new AiServiceException("AI service returned an invalid streaming response"); }
            if (root == null || root.has("error") || !root.path("choices").isArray()) {
                throw new AiServiceException("AI service returned an invalid streaming response");
            }
            var usage = root.path("usage");
            if (usage.path("prompt_tokens").isInt()) promptTokens = usage.path("prompt_tokens").intValue();
            if (usage.path("completion_tokens").isInt()) completionTokens = usage.path("completion_tokens").intValue();
            var choice = root.path("choices").path(0);
            var delta = choice.path("delta").path("content");
            if (delta.isTextual() && !delta.textValue().isEmpty()) {
                if (finished) throw new AiServiceException("AI service returned an invalid streaming response");
                content.append(delta.textValue());
                consumer.accept(delta.textValue());
            }
            var reason = choice.path("finish_reason");
            if (!reason.isMissingNode() && !reason.isNull()) {
                if (!"stop".equals(reason.asText())) throw new AiServiceException("AI service returned an incomplete response");
                finished = true;
            }
        }
        // 连接关闭不代表回答已完成，未收到终止事件时禁止落库为成功。
        throw new AiServiceException("AI streaming response was interrupted");
    }

    private AiChatResult chat(List<AiMessage> messages, boolean jsonOutput) {
        if (properties.getApiKey() == null || properties.getApiKey().trim().isEmpty()) {
            throw new AiServiceException("DeepSeek API key is not configured");
        }

        Map<String, String> responseFormat = jsonOutput ? Map.of("type", "json_object") : null;
        DeepSeekChatRequest request = new DeepSeekChatRequest(
                properties.getModelName(),
                messages,
                false,
                // The MVP expects a concise answer body; disable reasoning output for stable parsing.
                Map.of("type", "disabled"),
                responseFormat,
                jsonOutput ? 4096 : 2048,
                null
        );
        try {
            DeepSeekChatResponse response = restClient.post()
                    .uri("/chat/completions")
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + properties.getApiKey())
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(request)
                    .retrieve()
                    .body(DeepSeekChatResponse.class);

            return parseResponse(response);
        } catch (AiServiceException ex) {
            throw ex;
        } catch (RestClientResponseException ex) {
            // Upstream error bodies can contain credentials or submitted material.
            int status = ex.getStatusCode().value();
            log.warn("DeepSeek request failed with HTTP status {}", status);
            throw new AiServiceException("AI service call failed (HTTP " + status + ")");
        } catch (RestClientException ex) {
            log.warn("DeepSeek request failed ({})", ex.getClass().getSimpleName());
            throw new AiServiceException("AI service is temporarily unavailable; please retry later");
        }
    }

    public String getModelName() {
        return properties.getModelName();
    }

    private AiChatResult parseResponse(DeepSeekChatResponse response) {
        if (response == null || response.getChoices() == null || response.getChoices().isEmpty()) {
            throw new AiServiceException("AI service returned an empty response");
        }

        DeepSeekChoice choice = response.getChoices().get(0);
        if (choice.getMessage() == null || choice.getMessage().getContent() == null
                || choice.getMessage().getContent().trim().isEmpty()) {
            throw new AiServiceException("AI service returned an empty response");
        }

        Integer promptTokens = null;
        Integer completionTokens = null;
        if (response.getUsage() != null) {
            promptTokens = response.getUsage().getPromptTokens();
            completionTokens = response.getUsage().getCompletionTokens();
        }

        return new AiChatResult(choice.getMessage().getContent(), promptTokens, completionTokens);
    }

    @JsonInclude(JsonInclude.Include.NON_NULL)
    private record DeepSeekChatRequest(String model,
                                       List<AiMessage> messages,
                                       boolean stream,
                                       Map<String, String> thinking,
                                       @JsonProperty("response_format") Map<String, String> responseFormat,
                                       @JsonProperty("max_tokens") Integer maxTokens,
                                       @JsonProperty("stream_options") Map<String, Boolean> streamOptions) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    private static class DeepSeekChatResponse {

        private List<DeepSeekChoice> choices;
        private DeepSeekUsage usage;

        public List<DeepSeekChoice> getChoices() {
            return choices;
        }

        public void setChoices(List<DeepSeekChoice> choices) {
            this.choices = choices;
        }

        public DeepSeekUsage getUsage() {
            return usage;
        }

        public void setUsage(DeepSeekUsage usage) {
            this.usage = usage;
        }
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    private static class DeepSeekChoice {

        private DeepSeekResponseMessage message;

        public DeepSeekResponseMessage getMessage() {
            return message;
        }

        public void setMessage(DeepSeekResponseMessage message) {
            this.message = message;
        }
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    private static class DeepSeekResponseMessage {

        private String content;

        public String getContent() {
            return content;
        }

        public void setContent(String content) {
            this.content = content;
        }
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    private static class DeepSeekUsage {

        @JsonProperty("prompt_tokens")
        private Integer promptTokens;
        @JsonProperty("completion_tokens")
        private Integer completionTokens;

        public Integer getPromptTokens() {
            return promptTokens;
        }

        public void setPromptTokens(Integer promptTokens) {
            this.promptTokens = promptTokens;
        }

        public Integer getCompletionTokens() {
            return completionTokens;
        }

        public void setCompletionTokens(Integer completionTokens) {
            this.completionTokens = completionTokens;
        }
    }
}
