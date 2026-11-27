import { computed, ref, type ComputedRef } from 'vue'
import { cachedPublicConfig, fetchPublicConfig, type PublicAppConfig } from '../api/config'
import { useAppConfigStore } from '../stores/appConfig'

export function useFeatureFlags(): {
  flags: ComputedRef<PublicAppConfig>
  ensureLoaded: () => Promise<void>
} {
  let store: ReturnType<typeof useAppConfigStore> | null = null
  try {
    store = useAppConfigStore()
  } catch {
    store = null
  }

  const local = ref<PublicAppConfig>(cachedPublicConfig())
  const flags = computed<PublicAppConfig>(() => {
    if (!store) return local.value
    return {
      registrationEnabled: store.registrationEnabled,
      sequentialLearningEnabled: store.sequentialLearningEnabled,
      personalGraphEnabled: store.personalGraphEnabled,
      agentEnabled: store.agentEnabled,
      demoEnabled: store.demoEnabled
    }
  })

  async function ensureLoaded() {
    if (store) {
      await store.load()
      return
    }
    local.value = await fetchPublicConfig()
  }

  return { flags, ensureLoaded }
}
