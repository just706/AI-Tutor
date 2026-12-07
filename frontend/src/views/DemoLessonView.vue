<template>
  <main class="demo-page">
    <p v-if="loading" role="status">正在加载课程和学习进度…</p>
    <div v-else-if="loadError" role="alert" class="demo-card">{{ loadError }} <button type="button" @click="loadLesson">重新加载</button></div>
    <template v-else-if="course">
    <header class="demo-header">
      <div class="demo-heading">
        <RouterLink class="demo-back" :to="{ name: 'discover', query: { subject: presentation.subject } }">← 返回学习中心</RouterLink>
        <p class="demo-eyebrow">互动实验 · {{ presentation.subject }}</p>
        <h1>{{ course.title }}</h1>
        <p class="demo-intro">{{ course.summary }}</p>
      </div>
      <div v-if="presentation.meta.length" class="demo-meta" aria-label="实验条件">
        <span v-for="item in presentation.meta" :key="item">{{ item }}</span>
      </div>
    </header>

    <DemoCourseGuide :kind="slug" />
    <div v-show="route.query.page === 'demo'">
    <div class="save-banner" role="status" aria-live="polite">
      <span>{{ saveMessage }}</span>
      <button v-if="saveStatus === 'error'" type="button" @click="retrySave">重试保存</button>
      <template v-if="saveStatus === 'conflict'">
        <button type="button" @click="reloadProgress">读取已保存进度</button>
        <button type="button" @click="overwriteProgress">用当前进度覆盖</button>
      </template>
    </div>

    <div class="demo-layout">
      <div class="demo-main">
        <section class="demo-card predict-card" aria-labelledby="predict-title">
          <div class="section-label"><span>01</span> 先预测</div>
          <h2 id="predict-title">{{ presentation.predictionTitle }}</h2>
          <form @submit.prevent="confirmPrediction">
            <fieldset :disabled="predictionConfirmed">
              <legend class="sr-only">选择你的预测</legend>
              <div class="choice-grid">
                <label v-for="option in predictionOptions" :key="option.value" class="choice" :class="{ selected: prediction === option.value }">
                  <input v-model="prediction" type="radio" name="prediction" :value="option.value" />
                  <span>{{ option.label }}</span>
                </label>
              </div>
            </fieldset>
            <button v-if="!predictionConfirmed" class="demo-button primary" type="submit" :disabled="!prediction">确认预测，开始探索</button>
            <div v-else class="prediction-result" role="status">
              <strong>已记录你的预测：{{ predictionOptions.find(option => option.value === prediction)?.label }}</strong>
              <span>{{ presentation.predictionHint }}</span>
              <button class="demo-button text" type="button" :disabled="submitting" @click="resetLesson">重新开始</button>
            </div>
          </form>
        </section>

        <section class="demo-card experiment-card" aria-labelledby="experiment-title">
          <div class="section-label"><span>02</span> 动手探索</div>
          <h2 id="experiment-title">{{ presentation.experimentTitle }}</h2>
          <p class="section-description">{{ presentation.experimentDescription }}</p>
          <div v-if="!predictionConfirmed" class="locked-state">先完成上面的预测，再开始实验。</div>
          <component v-else :is="presentation.experiment" :parameters="parameters" @update="parameters = $event" />
        </section>

        <section class="demo-card practice-card" aria-labelledby="practice-title">
          <div class="section-label"><span>03</span> 试一试</div>
          <h2 id="practice-title">把刚才的发现用起来</h2>
          <p>{{ course.question.prompt }}</p>
          <form @submit.prevent="submitAnswer">
            <fieldset :disabled="!predictionConfirmed || !!attempt || submitting || saveStatus !== 'saved'">
              <legend class="sr-only">选择答案</legend>
              <div class="choice-grid">
                <label v-for="option in course.question.options" :key="option.value" class="choice" :class="{ selected: answer === option.value }">
                  <input v-model="answer" type="radio" name="answer" :value="option.value" />
                  <span>{{ option.label }}</span>
                </label>
              </div>
            </fieldset>
            <button v-if="!attempt" class="demo-button primary" type="submit" :disabled="!predictionConfirmed || !answer || submitting || saveStatus !== 'saved'">{{ submitting ? '正在检查…' : '检查答案' }}</button>
            <p v-if="attemptError" role="alert">{{ attemptError }}</p>
            <div v-if="attempt" class="answer-result" role="status" :class="{ correct: attempt.correct }">
              <strong>{{ attempt.correct ? '回答正确' : '再看一下计算过程' }}</strong>
              <span>{{ attempt.explanation }}</span>
              <button class="demo-button text" type="button" @click="retryAnswer">再试一次</button>
            </div>
          </form>
        </section>
      </div>

      <aside class="demo-aside" aria-label="实验说明">
        <div class="demo-card guide-card">
          <p class="aside-kicker">实验小贴士</p>
          <h2>{{ predictionConfirmed ? presentation.guideTitle : '先做出你的预测' }}</h2>
          <p>{{ predictionConfirmed ? presentation.guideAfter : presentation.guideBefore }}</p>
          <div v-if="predictionConfirmed" class="guide-formula">{{ presentation.formula }}</div>
          <dl><div v-for="term in presentation.terms" :key="term.name"><dt>{{ term.name }}</dt><dd>{{ term.description }}</dd></div></dl>
          <p v-if="presentation.source" class="demo-footnote">参考资料：<a :href="presentation.source.url" target="_blank" rel="noopener noreferrer">{{ presentation.source.title }}</a></p>
          <p v-if="slug === 'array-insertion'" class="demo-footnote"><RouterLink :to="{ name: 'discover', query: { subject: '数据结构', q: '数组与顺序存储' } }">继续学习相关知识点 →</RouterLink></p>
        </div>
        <p class="demo-footnote">进度与作答保存在当前账号中。演示结果不会改变知识点掌握度。</p>
      </aside>
    </div>
    </div>
    </template>
  </main>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { onBeforeRouteLeave, RouterLink, useRoute } from 'vue-router'
