<template>
  <section class="learning-map" aria-label="当前会话的学习地图">
    <span class="map-announcement" aria-live="polite">{{ moveAnnouncement }}</span>
    <div class="map-heading">
      <div><strong>学习地图</strong><p>按提问顺序回顾当前会话。</p></div>
      <div v-if="turns.length" class="map-tools" aria-label="地图视图控制">
        <button type="button" aria-label="缩小地图" :disabled="scale <= 0.75" @click="setScale(Math.max(0.75, scale - 0.25))">−</button>
        <button type="button" aria-label="重置地图缩放" @click="setScale(1)">{{ Math.round(scale * 100) }}%</button>
        <button type="button" aria-label="放大地图" :disabled="scale >= 1.5" @click="setScale(Math.min(1.5, scale + 0.25))">+</button>
        <button type="button" @click="locateLast">定位最新问题</button>
        <button type="button" @click="resetPositions">整理卡片</button>
      </div>
    </div>
    <nav v-if="branchTree.length > 1 || collapsed.size" class="branch-tree" aria-label="会话分支">
      <strong>探索分支</strong>
      <ol>
        <li v-for="row in branchTree" :key="row.conversation.id" :style="{ paddingInlineStart: `${row.depth * 18}px` }">
          <button v-if="hasChildren(row.conversation.id)" type="button" :aria-expanded="!collapsed.has(row.conversation.id)" :aria-label="`${collapsed.has(row.conversation.id) ? '展开' : '折叠'} ${row.conversation.title} 的分支`" @click="toggleBranch(row.conversation.id)">{{ collapsed.has(row.conversation.id) ? '+' : '−' }}</button>
          <button type="button" :aria-current="row.conversation.id === currentId ? 'page' : undefined" @click="$emit('open-conversation', row.conversation.id)">{{ row.depth ? '↳ ' : '' }}{{ row.conversation.title }}</button>
        </li>
      </ol>
    </nav>
    <p v-if="!turns.length" class="map-empty">发送第一个问题后，学习路径会显示在这里。</p>
    <div v-else class="map-content">
      <div ref="mapScroller" class="map-scroll" role="region" aria-label="学习路径" tabindex="0">
        <ol class="map-path" :style="{ zoom: scale, width: `${canvasWidth}px` }">
          <svg class="map-lines" :width="canvasWidth" height="720" aria-hidden="true">
            <line v-for="index in Math.max(0, turns.length - 1)" :key="index" :x1="point(index - 1).x + 220" :y1="point(index - 1).y + 70" :x2="point(index).x" :y2="point(index).y + 70" />
          </svg>
          <li v-for="(turn, index) in turns" :key="turn.questionIndex" :data-turn="index" :style="{ left: `${point(index).x}px`, top: `${point(index).y}px` }">
            <button v-if="turn.question.id" class="drag-handle" type="button" :aria-label="`移动第 ${index + 1} 张卡片，使用方向键调整`" @pointerdown="startDrag($event, index)" @pointermove="moveDrag($event)" @pointerup="finishDrag" @pointercancel="cancelDrag" @lostpointercapture="finishDrag" @keydown="moveKey($event, index)">移动卡片 ⋮⋮</button>
            <button type="button" class="map-card" :class="{ selected: selected === index }"
              :aria-pressed="selected === index" @click="selected = index">
              <span>第 {{ index + 1 }} 次提问</span>
              <strong>{{ turn.question.messageContent }}</strong>
              <small>{{ status(turn) }}</small>
            </button>
            <div v-if="branchesFor(turn).length" class="card-branches">
              <span>从此处展开</span>
              <button v-for="child in branchesFor(turn)" :key="child.id" type="button" @click="$emit('open-conversation', child.id)">↳ {{ child.title }}</button>
            </div>
          </li>
        </ol>
      </div>
      <aside v-if="active" class="map-detail" aria-label="问题详情">
        <div class="detail-heading"><strong>第 {{ selected + 1 }} 次提问</strong>
          <button type="button" :aria-expanded="expanded" @click="expanded = !expanded">{{ expanded ? '折叠回答' : '展开回答' }}</button>
        </div>
        <p class="detail-question">{{ active.question.messageContent }}</p>
        <div v-if="active.question.id" class="move-controls" aria-label="调整卡片位置">
          <button type="button" @click="moveBy(selected, -20, 0)">左移</button><button type="button" @click="moveBy(selected, 20, 0)">右移</button><button type="button" @click="moveBy(selected, 0, -20)">上移</button><button type="button" @click="moveBy(selected, 0, 20)">下移</button>
        </div>
        <div v-if="expanded" class="detail-answer">
          <template v-if="active.answers.length">
            <div v-for="(answer, index) in active.answers" :key="index">
              <div v-if="answer.messageContent" class="markdown-body" v-html="renderMarkdown(answer.messageContent)" />
              <MessageStreamStatus :message="answer" />
              <RagSources :sources="answer.sources" />
            </div>
          </template>
          <p v-else>{{ status(active) }}</p>
        </div>
        <button type="button" @click="$emit('locate', active.questionIndex)">在对话中查看</button>
        <button v-if="canBranch && branchAnswer?.id && !branchAnswer.streamState" type="button" :disabled="branching" @click="$emit('branch', branchAnswer.id)">从这里开始分支</button>
      </aside>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import type { ChatMessage, Conversation } from '../types/domain'
