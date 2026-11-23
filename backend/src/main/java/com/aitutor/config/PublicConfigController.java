package com.aitutor.config;

import com.aitutor.common.Result;
import com.aitutor.vo.PublicConfigVO;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/public")
public class PublicConfigController {

    private final FeatureFlags featureFlags;

    public PublicConfigController(FeatureFlags featureFlags) {
        this.featureFlags = featureFlags;
    }

    @GetMapping("/config")
    public Result<PublicConfigVO> config() {
        return Result.success(featureFlags.publicView());
    }
}
