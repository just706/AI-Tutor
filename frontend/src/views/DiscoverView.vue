<template>
  <main ref="pageRoot" class="discover-page">
    <template v-if="selectedResource">
      <div class="detail-wrap">
        <button class="back-link" type="button" @click="closeResource">← 返回学习中心</button>
        <article class="detail-card">
          <div class="resource-icon large" aria-hidden="true">{{ subjectMark(selectedResource.subject) }}</div>
          <p class="detail-kicker">精选资料 · {{ selectedResource.subject }}</p>
          <h1>{{ selectedResource.title }}</h1>
          <p class="detail-description">{{ selectedResource.description }}</p>
          <dl class="resource-facts">
            <div><dt>来源</dt><dd>{{ selectedResource.provider }}</dd></div>
            <div><dt>语言</dt><dd>{{ selectedResource.language }}</dd></div>
            <div><dt>适合</dt><dd>{{ selectedResource.audience }}</dd></div>
            <div><dt>链接核验</dt><dd>{{ selectedResource.checkedAt }}</dd></div>
          </dl>
          <p class="detail-note">你将前往资料原站阅读，内容及使用方式以原站说明为准。</p>
          <a class="primary-action" :href="selectedResource.url" target="_blank" rel="noopener noreferrer">打开原站 <span aria-hidden="true">↗</span></a>
        </article>
      </div>
    </template>
    <template v-else-if="resourceId">
      <div class="detail-wrap"><button class="back-link" type="button" @click="closeResource">← 返回学习中心</button><div class="status-panel" role="alert">没有找到这份资料，请返回学习中心选择其他内容。</div></div>
    </template>
    <template v-else>
      <header class="intro">
        <div class="intro-copy">
          <p class="eyebrow">DISCOVER &amp; LEARN</p>
          <h1>找到你的下一个学习方向</h1>
          <p>从一个感兴趣的主题开始，浏览知识点、精选资料和互动演示。</p>
          <label class="search-label" for="discover-search">搜索学习内容</label>
          <div class="search-box"><el-icon aria-hidden="true"><Search /></el-icon><input id="discover-search" v-model.trim="search" type="search" placeholder="搜索学科、知识点或资料" /></div>
        </div>
        <div class="intro-art" aria-hidden="true"><div class="art-orbit orbit-one"></div><div class="art-orbit orbit-two"></div><div class="art-symbol">✦</div><span class="art-label label-one">探索</span><span class="art-label label-two">学习</span><span class="art-label label-three">实践</span></div>
      </header>

      <section class="browse-section" aria-labelledby="browse-title">
        <div class="browse-heading"><div><p class="eyebrow">EXPLORE</p><h2 id="browse-title">探索学习内容</h2><p>选择一个学科，找到适合你的开始方式。</p></div></div>
        <div class="browse-layout">
          <nav class="subject-nav" aria-label="学科分类">
            <button v-for="item in categories" :key="item" type="button" :class="{ active: category === item }" :aria-pressed="category === item" @click="category = item">{{ item }}</button>
          </nav>
          <div class="browse-content">
            <div class="content-heading"><div><h3>{{ category === '全部' ? '全部内容' : category }}</h3><p>{{ search ? `“${search}” 的搜索结果` : '挑选一个你感兴趣的主题' }}</p></div></div>
            <div v-if="knowledgeLoading" class="status-panel" role="status">正在加载知识目录…</div>
            <div v-if="knowledgeError" class="status-panel error" role="alert">知识目录加载失败。<button type="button" @click="loadKnowledge">重试</button></div>
            <div v-if="demoLoading && flags.demoEnabled" class="status-panel" role="status">正在加载互动演示…</div>
            <div v-if="demoError && flags.demoEnabled" class="status-panel error" role="alert">互动演示加载失败。<button type="button" @click="loadDemos">重试演示</button></div>
            <p v-if="!knowledgeLoading && !visibleKnowledge.length && !visibleResources.length && !visibleDemos.length && !knowledgeError && !demoLoading && !demoError" class="status-panel">没有找到相关内容，试试其他关键词或学科。</p>

            <section v-if="visibleKnowledge.length" class="content-group" aria-labelledby="knowledge-title">
              <div class="group-heading"><div><h4 id="knowledge-title">知识点</h4><p>选择主题，进入学习或练习。</p></div></div>
              <div class="card-grid">
                <article v-for="point in visibleKnowledge" :key="point.id" class="learning-card">
                  <div class="card-top"><span class="card-icon knowledge-icon" aria-hidden="true">{{ subjectMark(point.subject) }}</span><span class="type-label">知识点</span></div>
                  <div class="card-body"><p class="card-subject">{{ point.subject }}</p><h5>{{ point.name }}</h5><p>从这个知识点开始，按自己的节奏学习。</p></div>
                  <RouterLink class="card-link" :to="{ name: 'learn', query: { subject: point.subject, knowledgePointId: String(point.id) } }">学习此知识点 <span aria-hidden="true">→</span></RouterLink>
                </article>
              </div>
            </section>

            <section v-if="visibleResources.length" class="content-group" aria-labelledby="resources-title">
              <div class="group-heading"><div><h4 id="resources-title">精选资料</h4><p>了解资料后，再前往原站阅读。</p></div></div>
              <div class="card-grid">
                <article v-for="resource in visibleResources" :key="resource.id" class="learning-card">
                  <div class="card-top"><span class="card-icon resource-icon" aria-hidden="true">{{ subjectMark(resource.subject) }}</span><span class="type-label">精选资料</span></div>
                  <div class="card-body"><p class="card-subject">{{ resource.subject }} · {{ resource.language }}</p><h5>{{ resource.title }}</h5><p>{{ resource.description }}</p></div>
                  <RouterLink class="card-link" :to="resourceLink(resource.id)">查看资料 <span aria-hidden="true">→</span></RouterLink>
                </article>
              </div>
            </section>

            <section v-if="visibleDemos.length" class="content-group" aria-labelledby="demos-title">
              <div class="group-heading"><div><h4 id="demos-title">互动演示</h4><p>动手改变参数，观察结果。</p></div></div>
              <div class="card-grid">
                <article v-for="demo in visibleDemos" :key="demo.slug" class="learning-card">
                  <div class="card-top"><span class="card-icon demo-icon" aria-hidden="true">✦</span><span class="type-label">互动演示</span></div>
                  <div class="card-body"><p class="card-subject">{{ demoSubject(demo) }}</p><h5>{{ demo.title }}</h5><p>{{ demo.summary }}</p></div>
                  <RouterLink class="card-link" :to="{ name: demoRoute(demo.slug) }">打开互动演示 <span aria-hidden="true">→</span></RouterLink>
                </article>
              </div>
            </section>
          </div>
        </div>
      </section>
      <p class="design-credit">视觉参考：<a href="https://vibefather.ai/t/online-learning-platform" target="_blank" rel="noopener noreferrer">VibeFather · Online Learning Platform</a>（CC BY-NC 4.0）</p>
    </template>
  </main>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { Search } from '@element-plus/icons-vue'
