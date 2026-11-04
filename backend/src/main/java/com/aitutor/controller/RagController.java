package com.aitutor.controller;

import com.aitutor.common.Result;
import com.aitutor.dto.RagChatRequest;
import com.aitutor.service.RagService;
import com.aitutor.vo.RagChatVO;
import jakarta.validation.Valid;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/ai/rag")
public class RagController {

    private final RagService ragService;

    private final ChatStreamResponse streamResponse;

    public RagController(RagService ragService, ChatStreamResponse streamResponse) {
        this.streamResponse = streamResponse;
        this.ragService = ragService;
    }

    @PostMapping("/chat")
    public Result<RagChatVO> chat(@Valid @RequestBody RagChatRequest request) {
        return Result.success(ragService.chat(request));
    }
    @PostMapping("/chat/stream")
    public void stream(@Valid @RequestBody RagChatRequest request, HttpServletResponse response) {
        streamResponse.write(response, consumer -> ragService.chatStream(request, consumer));
    }
}
