package com.aitutor.config;

import com.aitutor.security.JwtProperties;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;

@Component
public class ProductionSafetyConfig {

    private static final Logger log = LoggerFactory.getLogger(ProductionSafetyConfig.class);

    public ProductionSafetyConfig(Environment environment, JwtProperties jwtProperties) {
        if (!"production".equalsIgnoreCase(environment.getProperty("APP_ENV", "local"))) {
            return;
        }

        List<String> errors = new ArrayList<>();
        if (jwtProperties.isDevelopmentSecret()) {
            errors.add("JWT_SECRET must be a strong non-default secret");
        }
        if (isBlank(environment.getProperty("SPRING_DATASOURCE_PASSWORD"))) {
            errors.add("SPRING_DATASOURCE_PASSWORD must be set");
        }
        if (isBlank(environment.getProperty("DEEPSEEK_API_KEY"))) {
            errors.add("DEEPSEEK_API_KEY must be set");
        }
        String cors = environment.getProperty("CORS_ALLOWED_ORIGINS", "");
        if (cors.isBlank() || cors.contains("*") || cors.contains("localhost") || cors.contains("127.0.0.1")) {
            errors.add("CORS_ALLOWED_ORIGINS must contain explicit production origins only");
        }
        Long expireMinutes = jwtProperties.getExpireMinutes();
        if (expireMinutes == null || expireMinutes <= 0 || expireMinutes > 1440) {
            errors.add("JWT_EXPIRE_MINUTES must be between 1 and 1440 in production");
        }

        if (!errors.isEmpty()) {
            throw new IllegalStateException("Production configuration is invalid: " + String.join("; ", errors));
        }
        log.info("Production safety checks passed");
    }

    private static boolean isBlank(String value) {
        return value == null || value.isBlank();
    }
}