import { listKnowledgeTree } from '../api'
import { TOKEN_KEY } from '../api/http'
import { useFeatureFlags } from '../composables/useFeatureFlags'
import { listDemos } from '../features/demos/api'
import type { DemoCourse } from '../features/demos/types'
import { learningResources } from '../features/discover/resources'
import type { KnowledgePoint } from '../types/domain'
import { flattenKnowledgePoints } from '../utils/knowledge'

const route = useRoute()
const router = useRouter()
const pageRoot = ref<HTMLElement | null>(null)
const { flags, ensureLoaded } = useFeatureFlags()
const category = ref('全部')
const search = ref('')
const knowledge = ref<KnowledgePoint[]>([])
const knowledgeLoading = ref(true)
const knowledgeError = ref(false)
const demos = ref<DemoCourse[]>([])
const demoLoading = ref(false)
const demoError = ref(false)
let knowledgeRequest = 0
let demoRequest = 0
let disposed = false
const initialToken = localStorage.getItem(TOKEN_KEY)

const resourceId = computed(() => typeof route.query.resource === 'string' ? route.query.resource : '')
const selectedResource = computed(() => learningResources.find(item => item.id === resourceId.value))
const allKnowledge = computed(() => flattenKnowledgePoints(knowledge.value).filter(point => point.parentId !== 0 || !point.children?.length))
const availableDemos = computed(() => flags.value.demoEnabled ? demos.value.filter(demo => demoRoute(demo.slug) && demo.slug === demo.template) : [])
const categories = computed(() => {
  const names = new Set<string>()
  knowledge.value.forEach(point => { if (point.subject) names.add(point.subject) })
  learningResources.forEach(resource => names.add(resource.subject))
  availableDemos.value.forEach(demo => names.add(demoSubject(demo)))
  const preferred = ['Java', '数据结构', '计算机网络', '操作系统', '数学', '物理']
  return ['全部', ...preferred.filter(name => names.delete(name)), ...Array.from(names).sort((a, b) => a.localeCompare(b, 'zh-CN'))]
})
const matches = (subject: string, ...words: string[]) =>
  (category.value === '全部' || category.value === subject) && (!search.value || words.some(word => word.toLocaleLowerCase().includes(search.value.toLocaleLowerCase())))
