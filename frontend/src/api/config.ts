export interface PublicAppConfig {
  registrationEnabled: boolean
  sequentialLearningEnabled: boolean
  personalGraphEnabled: boolean
  agentEnabled: boolean
  demoEnabled: boolean
}

const SAFE_DEFAULTS: PublicAppConfig = {
  registrationEnabled: false,
  sequentialLearningEnabled: false,
  personalGraphEnabled: false,
  agentEnabled: false,
  demoEnabled: false
}

let cached: PublicAppConfig | null = null

function normalize(value: unknown): PublicAppConfig {
  const data = (value && typeof value === 'object' ? value : {}) as Partial<PublicAppConfig>
  return {
    registrationEnabled: data.registrationEnabled === true,
    sequentialLearningEnabled: data.sequentialLearningEnabled === true,
    personalGraphEnabled: data.personalGraphEnabled === true,
    agentEnabled: data.agentEnabled === true,
    demoEnabled: data.demoEnabled === true
  }
}

export function cachedPublicConfig(): PublicAppConfig {
  return cached ? { ...cached } : { ...SAFE_DEFAULTS }
}

export function resetPublicConfigCache(): void {
  cached = null
}

export async function fetchPublicConfig(): Promise<PublicAppConfig> {
  if (cached) return { ...cached }
  try {
    const response = await fetch('/api/public/config', {
      headers: { Accept: 'application/json' }
    })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const result = await response.json() as { code?: number; data?: unknown }
    if (result?.code !== 200) throw new Error('invalid response')
    cached = normalize(result.data)
  } catch {
    cached = { ...SAFE_DEFAULTS }
  }
  return { ...cached }
}
