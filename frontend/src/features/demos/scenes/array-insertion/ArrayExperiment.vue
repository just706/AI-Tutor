<template>
  <div class="array-diagram" aria-label="插入前后数组比较">
    <div><p>插入前</p><ol><li v-for="(value, index) in original" :key="value"><small>索引 {{ index }}</small><strong>{{ value }}</strong></li></ol></div>
    <div><p>插入后</p><ol><li v-for="(value, index) in result" :key="`${value}-${index}`" :class="{ inserted: index === insertIndex, moved: index > insertIndex }"><small>索引 {{ index }}</small><strong>{{ value }}</strong><span>{{ index === insertIndex ? '新元素' : index > insertIndex ? '右移一格' : '不移动' }}</span></li></ol></div>
  </div>
  <div class="experiment-controls">
    <div class="control-heading"><label for="insert-index">插入索引</label><output for="insert-index">{{ insertIndex }}</output></div>
    <input id="insert-index" class="height-slider" type="range" min="0" max="4" step="1" :value="insertIndex" @input="change" />
    <div class="range-labels" aria-hidden="true"><span>0（开头）</span><span>4（末尾）</span></div>
  </div>
  <div class="energy-readout" aria-live="polite" aria-atomic="true"><div><span>需要右移的原有元素</span><strong>{{ 4 - insertIndex }} 个</strong></div><div><span>前提</span><strong>容量充足</strong><small>不包含扩容和复制的成本</small></div></div>
  <section class="step-player" aria-labelledby="step-title">
    <div class="step-header"><div><p class="step-kicker">逐步观察</p><h3 id="step-title">看一看元素如何移动</h3></div><span>步骤 {{ currentStep + 1 }} / {{ steps.length }}</span></div>
    <p class="step-description" role="status">{{ step.description }}</p>
    <ol class="step-cells" aria-label="当前数组内容">
      <li v-for="(value, index) in step.cells" :key="index" :class="{ source: index === step.source, destination: index === step.destination }"><small>索引 {{ index }}</small><strong>{{ value ?? '空' }}</strong><span>{{ index === step.destination ? '写入位置' : index === step.source ? '复制来源' : ' ' }}</span></li>
    </ol>
    <div class="step-controls" aria-label="步骤控制">
      <button type="button" :disabled="currentStep === 0" @click="currentStep--">上一步</button>
      <button type="button" :disabled="currentStep === steps.length - 1" @click="currentStep++">下一步</button>
      <button type="button" :disabled="currentStep === 0" @click="currentStep = 0">重置步骤</button>
    </div>
    <div class="code-panel" aria-label="插入过程示例代码">
      <p>示例代码 <small>当前执行：第 {{ displayCodeLines[step.codeLine] + 1 }} 行</small></p>
      <pre><code><span v-for="(line, index) in codeLines" :key="line" :class="{ active: index === displayCodeLines[step.codeLine] }"><span>{{ index + 1 }}</span>{{ line }}</span></code></pre>
    </div>
    <p class="step-note">每一步展示赋值后的数组；移动时会暂时出现相同的值，直到空位被覆盖。切换位置或重新打开演示会从第一步开始。</p>
  </section>
</template>
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { insertionSteps } from './steps'
const props = defineProps<{ parameters: Record<string, number> }>()
const emit = defineEmits<{ update: [parameters: Record<string, number>] }>()
const original = ['A', 'B', 'C', 'D']
const insertIndex = computed(() => props.parameters.insertIndex)
const result = computed(() => { const items = [...original]; items.splice(insertIndex.value, 0, 'X'); return items })
const currentStep = ref(0)
const steps = computed(() => insertionSteps(insertIndex.value))
const step = computed(() => steps.value[currentStep.value])
const codeLines = ['for (let j = 3; j >= index; j--) {', '  array[j + 1] = array[j]', '}', 'array[index] = "X"']
// 将“写入新元素”映射到最后一行；循环准备和移动分别映射到前两行。
const displayCodeLines = [0, 1, 3]
watch(insertIndex, () => { currentStep.value = 0 }, { flush: 'sync' })
function change(event: Event) { emit('update', { ...props.parameters, insertIndex: Number((event.target as HTMLInputElement).value) }) }
</script>
<style scoped src="../experiment.css"></style>
<style scoped>
.array-diagram { display: grid; gap: 18px; margin-top: 24px; }
.array-diagram p { margin: 0 0 8px; color: var(--color-muted); font-size: 13px; }
ol { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 5px; padding: 0; margin: 0; list-style: none; }
li { display: grid; gap: 5px; min-width: 0; padding: 10px 3px; border: 1px solid var(--color-border); border-radius: 8px; text-align: center; background: var(--color-surface-soft); }
li.inserted { border-color: var(--color-primary); background: var(--color-primary-soft); }
li.moved { border-color: var(--color-accent); }
li small, li span { font-size: 11px; color: var(--color-muted); }
li strong { font-size: 20px; }
.step-player { margin-top: 28px; padding-top: 24px; border-top: 1px solid var(--color-border); }
.step-header { display: flex; justify-content: space-between; align-items: start; gap: 12px; }
.step-header h3 { margin: 0; font-size: 18px; }.step-header > span, .step-kicker { color: var(--color-muted); font-size: 12px; }.step-kicker { margin: 0 0 5px; }
.step-description { min-height: 3em; margin: 16px 0; color: var(--color-text); line-height: 1.6; }
.step-cells li.source { outline: 2px solid var(--color-accent); }.step-cells li.destination { border-color: var(--color-primary); background: var(--color-primary-soft); }
.step-controls { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 18px; }
.step-controls button { min-height: 40px; padding: 8px 14px; border: 1px solid var(--color-border); border-radius: 7px; color: var(--color-text); background: var(--color-surface); cursor: pointer; }
.step-controls button:disabled { opacity: .45; cursor: default; }.step-controls button:focus-visible { outline: 3px solid var(--color-accent); outline-offset: 2px; }
.code-panel { margin-top: 18px; padding: 14px; border-radius: 10px; background: var(--color-surface-soft); }.code-panel p { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 6px; margin: 0 0 10px; font-weight: 700; }.code-panel small { color: var(--color-muted); font-weight: 400; }
pre { margin: 0; overflow-x: auto; font-size: 13px; line-height: 1.8; } code > span { display: block; padding: 1px 6px; } code > span.active { background: var(--color-primary-soft); color: var(--color-primary); font-weight: 700; } code > span > span { display: inline-block; width: 24px; color: var(--color-muted); font-weight: 400; }
.step-note { margin: 12px 0 0; color: var(--color-muted); font-size: 12px; line-height: 1.6; }
@media (max-width: 420px) { li small, li span { font-size: 10px; } }
</style>