const visibleKnowledge = computed(() => allKnowledge.value.filter(point => matches(point.subject, point.name, point.subject)))
const visibleResources = computed(() => learningResources.filter(resource => matches(resource.subject, resource.title, resource.subject, resource.description, resource.provider)))
const visibleDemos = computed(() => availableDemos.value.filter(demo => matches(demoSubject(demo), demo.title, demo.summary, demoSubject(demo))))

function demoSubject(demo: DemoCourse) { return demo.subject === 'computer-architecture' ? '计算机组成' : demo.subject === 'physics' ? '物理' : demo.subject === 'math' ? '数学' : demo.subject === 'computer-science' ? '数据结构' : demo.subject }
function demoRoute(slug: string) { return slug === 'memory-read-write' ? 'memoryDemo' : slug === 'gravity-energy' ? 'gravityDemo' : slug === 'linear-function' ? 'linearDemo' : slug === 'array-insertion' ? 'arrayDemo' : '' }
function subjectMark(subject: string) { return ({ Java: 'J', 数据结构: '结', 计算机网络: '网', 操作系统: '系', 数学: '∑', 物理: 'φ' } as Record<string, string>)[subject] || subject.slice(0, 1) }
function resourceLink(id: string) { return { name: 'discover', query: { resource: id, ...(category.value !== '全部' ? { subject: category.value } : {}), ...(search.value ? { q: search.value } : {}) } } }
function closeResource() {
  const { resource: _resource, ...query } = route.query
  void router.push({ name: 'discover', query })
}
async function loadKnowledge() {
  const request = ++knowledgeRequest
  knowledgeLoading.value = true
  knowledgeError.value = false
  try {
    if (!initialToken || localStorage.getItem(TOKEN_KEY) !== initialToken) throw new Error('账号已更换')
    const result = await listKnowledgeTree()
    if (!disposed && request === knowledgeRequest && localStorage.getItem(TOKEN_KEY) === initialToken) knowledge.value = result
  } catch {
    if (!disposed && request === knowledgeRequest) { knowledge.value = []; knowledgeError.value = true }
  } finally { if (!disposed && request === knowledgeRequest) knowledgeLoading.value = false }
}
async function loadDemos() {
  const request = ++demoRequest
  if (!flags.value.demoEnabled) { demos.value = []; demoError.value = false; demoLoading.value = false; return }
  demoLoading.value = true
  demoError.value = false
  try {
    if (!initialToken) throw new Error('未登录')
    const result = await listDemos(initialToken)
    if (!disposed && request === demoRequest && flags.value.demoEnabled && localStorage.getItem(TOKEN_KEY) === initialToken) demos.value = result
  } catch { if (!disposed && request === demoRequest) { demos.value = []; demoError.value = true } }
  finally { if (!disposed && request === demoRequest) demoLoading.value = false }
}
function accountChanged(event: StorageEvent) {
  if ((event.key === TOKEN_KEY || event.key === null) && localStorage.getItem(TOKEN_KEY) !== initialToken) {
    knowledgeRequest++; demoRequest++; knowledge.value = []; demos.value = []; knowledgeLoading.value = false; demoLoading.value = false; knowledgeError.value = true
  }
}
watch(() => flags.value.demoEnabled, () => { void loadDemos() }, { immediate: true })
watch(categories, items => { if (!items.includes(category.value)) category.value = '全部' })
watch(() => route.query.resource, () => {
  if (resourceId.value) void nextTick(() => { pageRoot.value?.closest('.workspace-content')?.scrollTo({ top: 0 }) })
  if (!resourceId.value) {
    category.value = typeof route.query.subject === 'string' ? route.query.subject : '全部'
    search.value = typeof route.query.q === 'string' ? route.query.q : ''
  }
}, { immediate: true })
onMounted(() => { window.addEventListener('storage', accountChanged); void loadKnowledge(); void ensureLoaded() })
onBeforeUnmount(() => { disposed = true; knowledgeRequest++; demoRequest++; window.removeEventListener('storage', accountChanged) })
</script>

