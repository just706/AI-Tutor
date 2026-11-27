<template>
  <GravityEnergyScene :height-m="height" />
  <div class="experiment-controls">
    <div class="control-heading"><label for="demo-height">物体高度</label><output for="demo-height">{{ height.toFixed(1) }} <small>m</small></output></div>
    <input id="demo-height" :value="height" @input="updateHeight" class="height-slider" type="range" min="0" max="5" step="0.1" :aria-valuetext="`${height.toFixed(1)} 米`" />
    <div class="range-labels" aria-hidden="true"><span>0 m · 地面</span><span>5 m</span></div>
  </div>
  <div class="energy-readout" aria-live="polite" aria-atomic="true">
    <div><span>当前重力势能</span><strong>{{ energy }} <small>J</small></strong></div>
    <div class="formula"><span>计算方式</span><strong>E = mgh</strong><small>1 × 9.8 × {{ height.toFixed(1) }} = {{ energy }} J</small></div>
  </div>
  <p class="experiment-note">这是近地面、重力加速度近似不变的模型。以物体放在地面时的状态为零点，此时重力势能为 0 J。</p>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import GravityEnergyScene from './GravityEnergyScene.vue'
import { energyJoules } from './physics'
const props = defineProps<{ parameters: Record<string, number> }>()
const emit = defineEmits<{ update: [parameters: Record<string, number>] }>()
const height = computed(() => props.parameters.heightM)
const energy = computed(() => energyJoules(height.value).toFixed(1))
function updateHeight(event: Event) { emit('update', { heightM: Number((event.target as HTMLInputElement).value) }) }
</script>
<style scoped src="../experiment.css"></style>
