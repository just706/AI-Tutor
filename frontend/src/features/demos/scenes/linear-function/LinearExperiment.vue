<template>
  <LinearFunctionScene :k="k" :b="b" />
  <div class="experiment-controls">
    <div class="control-heading"><label for="demo-k">斜率 k</label><output for="demo-k">{{ k }}</output></div>
    <input id="demo-k" :value="k" @input="change('k', $event)" class="height-slider" type="range" min="-3" max="3" step="1" />
    <div class="range-labels" aria-hidden="true"><span>−3</span><span>3</span></div>
  </div>
  <div class="experiment-controls">
    <div class="control-heading"><label for="demo-b">截距 b</label><output for="demo-b">{{ b }}</output></div>
    <input id="demo-b" :value="b" @input="change('b', $event)" class="height-slider" type="range" min="-3" max="3" step="1" />
    <div class="range-labels" aria-hidden="true"><span>−3</span><span>3</span></div>
  </div>
  <div class="energy-readout" aria-live="polite" aria-atomic="true">
    <div><span>当 x = 1 时</span><strong>y = {{ k + b }}</strong></div>
    <div class="formula"><span>计算方式</span><strong>y = kx + b</strong><small>{{ k }} × 1 + ({{ b }}) = {{ k + b }}</small></div>
  </div>
  <p class="experiment-note">k 表示 x 每增加 1 时 y 的变化量；b 是直线与 y 轴的交点的纵坐标。k = 0 时是常值函数，其图像为水平直线；一次函数要求 k ≠ 0。</p>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import LinearFunctionScene from './LinearFunctionScene.vue'
const props = defineProps<{ parameters: Record<string, number> }>()
const emit = defineEmits<{ update: [parameters: Record<string, number>] }>()
const k = computed(() => props.parameters.k)
const b = computed(() => props.parameters.b)
function change(name: 'k' | 'b', event: Event) { emit('update', { ...props.parameters, [name]: Number((event.target as HTMLInputElement).value) }) }
</script>
<style scoped src="../experiment.css"></style>
