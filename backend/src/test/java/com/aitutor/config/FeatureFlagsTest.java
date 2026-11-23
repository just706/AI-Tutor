package com.aitutor.config;

import com.aitutor.vo.PublicConfigVO;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class FeatureFlagsTest {

    @Test
    void defaultsKeepLocalBehavior() {
        FeatureFlags flags = new FeatureFlags();

        assertTrue(flags.isRegistrationEnabled());
        assertTrue(flags.isSequentialLearningEnabled());
        assertTrue(flags.isPersonalGraphEnabled());
        assertFalse(flags.isAgentEnabled());
    }

    @Test
    void publicViewOnlyContainsFeatureBooleans() {
        FeatureFlags flags = new FeatureFlags();
        flags.getAuth().setRegistrationEnabled(false);
        flags.getFeatures().setSequentialLearningEnabled(false);
        flags.getFeatures().setPersonalGraphEnabled(false);
        flags.getAgent().setEnabled(true);

        PublicConfigVO view = flags.publicView();

        assertFalse(view.isRegistrationEnabled());
        assertFalse(view.isSequentialLearningEnabled());
        assertFalse(view.isPersonalGraphEnabled());
        assertTrue(view.isAgentEnabled());
    }
}
