package com.aitutor.config;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

@Component
@ConfigurationProperties(prefix = "app.auth")
public class AuthRateLimitProperties {

    private int loginLimitMax = 5;
    private long loginLimitWindowSeconds = 60;

    public int getLoginLimitMax() {
        return loginLimitMax;
    }

    public void setLoginLimitMax(int loginLimitMax) {
        this.loginLimitMax = loginLimitMax;
    }

    public long getLoginLimitWindowSeconds() {
        return loginLimitWindowSeconds;
    }

    public void setLoginLimitWindowSeconds(long loginLimitWindowSeconds) {
        this.loginLimitWindowSeconds = loginLimitWindowSeconds;
    }
}
