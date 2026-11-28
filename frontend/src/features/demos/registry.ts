import { defineAsyncComponent, type Component } from 'vue'
import type { DemoState } from './types'

export interface DemoPresentation {
  subject: string; meta: string[]; predictionTitle: string; predictionHint: string
  experimentTitle: string; experimentDescription: string
  guideTitle: string; guideBefore: string; guideAfter: string; formula: string
  source?: { title: string; url: string }
  terms: { name: string; description: string }[]
  experiment: Component
  defaultParameters: () => Record<string, number>
  parametersFromState: (state: DemoState | null) => Record<string, number>
  stateFromParameters: (base: Pick<DemoState, 'prediction' | 'predictionConfirmed' | 'activeAttemptRequestId'>, parameters: Record<string, number>) => DemoState
}

export const demoRegistry: Record<string, DemoPresentation> = {
  'gravity-energy': {
    subject: '物理', meta: ['质量 1 kg', 'g = 9.8 N/kg', '放在地面时为零点'],
    predictionTitle: '如果物体从 1 米升到 2 米，重力势能会怎样？', predictionHint: '把下方高度从 1 米调整到 2 米，观察重力势能的变化。',
    experimentTitle: '改变高度，观察变化', experimentDescription: '拖动滑块，或用键盘方向键调整。高度表示物体从放在地面的位置上升的距离。',
    guideTitle: '高度越高，势能越大', guideBefore: '本次实验以物体放在地面时的状态为参考零点，确认预测后即可调整高度。',
    guideAfter: '在质量和重力加速度不变时，重力势能与相对高度成正比。', formula: 'E = mgh',
    terms: [{ name: 'E', description: '重力势能，单位焦耳（J）' }, { name: 'm', description: '质量，单位千克（kg）' }, { name: 'g', description: '重力加速度，取 9.8 N/kg' }, { name: 'h', description: '从地面位置上升的高度，单位米（m）' }],
    experiment: defineAsyncComponent(() => import('./scenes/gravity-energy/GravityExperiment.vue')),
    defaultParameters: () => ({ heightM: 1 }),
    parametersFromState: state => ({ heightM: state && 'heightM' in state ? state.heightM : 1 }),
    stateFromParameters: (base, p) => ({ ...base, heightM: p.heightM })
  },
  'linear-function': {
    subject: '数学', meta: [], predictionTitle: '当 b = 0、x = 1 时，k 从 1 增大到 2，y 会怎样？',
    predictionHint: '将 b 保持为 0，把 k 从 1 调到 2，观察 x = 1 时的 y 值。',
    experimentTitle: '改变参数，观察直线', experimentDescription: '拖动滑块，或用键盘方向键调整 k 和 b，观察直线与数值。',
    guideTitle: '观察斜率和截距', guideBefore: '先预测，再调整直线参数查看结果。',
    guideAfter: '观察 k 如何改变直线的方向和倾斜程度，以及 b 如何改变它与 y 轴的交点。', formula: 'y = kx + b',
    source: { title: 'OpenStax：Linear Functions', url: 'https://openstax.org/books/college-algebra-2e/pages/4-1-linear-functions' },
    terms: [{ name: 'k', description: '斜率：x 每增加 1 时 y 的变化量' }, { name: 'b', description: '截距：直线与 y 轴交点的纵坐标' }],
    experiment: defineAsyncComponent(() => import('./scenes/linear-function/LinearExperiment.vue')),
    defaultParameters: () => ({ k: 1, b: 0 }),
    parametersFromState: state => ({ k: state && 'k' in state ? state.k : 1, b: state && 'b' in state ? state.b : 0 }),
    stateFromParameters: (base, p) => ({ ...base, k: p.k, b: p.b })
  },
  'array-insertion': {
    subject: '数据结构', meta: ['初始长度 4', '假设容量充足', '索引从 0 开始'],
    predictionTitle: '插入位置从索引 3 移到索引 1，要移动的原有元素数量会怎样？',
    predictionHint: '将插入索引从 3 调到 1，比较需要向右移动的元素数量。',
    experimentTitle: '选择位置，观察移动', experimentDescription: '使用滑块选择插入索引，观察新元素和原有元素的位置。',
    guideTitle: '靠前插入，需要移动更多元素', guideBefore: '假设数组容量充足，先预测插入位置改变会如何影响移动数量。',
    guideAfter: '插入索引及其后面的原有元素依次右移一格；末尾插入无需移动原有元素。这里不考虑扩容。', formula: '移动数量 = 4 − 插入索引',
    source: { title: 'Open Data Structures：ArrayStack', url: 'https://opendatastructures.org/ods-java/2_1_ArrayStack_Fast_Stack_O.html' },
    terms: [{ name: '索引', description: '从 0 开始的位置编号' }, { name: '容量', description: '本演示假设有足够空间，不展示扩容' }],
    experiment: defineAsyncComponent(() => import('./scenes/array-insertion/ArrayExperiment.vue')),
    defaultParameters: () => ({ insertIndex: 3 }),
    parametersFromState: state => ({ insertIndex: state && 'insertIndex' in state ? state.insertIndex : 3 }),
    stateFromParameters: (base, p) => ({ ...base, insertIndex: p.insertIndex })
  }
}