import { learningTurns, type LearningTurn } from '../features/learning-map/turns'
import { branchRows } from '../features/learning-map/branches'
import { readMapPreferences, saveMapPreferences } from '../features/learning-map/preferences'
import { renderMarkdown } from '../utils/markdown'
import MessageStreamStatus from './MessageStreamStatus.vue'
import RagSources from './RagSources.vue'

const props = defineProps<{ messages: ChatMessage[], conversations: Conversation[], currentId: number | null, userId: number | null, canBranch?: boolean, branching?: boolean }>()
defineEmits<{ locate: [index: number], branch: [answerId: number], 'open-conversation': [id: number] }>()
const collapsed = ref(new Set<number>())
const branchTree = computed(() => props.currentId ? branchRows(props.conversations, props.currentId, collapsed.value) : [])
function hasChildren(id: number) { return props.conversations.some(item => item.parentConversationId === id) }
function branchesFor(turn: LearningTurn) {
  const answerIds = new Set(turn.answers.map(answer => answer.id).filter(id => id !== undefined))
  return props.conversations.filter(item => item.parentConversationId === props.currentId && item.parentMessageId != null && answerIds.has(item.parentMessageId))
}
function toggleBranch(id: number) { const next = new Set(collapsed.value); if (next.has(id)) next.delete(id); else next.add(id); collapsed.value = next; persist() }
const turns = computed(() => learningTurns(props.messages))
const selected = ref(0)
const scale = ref(1)
const positions = ref<Record<string, { x: number; y: number }>>({})
const moveAnnouncement = ref('')
const canvasWidth = computed(() => Math.max(220, turns.value.length * 254))
function point(index: number) { const id = turns.value[index]?.question.id; return (id && positions.value[String(id)]) || { x: index * 254, y: 20 } }
function setPoint(index: number, x: number, y: number) { const id = turns.value[index]?.question.id; if (!id) return; positions.value = { ...positions.value, [id]: { x: Math.max(0, Math.min(canvasWidth.value - 220, x)), y: Math.max(0, Math.min(550, y)) } } }
function persist() { try { saveMapPreferences(localStorage, props.userId, props.currentId, { scale: scale.value, collapsed: [...collapsed.value], positions: positions.value }) } catch { /* 存储不可用时保留内存状态。 */ } }
function setScale(value: number) { scale.value = value; persist() }
function moveBy(index: number, dx: number, dy: number) { const current = point(index); setPoint(index, current.x + dx, current.y + dy); const updated = point(index); moveAnnouncement.value = updated.x === current.x && updated.y === current.y ? `第 ${index + 1} 张卡片已到边界` : `第 ${index + 1} 张卡片已${dx < 0 ? '左移' : dx > 0 ? '右移' : dy < 0 ? '上移' : '下移'}`; persist() }
function moveKey(event: KeyboardEvent, index: number) { const moves: Record<string, [number, number]> = { ArrowLeft: [-15, 0], ArrowRight: [15, 0], ArrowUp: [0, -15], ArrowDown: [0, 15] }; const delta = moves[event.key]; if (delta) { event.preventDefault(); moveBy(index, delta[0], delta[1]) } }
let drag: { index: number; id: number; startX: number; startY: number; x: number; y: number } | null = null
function startDrag(event: PointerEvent, index: number) { if (event.button !== 0) return; const current = point(index); drag = { index, id: event.pointerId, startX: event.clientX, startY: event.clientY, x: current.x, y: current.y }; (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId) }
function moveDrag(event: PointerEvent) { if (!drag || drag.id !== event.pointerId) return; setPoint(drag.index, drag.x + (event.clientX - drag.startX) / scale.value, drag.y + (event.clientY - drag.startY) / scale.value) }
function finishDrag() { if (drag) { drag = null; persist() } }
function cancelDrag() { if (drag) { setPoint(drag.index, drag.x, drag.y); drag = null; persist() } }
function resetPositions() { positions.value = {}; persist() }
const expanded = ref(true)
const mapScroller = ref<HTMLElement | null>(null)
const active = computed(() => turns.value[selected.value])
const branchAnswer = computed(() => active.value?.answers[active.value.answers.length - 1])
watch(() => [props.userId, props.currentId], () => {
  selected.value = 0; expanded.value = true
  drag = null
  try { const saved = readMapPreferences(localStorage, props.userId, props.currentId); scale.value = saved.scale; collapsed.value = new Set(saved.collapsed); positions.value = saved.positions || {} }
  catch { scale.value = 1; collapsed.value = new Set(); positions.value = {} }
}, { immediate: true })
watch(() => turns.value.length, count => { if (selected.value >= count) selected.value = Math.max(0, count - 1) })
function status(turn: LearningTurn) {
  if (turn.question.ragStatus === 'failed' || turn.question.ragStatus === 'interrupted') return '回答未完成，可在对话中重试'
  if (turn.question.ragStatus === 'processing' || turn.question.ragStatus === 'uncertain') return '回答状态待确认'
  if (turn.answers.some(answer => answer.streamState === 'interrupted')) return '回答已中断'
  if (turn.answers.some(answer => answer.streamState === 'streaming')) return '正在回答'
  return turn.answers.length ? '查看回答' : '暂无回答'
}
async function locateLast() {
  selected.value = turns.value.length - 1
  await nextTick()
  mapScroller.value?.querySelector<HTMLElement>(`[data-turn="${selected.value}"]`)?.scrollIntoView({ block: 'nearest', inline: 'center' })
}
</script>

