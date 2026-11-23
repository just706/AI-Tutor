package com.aitutor.config;

import com.aitutor.security.JwtProperties;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertThrows;

class ProductionSafetyConfigTest {

    @Test
    void localDefaultsDoNotBlockStartup() {
        assertDoesNotThrow(() -> new ProductionSafetyConfig(new MockEnvironment(), new JwtProperties()));
    }

    @Test
    void productionRejectsDefaultJwtSecret() {
        MockEnvironment env = productionEnvironment();
        JwtProperties jwt = validJwt();
        jwt.setSecret("dev-only-ai-tutor-jwt-secret-change-me");

        assertThrows(IllegalStateException.class, () -> new ProductionSafetyConfig(env, jwt));
    }

    @Test
    void productionRequiresDatabasePassword() {
        MockEnvironment env = productionEnvironment();
        env.setProperty("SPRING_DATASOURCE_PASSWORD", "");

        assertThrows(IllegalStateException.class,
                () -> new ProductionSafetyConfig(env, validJwt()));
    }

    @Test
    void productionRequiresModelKey() {
        MockEnvironment env = productionEnvironment();
        env.setProperty("DEEPSEEK_API_KEY", "");

        assertThrows(IllegalStateException.class,
                () -> new ProductionSafetyConfig(env, validJwt()));
    }

    @Test
    void productionRejectsLocalhostCors() {
        MockEnvironment env = productionEnvironment();
        env.setProperty("CORS_ALLOWED_ORIGINS", "https://example.com,http://localhost:5173");

        assertThrows(IllegalStateException.class,
                () -> new ProductionSafetyConfig(env, validJwt()));
    }

    @Test
    void productionRejectsLongJwtExpiry() {
        MockEnvironment env = productionEnvironment();
        JwtProperties jwt = validJwt();
        jwt.setExpireMinutes(10080L);

        assertThrows(IllegalStateException.class, () -> new ProductionSafetyConfig(env, jwt));
    }

    private MockEnvironment productionEnvironment() {
        MockEnvironment env = new MockEnvironment();
        env.setProperty("APP_ENV", "production");
        env.setProperty("SPRING_DATASOURCE_PASSWORD", "database-password");
        env.setProperty("DEEPSEEK_API_KEY", "model-key");
        env.setProperty("CORS_ALLOWED_ORIGINS", "https://example.com");
        return env;
    }

    private JwtProperties validJwt() {
        JwtProperties jwt = new JwtProperties();
        jwt.setSecret("a".repeat(48));
        jwt.setExpireMinutes(120L);
        return jwt;
    }
}
