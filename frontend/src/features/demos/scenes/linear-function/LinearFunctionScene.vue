<template>
  <figure class="linear-scene">
    <svg viewBox="0 0 400 400" aria-hidden="true" focusable="false">
      <defs><clipPath id="linear-plot-clip"><rect x="40" y="40" width="320" height="320" /></clipPath></defs>
      <rect x="0" y="0" width="400" height="400" rx="14" fill="#f3f9f7" />
      <g stroke="#d4e5df" stroke-width="1">
        <template v-for="n in ticks" :key="n">
          <line :x1="pixel(n)" y1="40" :x2="pixel(n)" y2="360" />
          <line x1="40" :y1="pixel(n)" x2="360" :y2="pixel(n)" />
        </template>
      </g>
      <g stroke="#526d66" stroke-width="2"><line x1="40" y1="200" x2="360" y2="200" /><line x1="200" y1="40" x2="200" y2="360" /></g>
      <g fill="#526d66" font-size="13"><text x="365" y="204">x</text><text x="205" y="34">y</text><text x="205" y="216">0</text><text x="354" y="219">4</text><text x="29" y="219">−4</text><text x="205" y="46">4</text><text x="205" y="362">−4</text></g>
      <g clip-path="url(#linear-plot-clip)">
        <line x1="40" :y1="pixelY(-4 * slope + intercept)" x2="360" :y2="pixelY(4 * slope + intercept)" stroke="#0f766e" stroke-width="4" />
        <circle :cx="pixel(1)" :cy="pixelY(valueAtOne)" r="6" fill="#df7146" />
      </g>
    </svg>
    <figcaption aria-live="polite">当前 k = {{ slope }}, b = {{ intercept }}。当 x = 1 时，y = {{ valueAtOne }}。</figcaption>
  </figure>
</template>
<script setup lang="ts">
import { computed } from 'vue'
const props = defineProps<{ k: number; b: number }>()
const ticks = [-4, -3, -2, -1, 0, 1, 2, 3, 4]
const slope = computed(() => Number.isFinite(props.k) ? Math.max(-3, Math.min(3, props.k)) : 0)
const intercept = computed(() => Number.isFinite(props.b) ? Math.max(-3, Math.min(3, props.b)) : 0)
const valueAtOne = computed(() => slope.value + intercept.value)
const pixel = (n: number) => 200 + n * 40
const pixelY = (n: number) => 200 - n * 40
</script>
<style scoped>
.linear-scene { margin: 0; }
.linear-scene svg { display: block; width: 100%; max-height: 360px; border: 1px solid #d6e7df; border-radius: 14px; }
.linear-scene figcaption { margin-top: 10px; color: var(--color-muted); font-size: .9rem; line-height: 1.6; }
</style>