<style scoped>
.learning-map { flex: 1; min-height: 0; overflow: auto; padding: 20px; background: #f6f8f5; }
.map-announcement { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.map-heading, .detail-heading { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }
.map-tools { display: flex; flex-wrap: wrap; gap: 6px; }
.map-heading strong { font-size: 18px; color: #24433d; }
.map-heading p, .map-empty { color: #657975; font-size: 13px; }
.branch-tree { margin-top: 16px; padding: 12px; border: 1px solid #dce8e0; border-radius: 10px; background: white; }
.branch-tree ol { list-style: none; margin: 8px 0 0; padding: 0; }
.branch-tree li { display: flex; flex-wrap: wrap; gap: 6px; margin: 4px 0; }
.branch-tree button[aria-current="page"] { background: #e3f3e9; font-weight: 700; }
button { cursor: pointer; border: 1px solid #c5d7ce; border-radius: 9px; background: white; color: #29584e; padding: 8px 12px; min-height: 40px; }
button:focus-visible, .map-scroll:focus-visible { outline: 3px solid #489b83; outline-offset: 3px; }
.map-content { display: grid; grid-template-columns: minmax(0, 1fr) minmax(220px, 320px); gap: 16px; margin-top: 20px; }
.map-scroll { overflow: auto; min-width: 0; padding: 8px 8px 20px; }
.map-path { position: relative; height: 720px; margin: 0; padding: 0; list-style: none; }
.map-path li { position: absolute; width: 220px; }
.map-lines { position: absolute; inset: 0; pointer-events: none; overflow: visible; }
.map-lines line { stroke: #9ebcb0; stroke-width: 2; }
.drag-handle { cursor: grab; touch-action: none; -webkit-user-select: none; user-select: none; font-size: 12px; margin-bottom: 4px; }
.drag-handle:active { cursor: grabbing; }
.move-controls { display: flex; flex-wrap: wrap; gap: 5px; }
.map-card { display: flex; flex-direction: column; align-items: flex-start; gap: 12px; width: 220px; min-height: 140px; padding: 16px; text-align: left; box-shadow: 0 3px 12px #24433d0d; }
.map-card.selected { border-color: #36836c; box-shadow: 0 0 0 2px #36836c33; }
.map-card span, .map-card small { color: #657975; font-size: 12px; }
.card-branches { display: flex; flex-direction: column; align-items: flex-start; gap: 5px; margin: 12px 0 0 18px; padding-left: 12px; border-left: 2px solid #9ebcb0; width: 200px; }
.card-branches span { font-size: 12px; color: #657975; }
.card-branches button { max-width: 100%; text-align: left; overflow-wrap: anywhere; }
.map-card strong { color: #263e38; overflow-wrap: anywhere; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
.map-detail { min-width: 0; padding: 16px; background: white; border: 1px solid #dde8e1; border-radius: 12px; overflow-wrap: anywhere; }
.detail-question { font-weight: 600; color: #24433d; white-space: pre-wrap; }
.detail-answer { margin: 16px 0; max-height: 50vh; overflow: auto; }
@media (max-width: 800px) { .map-content { grid-template-columns: minmax(0, 1fr); } }
@media (pointer: coarse) { button { min-height: 44px; } }
</style>
