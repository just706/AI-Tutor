export const MASS_KG = 1
export const GRAVITY_MS2 = 9.8
export const MAX_HEIGHT_M = 5

/** 将场景限制在课程规定的近地面范围内。 */
export function normalizeHeight(heightM: number): number {
  return Number.isFinite(heightM) ? Math.min(MAX_HEIGHT_M, Math.max(0, heightM)) : 0
}

/** 以地面为零势能参考面，计算示例物体的重力势能。 */
export function energyJoules(heightM: number): number {
  return MASS_KG * GRAVITY_MS2 * normalizeHeight(heightM)
}
