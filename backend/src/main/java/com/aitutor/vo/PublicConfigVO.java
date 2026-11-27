package com.aitutor.vo;

public class PublicConfigVO {

    private final boolean registrationEnabled;
    private final boolean sequentialLearningEnabled;
    private final boolean personalGraphEnabled;
    private final boolean agentEnabled;
    private final boolean demoEnabled;

    public PublicConfigVO(boolean registrationEnabled,
                          boolean sequentialLearningEnabled,
                          boolean personalGraphEnabled,
                          boolean agentEnabled,
                          boolean demoEnabled) {
        this.registrationEnabled = registrationEnabled;
        this.sequentialLearningEnabled = sequentialLearningEnabled;
        this.personalGraphEnabled = personalGraphEnabled;
        this.agentEnabled = agentEnabled;
        this.demoEnabled = demoEnabled;
    }

    public boolean isRegistrationEnabled() {
        return registrationEnabled;
    }

    public boolean isSequentialLearningEnabled() {
        return sequentialLearningEnabled;
    }

    public boolean isPersonalGraphEnabled() {
        return personalGraphEnabled;
    }

    public boolean isAgentEnabled() {
        return agentEnabled;
    }

    public boolean isDemoEnabled() { return demoEnabled; }
}
