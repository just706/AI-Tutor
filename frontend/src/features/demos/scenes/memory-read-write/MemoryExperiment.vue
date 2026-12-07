<template>
  <div class="memory-lab">
    <p>选择一个存储单元：地址用二进制表示，数据用十进制表示。</p>
    <div class="diagram"><div class="cpu"><strong>CPU</strong><small>发出地址 · 读写数据</small></div><div class="connection">地址 →<br>数据 ↔</div><div class="cells" aria-label="存储单元">
      <button v-for="(address, index) in addresses" :key="address" type="button" :aria-pressed="selected === index" :class="{selected: selected === index}" @click="select(index)"><small>地址 {{ address }}</small><strong>{{ parameters[`cell${index}`] }}</strong><span>{{ selected === index ? '已选择' : '选择单元' }}</span></button>
    </div></div>
    <div class="controls"><label for="memory-value">写入数据（十进制整数 0–255）</label><input id="memory-value" v-model="input" type="number" min="0" max="255" step="1" />
      <div class="buttons"><button type="button" @click="start('read')">读取</button><button type="button" @click="start('write')">写入</button><button type="button" @click="reset">重置存储器</button></div>
    </div>
    <p v-if="error" role="alert">{{ error }}</p>
    <div class="status" role="status" aria-live="polite"><strong>{{ message }}</strong><p v-if="operation">步骤 {{ step + 1 }} / 3 · {{ detail }}</p></div>
    <div v-if="operation" class="buttons"><button type="button" :disabled="step === 2" @click="next">下一步</button><button type="button" :disabled="step === 2" @click="finish">直接完成</button></div>
    <div class="task"><strong>动手任务</strong><p>将地址 00 的数据写为 30，再读取地址 00 验证。</p><p role="status">{{ taskStatus }}</p></div>
    <p class="note">这是简化示意，不表示完整的真实总线时序。刷新后保存单元内容和选中地址，步骤与任务状态重新开始。</p>
  </div>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
const props = defineProps<{ parameters: Record<string, number> }>()
const emit = defineEmits<{ update: [parameters: Record<string, number>] }>()
const addresses = ['00', '01', '10', '11']
const selected = computed(() => props.parameters.selected)
const input = ref('30')
const operation = ref<'read' | 'write' | null>(null)
const step = ref(0)
const target = ref(0)
const value = ref(0)
const error = ref('')
const written = ref(false)
const taskComplete = ref(false)
const message = computed(() => !operation.value ? `已选择地址 ${addresses[selected.value]}，当前数据为 ${props.parameters[`cell${selected.value}`]}。` : step.value === 2 ? `${operation.value === 'read' ? '读取' : '写入'}完成：地址 ${addresses[target.value]}，数据 ${value.value}。` : `${operation.value === 'read' ? '读取' : '写入'}进行中`)
const detail = computed(() => step.value === 0 ? `CPU 发出地址 ${addresses[target.value]}。` : step.value === 1 ? `存储器定位地址 ${addresses[target.value]} 对应的单元。` : operation.value === 'read' ? '该单元的数据返回 CPU。' : '新数据已写入；地址保持不变。')
const taskStatus = computed(() => taskComplete.value ? '任务完成：已写入 30 并读取验证。' : written.value ? '已写入 30，接下来读取地址 00 验证。' : '等待写入地址 00。')
function select(index: number) { emit('update', { ...props.parameters, selected: index }); operation.value = null; error.value = '' }
function start(kind: 'read' | 'write') {
  const n = Number(input.value)
  if (kind === 'write' && (input.value.trim() === '' || !Number.isInteger(n) || n < 0 || n > 255)) { error.value = '请输入 0 到 255 之间的整数。'; return }
  error.value = ''; target.value = selected.value; value.value = kind === 'read' ? props.parameters[`cell${selected.value}`] : n; operation.value = kind; step.value = 0
}
function next() {
  if (!operation.value || step.value >= 2) return
  step.value++
  if (step.value === 2) {
    if (operation.value === 'write') { emit('update', { ...props.parameters, [`cell${target.value}`]: value.value }); if (target.value === 0) { written.value = value.value === 30; taskComplete.value = false } }
    else if (target.value === 0 && value.value === 30 && written.value) taskComplete.value = true
  }
}
function finish() { while (step.value < 2) next() }
function reset() { emit('update', { selected: 0, cell0: 12, cell1: 35, cell2: 8, cell3: 21 }); operation.value = null; error.value = ''; written.value = false; taskComplete.value = false; input.value = '30' }
</script>
<style scoped>
.memory-lab{margin-top:20px;line-height:1.6}.diagram{display:grid;grid-template-columns:auto auto 1fr;align-items:center;gap:12px;padding:20px;background:var(--color-surface-soft);border-radius:12px}.cpu{display:grid;text-align:center;padding:18px;border:2px solid var(--color-primary);border-radius:10px}.cpu small,.cells small,.cells span{color:var(--color-muted);font-size:12px}.connection{color:var(--color-primary);font-weight:700}.cells{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.cells button{display:grid;gap:4px;min-height:86px;border:1px solid var(--color-border);border-radius:8px;background:var(--color-surface);cursor:pointer}.cells button.selected{outline:2px solid var(--color-primary);background:var(--color-primary-soft)}.cells strong{font-size:22px}.controls{display:grid;gap:8px;margin-top:20px}.controls input{font:inherit;min-height:48px;padding:8px;max-width:180px;border:1px solid #767676;border-radius:6px}.buttons{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}.buttons button{min-height:44px;padding:8px 14px;border:1px solid var(--color-primary);border-radius:7px;background:var(--color-surface);color:var(--color-primary);font-weight:700;cursor:pointer}.buttons button:disabled{opacity:.5;cursor:default}button:focus-visible,input:focus-visible{outline:3px solid var(--color-accent);outline-offset:3px}.status,.task{padding:15px;margin-top:16px;border-radius:8px;background:var(--color-primary-soft)}.status p,.task p{margin:5px 0 0}.note{font-size:13px;color:var(--color-muted)}@media(max-width:520px){.diagram{grid-template-columns:1fr}.connection{text-align:center}.cpu{padding:8px}}
</style>