import DemoCourseGuide from '../components/DemoCourseGuide.vue'
const route = useRoute()
import { ApiError } from '../api/http'
import { TOKEN_KEY } from '../api/http'
import { getDemo, getDemoProgress, saveDemoProgress, submitDemoAttempt } from '../features/demos/api'
import type { DemoAttempt, DemoCourse, DemoProgress, DemoState } from '../features/demos/types'
import { demoRegistry } from '../features/demos/registry'
const props = withDefaults(defineProps<{ slug?: 'gravity-energy' | 'linear-function' | 'array-insertion' | 'memory-read-write' }>(), { slug: 'gravity-energy' })
const slug = props.slug
const presentation = demoRegistry[slug]

const predictionOptions = [
  { value: 'increase', label: '变大' },
  { value: 'same', label: '不变' },
  { value: 'decrease', label: '变小' },
]
const course = ref<DemoCourse | null>(null)
const loading = ref(true)
const loadError = ref('')
const prediction = ref<DemoState['prediction']>(null)
const predictionConfirmed = ref(false)
const parameters = ref(presentation.defaultParameters())
const answer = ref('')
const attempt = ref<DemoAttempt | null>(null)
const submitting = ref(false)
const attemptError = ref('')
const activeAttemptRequestId = ref<string | null>(null)
const saveStatus = ref<'idle' | 'saving' | 'saved' | 'error' | 'conflict'>('idle')
const saveMessage = computed(() => ({ idle: '尚无修改', saving: '正在保存进度…', saved: '进度已保存', error: '进度未保存，请重试。', conflict: '进度已在其他位置更新，请选择如何处理。' })[saveStatus.value])
let revision = 0
let pending = false
let savingTask: Promise<void> | null = null
let applying = false
let disposed = false
let saveTimer: ReturnType<typeof setTimeout> | undefined
let pendingAttempt: { answer: string; requestId: string } | null = null
const initialToken = localStorage.getItem(TOKEN_KEY)
let accountChanged = false
function invalidateAccount() {
  accountChanged = true
  clearTimeout(saveTimer)
  pending = false
  course.value = null
  attempt.value = null
  loadError.value = '账号已更换，请刷新页面后重新进入课程。'
}
function checkedToken(): string {
  if (accountChanged || !initialToken || localStorage.getItem(TOKEN_KEY) !== initialToken) {
    invalidateAccount()
    throw new Error('account changed')
  }
  return initialToken
}
function onAccountChanged(event: StorageEvent) {
  if (event.key !== TOKEN_KEY && event.key !== null) return
  if (localStorage.getItem(TOKEN_KEY) === initialToken) return
  invalidateAccount()
}

