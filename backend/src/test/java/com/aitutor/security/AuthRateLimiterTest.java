package com.aitutor.security;

import com.aitutor.config.AuthRateLimitProperties;
import com.aitutor.exception.BusinessException;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

class AuthRateLimiterTest {

    @Test
    void blocksAfterMaxAttemptsInWindow() {
        AuthRateLimitProperties properties = new AuthRateLimitProperties();
        properties.setLoginLimitMax(2);
        properties.setLoginLimitWindowSeconds(60);
        AuthRateLimiter limiter = new AuthRateLimiter(properties);

        assertDoesNotThrow(() -> limiter.check("login", "10.0.0.1"));
        assertDoesNotThrow(() -> limiter.check("login", "10.0.0.1"));
        BusinessException ex = assertThrows(BusinessException.class,
                () -> limiter.check("login", "10.0.0.1"));
        assertEquals(429, ex.getCode());
    }

    @Test
    void isolatesDifferentSourcesAndActions() {
        AuthRateLimitProperties properties = new AuthRateLimitProperties();
        properties.setLoginLimitMax(1);
        properties.setLoginLimitWindowSeconds(60);
        AuthRateLimiter limiter = new AuthRateLimiter(properties);

        assertDoesNotThrow(() -> limiter.check("login", "10.0.0.1"));
        assertThrows(BusinessException.class, () -> limiter.check("login", "10.0.0.1"));
        assertDoesNotThrow(() -> limiter.check("login", "10.0.0.2"));
        assertDoesNotThrow(() -> limiter.check("register", "10.0.0.1"));
    }

    @Test
    void allowsRequestsAfterWindowExpires() throws InterruptedException {
        AuthRateLimitProperties properties = new AuthRateLimitProperties();
        properties.setLoginLimitMax(1);
        properties.setLoginLimitWindowSeconds(1);
        AuthRateLimiter limiter = new AuthRateLimiter(properties);

        assertDoesNotThrow(() -> limiter.check("login", "10.0.0.1"));
        assertThrows(BusinessException.class, () -> limiter.check("login", "10.0.0.1"));
        Thread.sleep(1100);
        assertDoesNotThrow(() -> limiter.check("login", "10.0.0.1"));
    }
}
