package com.aitutor.config;

import com.aitutor.vo.PublicConfigVO;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

@Component
@ConfigurationProperties(prefix = "app")
public class FeatureFlags {

    private final Auth auth = new Auth();
    private final Features features = new Features();
    private final Agent agent = new Agent();

    public boolean isRegistrationEnabled() {
        return auth.isRegistrationEnabled();
    }

    public boolean isSequentialLearningEnabled() {
        return features.isSequentialLearningEnabled();
    }

    public boolean isPersonalGraphEnabled() {
        return features.isPersonalGraphEnabled();
    }

    public boolean isAgentEnabled() {
        return agent.isEnabled();
    }

    public boolean isDemoEnabled() {
        return features.isDemoEnabled();
    }

    public PublicConfigVO publicView() {
        return new PublicConfigVO(
                isRegistrationEnabled(),
                isSequentialLearningEnabled(),
                isPersonalGraphEnabled(),
                isAgentEnabled(),
                isDemoEnabled()
        );
    }

    public Auth getAuth() {
        return auth;
    }

    public Features getFeatures() {
        return features;
    }

    public Agent getAgent() {
        return agent;
    }

    public static class Auth {
        private boolean registrationEnabled = true;

        public boolean isRegistrationEnabled() {
            return registrationEnabled;
        }

        public void setRegistrationEnabled(boolean registrationEnabled) {
            this.registrationEnabled = registrationEnabled;
        }
    }

    public static class Features {
        private boolean sequentialLearningEnabled = true;
        private boolean personalGraphEnabled = true;
        private boolean demoEnabled = false;

        public boolean isDemoEnabled() { return demoEnabled; }
        public void setDemoEnabled(boolean demoEnabled) { this.demoEnabled = demoEnabled; }

        public boolean isSequentialLearningEnabled() {
            return sequentialLearningEnabled;
        }

        public void setSequentialLearningEnabled(boolean sequentialLearningEnabled) {
            this.sequentialLearningEnabled = sequentialLearningEnabled;
        }

        public boolean isPersonalGraphEnabled() {
            return personalGraphEnabled;
        }

        public void setPersonalGraphEnabled(boolean personalGraphEnabled) {
            this.personalGraphEnabled = personalGraphEnabled;
        }
    }

    public static class Agent {
        private boolean enabled = false;

        public boolean isEnabled() {
            return enabled;
        }

        public void setEnabled(boolean enabled) {
            this.enabled = enabled;
        }
    }
}
