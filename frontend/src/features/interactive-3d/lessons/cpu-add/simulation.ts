export interface CpuState { step: number; r1: number; r2: number; result: number | null; overflow: boolean }
export function initialState(r1: number, r2: number): CpuState {
  if (![r1, r2].every(n => Number.isInteger(n) && n >= 0 && n <= 255)) throw new RangeError('寄存器值必须是 0 到 255 的整数')
  return { step: 0, r1, r2, result: null, overflow: false }
}
export function nextStep(state: CpuState): CpuState {
  if (state.step >= 5) return state
  const step = state.step + 1
  const sum = state.r1 + state.r2
  return { ...state, step, result: step >= 4 ? sum % 256 : null, overflow: step >= 4 && sum > 255 }
}
