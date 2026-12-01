export interface MapPreferences { scale: number; collapsed: number[]; positions?: Record<string, { x: number; y: number }> }
const defaults = (): MapPreferences => ({ scale: 1, collapsed: [], positions: {} })
const key = (userId: number, conversationId: number) => `ai-tutor:map:${userId}:${conversationId}`

export function readMapPreferences(storage: Storage, userId: number | null, conversationId: number | null): MapPreferences {
  if (!userId || !conversationId) return defaults()
  try {
    const data = JSON.parse(storage.getItem(key(userId, conversationId)) || '{}')
    const scale = typeof data.scale === 'number' && Number.isFinite(data.scale) && data.scale >= 0.75 && data.scale <= 1.5 ? data.scale : 1
    const collapsed = Array.isArray(data.collapsed) ? [...new Set<number>(data.collapsed.filter((id: unknown): id is number => Number.isSafeInteger(id) && (id as number) > 0))].slice(0, 500) : []
    const positions: Record<string, { x: number; y: number }> = {}
    if (data.positions && typeof data.positions === 'object' && !Array.isArray(data.positions)) {
      for (const [id, value] of Object.entries(data.positions).slice(0, 500)) {
        const point = value as { x?: unknown; y?: unknown } | null
        if (/^[1-9]\d*$/.test(id) && point && typeof point.x === 'number' && typeof point.y === 'number'
          && Number.isFinite(point.x) && Number.isFinite(point.y) && point.x >= 0 && point.x <= 200000 && point.y >= 0 && point.y <= 550) positions[id] = { x: point.x, y: point.y }
      }
    }
    return { scale, collapsed, positions }
  } catch { return defaults() }
}

export function saveMapPreferences(storage: Storage, userId: number | null, conversationId: number | null, preferences: MapPreferences): void {
  if (!userId || !conversationId) return
  try { storage.setItem(key(userId, conversationId), JSON.stringify(preferences)) } catch { /* 私密浏览或空间不足时继续使用当前视图。 */ }
}