function confirmPrediction() {
  if (prediction.value) predictionConfirmed.value = true
}
async function submitAnswer() {
  if (!course.value || !predictionConfirmed.value || !answer.value || submitting.value || saveStatus.value !== 'saved') return
  submitting.value = true
  attemptError.value = ''
  if (!pendingAttempt || pendingAttempt.answer !== answer.value) pendingAttempt = { answer: answer.value, requestId: crypto.randomUUID() }
  try {
    const result = await submitDemoAttempt(checkedToken(), slug, { contentVersion: course.value.contentVersion, questionId: course.value.question.id, ...pendingAttempt })
    checkedToken()
    if (disposed) return
    attempt.value = result
    activeAttemptRequestId.value = result.requestId
    pendingAttempt = null
  } catch {
    if (!disposed) attemptError.value = '作答结果未确认，请重试。'
  } finally { submitting.value = false }
}
function retryAnswer() {
  answer.value = ''
  attempt.value = null
  activeAttemptRequestId.value = null
  attemptError.value = ''
  pendingAttempt = null
}
function resetLesson() {
  prediction.value = null
  predictionConfirmed.value = false
  parameters.value = presentation.defaultParameters()
  retryAnswer()
}

function stateSnapshot(): DemoState {
  const common = { prediction: prediction.value, predictionConfirmed: predictionConfirmed.value, activeAttemptRequestId: activeAttemptRequestId.value }
  return presentation.stateFromParameters(common, parameters.value)
}
function applyProgress(progress: DemoProgress) {
  applying = true
  revision = progress.revision
  const state = progress.state
  prediction.value = state?.prediction ?? null
  predictionConfirmed.value = state?.predictionConfirmed ?? false
  parameters.value = presentation.parametersFromState(state)
  activeAttemptRequestId.value = state?.activeAttemptRequestId ?? null
  attempt.value = progress.lastAttempt?.requestId === activeAttemptRequestId.value ? progress.lastAttempt : null
  answer.value = attempt.value?.answer ?? ''
  pendingAttempt = null
  attemptError.value = ''
  pending = false
  saveStatus.value = state ? 'saved' : 'idle'
  // Vue 的监听器在同步恢复之后执行，因此在该轮更新完成后才允许自动保存。
  queueMicrotask(() => { applying = false })
}
async function loadLesson() {
  loading.value = true
  loadError.value = ''
  try {
    const token = checkedToken()
    const [definition, progress] = await Promise.all([getDemo(token, slug), getDemoProgress(token, slug)])
    checkedToken()
    if (definition.slug !== slug || definition.template !== slug || progress.contentVersion !== definition.contentVersion || progress.stateVersion !== 1) throw new Error('version')
    course.value = definition
    applyProgress(progress)
  } catch { if (!accountChanged) loadError.value = '课程或进度无法加载，可能是网络问题或课程版本已变更。' }
  finally { loading.value = false }
}
function scheduleSave() {
  if (applying || disposed || !course.value) return
  pending = true
  if (saveStatus.value === 'conflict' || saveStatus.value === 'error') return
  saveStatus.value = 'saving'
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => { void flushSave() }, 300)
}
async function flushSave() {
  if (savingTask) return savingTask
  if (disposed || !course.value || !pending || saveStatus.value === 'conflict') return
  savingTask = (async () => {
    saveStatus.value = 'saving'
    try {
      while (pending && !disposed && course.value) {
        const token = checkedToken()
        pending = false
        const result = await saveDemoProgress(token, slug, course.value.contentVersion, revision, stateSnapshot())
        checkedToken()
        revision = result.revision
      }
      if (!disposed) saveStatus.value = 'saved'
    } catch (error) {
      pending = !accountChanged
      if (!disposed && !accountChanged) saveStatus.value = error instanceof ApiError && error.code === 409 ? 'conflict' : 'error'
    }
  })()
  try { await savingTask } finally { savingTask = null }
}
function retrySave() { saveStatus.value = 'idle'; void flushSave() }
async function reloadProgress() {
  try {
    const progress = await getDemoProgress(checkedToken(), slug)
    checkedToken()
    if (!course.value || progress.contentVersion !== course.value.contentVersion || progress.stateVersion !== 1) throw new Error('version')
    applyProgress(progress)
  } catch { loadError.value = '无法读取已保存进度，请重新加载课程。'; course.value = null }
}
async function overwriteProgress() {
  try {
    const progress = await getDemoProgress(checkedToken(), slug)
    checkedToken()
    if (!course.value || progress.contentVersion !== course.value.contentVersion || progress.stateVersion !== 1) throw new Error('version')
    revision = progress.revision
    pending = true
    saveStatus.value = 'idle'
    await flushSave()
  } catch { loadError.value = '无法确认课程版本，请重新加载课程。'; course.value = null }
}
watch([prediction, predictionConfirmed, parameters, activeAttemptRequestId], scheduleSave)
onMounted(loadLesson)
function warnUnsaved(event: BeforeUnloadEvent) {
  if (!pending && !savingTask && !submitting.value) return
  event.preventDefault()
  event.returnValue = ''
}
window.addEventListener('beforeunload', warnUnsaved)
window.addEventListener('storage', onAccountChanged)
onBeforeRouteLeave(async () => {
  clearTimeout(saveTimer)
  if (pending && saveStatus.value !== 'error' && saveStatus.value !== 'conflict') await flushSave()
  if (pending || savingTask || submitting.value) return window.confirm('当前进度或作答尚未保存，确定离开吗？')
  return true
})
onBeforeUnmount(() => { disposed = true; clearTimeout(saveTimer); window.removeEventListener('beforeunload', warnUnsaved); window.removeEventListener('storage', onAccountChanged) })
</script>

