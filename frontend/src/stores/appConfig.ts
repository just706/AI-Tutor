import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { cachedPublicConfig, fetchPublicConfig, type PublicAppConfig } from '../api/config'

export const useAppConfigStore = defineStore('appConfig', () => {
  const config = ref<PublicAppConfig>(cachedPublicConfig())
  const loaded = ref(false)
  const loading = ref(false)

  const registrationEnabled = computed(() => config.value.registrationEnabled)
  const sequentialLearningEnabled = computed(() => config.value.sequentialLearningEnabled)
  const personalGraphEnabled = computed(() => config.value.personalGraphEnabled)
  const agentEnabled = computed(() => config.value.agentEnabled)
  const demoEnabled = computed(() => config.value.demoEnabled)

  async function load(force = false) {
    if (loaded.value && !force) return config.value
    loading.value = true
    try {
      config.value = await fetchPublicConfig()
      loaded.value = true
    } finally {
      loading.value = false
    }
    return config.value
  }

  return {
    config,
    loaded,
    loading,
    registrationEnabled,
    sequentialLearningEnabled,
    personalGraphEnabled,
    agentEnabled,
    demoEnabled,
    load
  }
})
