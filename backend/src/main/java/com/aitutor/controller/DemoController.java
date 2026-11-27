package com.aitutor.controller;

import com.aitutor.common.Result;
import com.aitutor.service.impl.DemoService;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.web.bind.annotation.*;
import java.util.List;

@RestController
@RequestMapping("/api/demos")
public class DemoController {
    private final DemoService service;
    public DemoController(DemoService service) { this.service = service; }
    @GetMapping public Result<List<DemoService.Course>> list(@RequestParam(required = false) String subject) { return Result.success(service.list(subject)); }
    @GetMapping("/{slug}") public Result<DemoService.Course> detail(@PathVariable String slug) { return Result.success(service.detail(slug)); }
    @GetMapping("/{slug}/progress") public Result<DemoService.Progress> progress(@PathVariable String slug) { return Result.success(service.progress(slug)); }
    @PutMapping("/{slug}/progress") public Result<DemoService.Progress> saveProgress(@PathVariable String slug, @RequestBody JsonNode body) { return Result.success(service.saveProgress(slug, body)); }
    @PostMapping("/{slug}/attempts") public Result<DemoService.Attempt> attempt(@PathVariable String slug, @RequestBody JsonNode body) { return Result.success(service.attempt(slug, body)); }
}
