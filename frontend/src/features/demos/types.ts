export interface DemoOption { value: string; label: string }
export interface DemoCourse {
  slug: string
  contentVersion: string
  subject: string
  title: string
  summary: string
  template: string
  question: { id: string; prompt: string; options: DemoOption[] }
}

export interface DemoStateBase {
  prediction: 'increase' | 'same' | 'decrease' | null
  predictionConfirmed: boolean
  activeAttemptRequestId: string | null
}
export interface GravityDemoState extends DemoStateBase {
  heightM: number
}
export interface LinearDemoState extends DemoStateBase { k: number; b: number }
export interface ArrayDemoState extends DemoStateBase { insertIndex: number }
export interface MemoryDemoState extends DemoStateBase { selected: number; cell0: number; cell1: number; cell2: number; cell3: number }
export type DemoState = GravityDemoState | LinearDemoState | ArrayDemoState | MemoryDemoState

export interface DemoAttempt {
  questionId: string
  answer: string
  correct: boolean
  explanation: string
  requestId: string
}

export interface DemoProgress {
  contentVersion: string
  stateVersion: number
  revision: number
  state: DemoState | null
  lastAttempt: DemoAttempt | null
}