<style scoped>
.demo-page { width: min(1240px, 100%); margin: 0 auto; padding: 32px clamp(16px, 3vw, 36px) 56px; }
.demo-header { display: flex; justify-content: space-between; align-items: end; gap: 24px; margin-bottom: 26px; }
.demo-eyebrow, .aside-kicker { margin: 0 0 8px; color: var(--color-primary); font-size: 13px; font-weight: 750; letter-spacing: .04em; }
h1, h2, p { margin-top: 0; }
.demo-heading h1 { margin-bottom: 8px; font-size: clamp(27px, 3vw, 36px); line-height: 1.2; }
.demo-back { display: inline-block; margin-bottom: 18px; font-size: 13px; font-weight: 700; }
.demo-intro, .section-description { margin-bottom: 0; color: var(--color-muted); line-height: 1.65; }
.save-banner { display: flex; flex-wrap: wrap; gap: 12px; margin: 0 0 16px; color: var(--color-muted); font-size: 13px; }
.save-banner button { border: 0; background: none; color: var(--color-primary); text-decoration: underline; cursor: pointer; }
.demo-meta { display: flex; flex-wrap: wrap; gap: 8px; }
.demo-meta span { padding: 7px 10px; border: 1px solid var(--color-border); border-radius: 6px; color: var(--color-muted); background: var(--color-surface); font-size: 12px; white-space: nowrap; }
.demo-layout { display: grid; grid-template-columns: minmax(0, 1fr) 290px; gap: 20px; align-items: start; }
.demo-main { display: grid; gap: 18px; min-width: 0; }
.demo-aside { display: grid; gap: 14px; }
.demo-card { padding: clamp(20px, 2.5vw, 28px); border: 1px solid var(--color-border); border-radius: 18px; background: var(--color-surface); box-shadow: 0 5px 20px rgba(30, 65, 58, .05); }
.section-label { display: flex; align-items: center; gap: 9px; color: var(--color-primary); font-size: 13px; font-weight: 750; }
.section-label span { display: grid; width: 27px; height: 27px; place-items: center; border-radius: 50%; background: var(--color-primary-soft); font-size: 11px; }
.demo-card h2 { margin: 15px 0 10px; font-size: 19px; line-height: 1.45; }
fieldset { min-width: 0; padding: 0; margin: 18px 0; border: 0; }
.choice-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
.choice { display: flex; align-items: center; gap: 9px; min-height: 48px; padding: 12px; border: 1px solid var(--color-border); border-radius: 11px; cursor: pointer; }
.choice:hover { border-color: var(--color-primary); }
.choice.selected { border-color: var(--color-primary); background: var(--color-primary-soft); }
.choice input { accent-color: var(--color-primary); }
fieldset:disabled .choice { cursor: default; }
.demo-button { display: inline-flex; min-height: 42px; align-items: center; justify-content: center; padding: 9px 16px; border: 1px solid transparent; border-radius: 6px; font-weight: 650; cursor: pointer; }
.demo-button.primary { color: white; background: var(--color-primary); }
.demo-button.primary:disabled { opacity: .5; cursor: not-allowed; }
.demo-button.text { min-height: auto; padding: 2px 0; color: var(--color-primary); background: transparent; text-decoration: underline; justify-self: start; }
.demo-button:focus-visible, .height-slider:focus-visible, .choice:focus-within { outline: 3px solid var(--color-accent); outline-offset: 3px; }
.prediction-result, .answer-result { display: grid; gap: 6px; padding: 14px 16px; border-radius: 7px; background: var(--color-primary-soft); line-height: 1.55; }
.prediction-result strong, .answer-result.correct strong { color: var(--color-primary); }
.answer-result:not(.correct) { background: var(--color-surface-soft); }
.locked-state { display: grid; min-height: 160px; margin-top: 20px; place-items: center; border: 1px dashed var(--color-border); border-radius: 8px; color: var(--color-muted); text-align: center; }
.experiment-controls { margin-top: 22px; }
.control-heading { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; font-weight: 700; }
.control-heading output { color: var(--color-primary); font-size: 22px; font-variant-numeric: tabular-nums; }
.control-heading small, .energy-readout small { font-size: 13px; }
.height-slider { width: 100%; margin: 15px 0 6px; accent-color: var(--color-primary); }
.range-labels { display: flex; justify-content: space-between; color: var(--color-muted); font-size: 12px; }
.energy-readout { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-top: 22px; padding: 18px; border-radius: 8px; background: var(--color-surface-soft); }
.energy-readout > div { display: grid; gap: 7px; }
.energy-readout span, .energy-readout small { color: var(--color-muted); }
.energy-readout span { font-size: 13px; }
.energy-readout strong { font-size: 24px; font-variant-numeric: tabular-nums; }
.energy-readout .formula strong { font-size: 17px; }
.experiment-note, .demo-footnote { margin: 15px 0 0; color: var(--color-muted); font-size: 13px; line-height: 1.7; }
.practice-card > p, .guide-card p { color: var(--color-muted); line-height: 1.7; }
.guide-card h2 { font-size: 20px; }
.guide-formula { padding: 15px; border-radius: 7px; color: var(--color-primary); background: var(--color-primary-soft); font-size: 22px; font-weight: 750; text-align: center; }
dl { display: grid; gap: 12px; margin: 20px 0 0; }
dl div { display: grid; grid-template-columns: 22px 1fr; gap: 8px; font-size: 13px; line-height: 1.5; }
dt { color: var(--color-primary); font-weight: 750; }
dd { margin: 0; color: var(--color-muted); }
.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
@media (max-width: 850px) { .demo-header { align-items: start; flex-direction: column; } .demo-layout { grid-template-columns: 1fr; } .demo-aside { grid-row: 1; } .guide-card dl { grid-template-columns: repeat(2, minmax(0, 1fr)); } .demo-footnote { margin: 0; } }
@media (max-width: 520px) { .demo-page { padding-top: 24px; } .choice-grid { grid-template-columns: 1fr; } .energy-readout { grid-template-columns: 1fr; } .guide-card dl { grid-template-columns: 1fr; } }
</style>