<style scoped>
.discover-page { width: min(1280px, 100%); margin: 0 auto; padding: 6px 0 40px; }
.intro { position: relative; overflow: hidden; min-height: 260px; display: flex; align-items: center; justify-content: space-between; padding: 36px clamp(24px, 4vw, 52px); border: 1px solid #dbe8e5; border-radius: 22px; background: radial-gradient(circle at 88% 15%, #d6eee7, transparent 36%), linear-gradient(120deg, #fffefb 38%, #edf7f2); box-shadow: 0 14px 42px rgba(34, 76, 66, .07); }
.intro-copy { position: relative; z-index: 1; width: min(650px, 100%); }
.eyebrow { margin: 0 0 8px; color: var(--color-primary); font-size: 11px; font-weight: 800; letter-spacing: .13em; }
.intro h1 { margin: 0 0 10px; font-size: clamp(26px, 3vw, 38px); letter-spacing: -.035em; line-height: 1.25; }
.intro-copy > p:not(.eyebrow) { margin: 0; color: var(--color-muted); font-size: 15px; line-height: 1.7; }
.search-label { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; }
.search-box { display: flex; gap: 11px; align-items: center; margin-top: 23px; padding: 0 16px; max-width: 515px; height: 52px; color: var(--color-muted); border: 1px solid #d7e5e0; border-radius: 13px; background: #fff; box-shadow: 0 6px 18px rgba(34, 76, 66, .06); }
.search-box:focus-within { outline: 3px solid var(--color-primary-soft); border-color: var(--color-primary); }
.search-box input { width: 100%; min-width: 0; border: 0; outline: 0; color: var(--color-text); background: transparent; }
.search-box input::placeholder { color: var(--color-muted); }
.intro-art { position: absolute; right: 65px; top: 14px; width: 236px; height: 220px; color: var(--color-primary); }
.art-orbit { position: absolute; inset: 22px; border: 1px solid var(--color-border); border-radius: 50%; transform: rotate(-25deg) scaleY(.68); }
.orbit-two { transform: rotate(38deg) scaleY(.68); }
.art-symbol { position: absolute; inset: 67px; display: grid; place-items: center; border-radius: 28px; color: var(--color-primary); background: var(--color-primary-soft); font-size: 48px; }
.art-label { position: absolute; padding: 7px 12px; border: 1px solid var(--color-border); border-radius: 20px; background: var(--color-surface); font-size: 12px; font-weight: 700; box-shadow: 0 4px 15px rgba(15, 23, 42, .06); }
.label-one { top: 23px; left: 7px; } .label-two { right: -9px; top: 100px; } .label-three { left: 26px; bottom: 15px; }
.browse-section { margin-top: 37px; }
.browse-heading h2 { margin: 0; font-size: 23px; }.browse-heading > div > p:last-child { margin: 8px 0 0; color: var(--color-muted); font-size: 14px; }
.browse-layout { display: grid; grid-template-columns: 154px minmax(0, 1fr); gap: 26px; margin-top: 23px; }
.subject-nav { display: flex; flex-direction: column; align-items: stretch; gap: 5px; padding-right: 18px; border-right: 1px solid var(--color-border); }
.subject-nav button { min-height: 43px; padding: 10px 14px; border: 0; border-radius: 9px; color: var(--color-muted); background: transparent; text-align: left; cursor: pointer; }
.subject-nav button:hover { background: var(--color-surface-soft); color: var(--color-text); }.subject-nav button.active { color: var(--color-primary); background: var(--color-primary-soft); font-weight: 750; }
.browse-content { min-width: 0; }.content-heading { margin: 1px 0 22px; }.content-heading h3 { margin: 0; font-size: 20px; }.content-heading p { margin: 7px 0 0; font-size: 13px; color: var(--color-muted); }
.content-group + .content-group { margin-top: 34px; }.group-heading { display: flex; margin-bottom: 13px; }.group-heading h4 { margin: 0; font-size: 16px; }.group-heading p { margin: 5px 0 0; color: var(--color-muted); font-size: 13px; }
.card-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 230px), 1fr)); gap: 14px; }
.learning-card { display: flex; flex-direction: column; min-width: 0; min-height: 195px; padding: 21px; border: 1px solid var(--color-border); border-radius: 18px; background: var(--color-surface); box-shadow: 0 3px 12px rgba(30, 65, 58, .035); transition: transform .18s ease, border-color .18s ease, box-shadow .18s ease; }
.learning-card:hover, .learning-card:focus-within { transform: translateY(-3px); border-color: var(--color-primary); box-shadow: 0 12px 28px rgba(30, 65, 58, .10); }.card-top { display: flex; align-items: start; justify-content: space-between; gap: 12px; }.card-icon { flex: none; display: grid; place-items: center; width: 44px; height: 44px; border-radius: 13px; font-size: 19px; font-weight: 800; }.knowledge-icon { color: var(--color-primary); background: var(--color-primary-soft); }.resource-icon { color: var(--color-accent); background: var(--color-surface-soft); }.demo-icon { color: var(--color-warm); background: var(--color-surface-soft); }
.type-label { padding: 4px 8px; border-radius: 6px; color: var(--color-muted); background: var(--color-surface-soft); font-size: 11px; white-space: nowrap; }.card-body { flex: 1; }.card-subject { margin: 13px 0 5px !important; font-size: 12px !important; color: var(--color-primary) !important; font-weight: 650; }.card-body h5 { margin: 0; font-size: 16px; line-height: 1.45; }.card-body > p:not(.card-subject) { margin: 6px 0 0; color: var(--color-muted); font-size: 13px; line-height: 1.65; }.card-link { align-self: flex-start; display: inline-flex; gap: 8px; margin-top: 16px; color: var(--color-primary); font-size: 13px; font-weight: 700; }.card-link:hover { text-decoration: underline; }
.status-panel { margin-bottom: 14px; padding: 18px; border: 1px solid var(--color-border); border-radius: 10px; color: var(--color-muted); background: var(--color-surface); line-height: 1.6; }.status-panel.error button { margin-left: 8px; border: 0; background: none; color: var(--color-primary); text-decoration: underline; cursor: pointer; }
.detail-wrap { max-width: 830px; margin: 0 auto; }.back-link { padding: 9px 0; border: 0; color: var(--color-primary); background: none; font-weight: 700; cursor: pointer; }.detail-card { margin-top: 20px; padding: clamp(24px, 5vw, 48px); border: 1px solid var(--color-border); border-radius: 16px; background: var(--color-surface); box-shadow: var(--shadow-soft); }.resource-icon.large { display: grid; place-items: center; width: 56px; height: 56px; border-radius: 16px; font-size: 24px; font-weight: 800; }.detail-kicker { margin: 24px 0 8px; color: var(--color-primary); font-size: 13px; font-weight: 700; }.detail-card h1 { margin: 0; font-size: clamp(25px, 4vw, 34px); }.detail-description { max-width: 620px; margin: 14px 0 26px; color: var(--color-muted); line-height: 1.8; }.resource-facts { display: grid; gap: 0; margin: 0; border-top: 1px solid var(--color-border); }.resource-facts div { display: grid; grid-template-columns: 95px 1fr; gap: 12px; padding: 14px 0; border-bottom: 1px solid var(--color-border); font-size: 14px; }.resource-facts dt { color: var(--color-muted); }.resource-facts dd { margin: 0; }.detail-note { margin: 24px 0 16px; color: var(--color-muted); font-size: 13px; line-height: 1.7; }.primary-action { display: inline-flex; align-items: center; justify-content: center; gap: 9px; min-height: 44px; padding: 10px 18px; border-radius: 8px; background: var(--color-primary); color: white; font-weight: 700; }.primary-action:hover { background: var(--color-primary-strong); }
button:focus-visible, a:focus-visible { outline: 3px solid var(--color-accent); outline-offset: 3px; }
.design-credit { margin: 40px 0 0; color: var(--color-muted); font-size: 12px; line-height: 1.6; }.design-credit a { color: inherit; text-decoration: underline; }
@media (max-width: 1050px) { .intro-art { right: 20px; opacity: .45; }.intro-copy { width: min(570px, 75%); } }
@media (max-width: 700px) { .discover-page { padding: 0 0 32px; }.intro { min-height: 0; padding: 27px 23px; }.intro-copy { width: 100%; }.intro-art { display: none; }.browse-section { margin-top: 30px; }.browse-layout { grid-template-columns: 1fr; gap: 22px; }.subject-nav { flex-direction: row; flex-wrap: wrap; gap: 6px; padding: 0 0 14px; border-right: 0; border-bottom: 1px solid var(--color-border); }.subject-nav button { min-height: 40px; padding: 8px 13px; }.card-grid { grid-template-columns: repeat(auto-fill, minmax(min(100%, 220px), 1fr)); }.learning-card { min-height: 180px; } }
@media (prefers-reduced-motion: reduce) { .learning-card { transition: none; }.learning-card:hover, .learning-card:focus-within { transform: none; } }
</style>
