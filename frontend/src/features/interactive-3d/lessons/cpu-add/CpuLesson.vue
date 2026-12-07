<template>
  <main class="cpu-page">
    <RouterLink :to="{ name: 'demoCatalog' }">← 返回互动演示</RouterLink>
    <header><p>互动实验 · 计算机组成</p><h1>CPU 如何执行一条 ADD 指令？</h1><p>这是一台用于教学的简化 CPU，不代表完整的真实微架构。</p></header>
    <DemoCourseGuide kind="cpu-add" />
    <div v-show="route.query.page === 'demo'" class="layout">
      <section class="card">
        <h2>观察数据如何流动</h2>
        <div ref="host" class="canvas" aria-hidden="true"></div>
        <p v-if="!available">3D 场景不可用，仍可使用下方按钮与文字完成实验。</p>
        <p>拖动旋转，滚轮或双指缩放；点击组件，或使用下方按钮查看说明。</p>
        <div class="parts"><button v-for="part in parts" :key="part.id" type="button" :aria-pressed="selected === part.id" @click="select(part.id)">{{ part.name }}</button></div>
        <p><strong>{{ selectedPart.name }}：</strong>{{ selectedPart.description }}</p>
        <div class="registers"><span>R1：{{ state.step >= 5 ? state.result : state.r1 }}</span><span>R2：{{ state.r2 }}</span><span>ALU：{{ state.result ?? '—' }}</span></div>
      </section>
      <section class="card">
        <h2>执行 ADD R1, R2</h2><p>规则：R1 ← R1 + R2；数值为 8 位无符号整数，超过 255 时按 256 取余。</p>
        <form @submit.prevent="reset"><fieldset :disabled="playing"><legend>初始寄存器值（0–255 的整数）</legend><div class="inputs"><label>R1 <input v-model.number="r1" type="number" min="0" max="255" step="1" required /></label><label>R2 <input v-model.number="r2" type="number" min="0" max="255" step="1" required /></label></div><button type="submit">应用并重置</button></fieldset></form>
        <p class="step" role="status"><strong>{{ steps[state.step].title }}</strong><br>{{ steps[state.step].text }}</p>
        <p v-if="state.overflow">结果超过 255，发生溢出，写回值按 256 取余。</p>
        <div class="controls"><button type="button" :disabled="playing || state.step === 5" @click="advance">单步执行</button><button type="button" :disabled="playing || state.step === 5" @click="play">播放</button><button type="button" :disabled="!playing" @click="pause">暂停</button><button type="button" @click="reset">重置</button></div>
        <p>当前实验仅保留在本页面，离开后需重新开始。</p>
      </section>
    </div>
  </main>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import DemoCourseGuide from '../../../../components/DemoCourseGuide.vue'
const route = useRoute()
import { createScene } from '../../engine/scene'
import { initialState, nextStep } from './simulation'
const parts = [
  { id: 'memory', name: '内存', description: '存放等待读取的指令。', position: [-3, 0, 0] as [number,number,number], color: 0x8cb7d1 },
  { id: 'cu', name: '控制单元 CU', description: '读取并解析指令，协调执行过程。', position: [-1, 0, -1] as [number,number,number], color: 0x87bda9 },
  { id: 'registers', name: '寄存器 R1 / R2', description: '保存操作数；R1 同时是结果的写回位置。', position: [1, 0, -1] as [number,number,number], color: 0xe9bb71 },
  { id: 'alu', name: '运算单元 ALU', description: '对读取的操作数执行加法。', position: [1, 0, 1] as [number,number,number], color: 0xe78c70 }
]
const steps = [
 { title: '准备', text: '设置初始值，然后选择单步执行或播放。', target: 'memory' },
 { title: '1 · 取指 Fetch', text: '从内存读取 ADD R1, R2 指令。', target: 'memory' },
 { title: '2 · 译码 Decode', text: '控制单元识别加法操作和两个寄存器。', target: 'cu' },
 { title: '3 · 读取操作数', text: '读取 R1 和 R2，送往 ALU。', target: 'registers' },
 { title: '4 · 执行 Execute', text: 'ALU 将两个操作数相加。', target: 'alu' },
 { title: '5 · 写回 Writeback', text: '将结果写入 R1，R2 保持不变。', target: 'registers' }
]
const r1 = ref(5), r2 = ref(3), state = ref(initialState(5, 3)), selected = ref('memory'), playing = ref(false), available = ref(false), host = ref<HTMLElement | null>(null)
const selectedPart = computed(() => parts.find(p => p.id === selected.value)!)
let scene: ReturnType<typeof createScene> | null = null
let timer: ReturnType<typeof setInterval> | null = null
function select(id: string) { selected.value = id; scene?.highlight(id) }
function pause() { playing.value = false; if (timer) clearInterval(timer); timer = null }
watch(() => route.query.page, page => { if (page !== 'demo') pause() })
function advance() { state.value = nextStep(state.value); select(steps[state.value.step].target); if (state.value.step === 5) pause() }
function play() { if (playing.value || state.value.step === 5) return; playing.value = true; advance(); if (playing.value) timer = setInterval(advance, 1600) }
function reset() { pause(); try { state.value = initialState(r1.value, r2.value); select('memory') } catch { /* 原生表单校验负责提示输入错误。 */ } }
onMounted(() => { try { if (!host.value) return; scene = createScene(host.value, select); parts.forEach(p => scene!.addBox(p.id, p.position, p.color)); scene.highlight(selected.value); available.value = true } catch { scene?.dispose(); scene = null } })
onBeforeUnmount(() => { pause(); scene?.dispose() })
</script>
<style scoped>
.cpu-page { max-width: 1200px; margin: auto; padding: 24px; color: #253c36; } header { margin: 28px 0; } header p { color: #60766e; } h1 { font-size: clamp(26px, 4vw, 40px); } h2 { font-size: 21px; }.layout { display: grid; grid-template-columns: 1.2fr 1fr; gap: 20px; }.card { background: white; border: 1px solid #d7e5df; border-radius: 16px; padding: 22px; }.canvas { height: 340px; border-radius: 12px; overflow: hidden; background: #edf5f2; }.canvas :deep(canvas) { display: block; width: 100%; height: 100%; }.parts,.controls,.inputs,.registers { display: flex; flex-wrap: wrap; gap: 10px; margin: 16px 0; }.registers span { padding: 10px; border-radius: 8px; background: #edf5f2; } button { min-height: 44px; padding: 8px 14px; border: 1px solid #8aaba0; border-radius: 7px; background: #f3faf7; color: #194b3b; cursor: pointer; } button[aria-pressed="true"] { background: #cce8d9; border-color: #286b50; } button:disabled { opacity: .5; cursor: default; } input { width: 100px; min-height: 44px; font: inherit; padding: 6px; border: 1px solid #789087; border-radius: 6px; } fieldset { border: 0; padding: 0; } legend { margin-bottom: 8px; }.step { padding: 16px; background: #f0f7f3; border-radius: 8px; line-height: 1.7; } :focus-visible { outline: 3px solid #b75f20; outline-offset: 2px; } @media(max-width: 800px) { .layout { grid-template-columns: 1fr; } .cpu-page { padding: 16px; } .canvas { height: 280px; } }
</style>
