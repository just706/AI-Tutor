<template>
  <div class="chat-workbench">
    <section class="chat-main panel">
      <header class="chat-main-head" aria-label="会话操作">
        <div class="chat-head-actions">
          <el-button :aria-pressed="mapOpen" @click="mapOpen = !mapOpen">{{ mapOpen ? '返回对话' : '学习地图' }}</el-button>
          <el-button v-if="workspaceStore.activeLearningSession && !learningFlow" :disabled="workspaceStore.sending || workspaceStore.loadingMessages" @click="completeLearningSession">完成本次会话</el-button>
          <el-tooltip :content="historySearchOpen ? '关闭记录搜索' : '查找聊天记录'" placement="bottom">
            <el-button
              :aria-label="historySearchOpen ? '关闭记录搜索' : '查找聊天记录'"
              :icon="Search"
              circle
              @click="toggleHistorySearch"
            />
          </el-tooltip>
          <el-tooltip content="新学习会话" placement="bottom">
            <el-button aria-label="新学习会话" :icon="Plus" circle @click="createNewConversation" />
          </el-tooltip>
        </div>
      </header>

      <div v-if="isRagConversation" class="source-summary">
        <span>当前教材：{{ sourcesLoading ? '正在加载…' : selectedTextbookNames || '尚未选择' }}</span>
        <el-button text type="primary" :disabled="!!learningFlow || workspaceStore.sending" @click="openTextbooks">选择教材</el-button>
      </div>
      <el-alert v-if="isRagConversation && unavailableTextbooks" type="warning" :closable="false"
        :title="learningFlow ? '部分教材已删除或尚未处理完成。请等待处理完成，或结束本轮学习后重新选择教材。' : '部分教材已删除或尚未处理完成，请重新选择教材后提问。'" />

      <section v-if="historySearchOpen && !mapOpen" class="chat-history-search">
        <div class="history-search-row">
          <el-input
            v-model.trim="historyQuery"
            :prefix-icon="Search"
            clearable
            placeholder="搜索当前对话里的关键词..."
            @keydown.enter.prevent="goToNextSearchResult"
          />
          <span class="history-result-count">{{ historySearchLabel }}</span>
          <el-button :icon="ArrowUp" circle :disabled="historySearchResults.length === 0" @click="goToPreviousSearchResult" />
          <el-button :icon="ArrowDown" circle :disabled="historySearchResults.length === 0" @click="goToNextSearchResult" />
          <el-button :icon="Close" circle @click="closeHistorySearch" />
        </div>

        <div v-if="historyQuery && historySearchResults.length > 0" class="history-result-strip">
          <button
            v-for="result in historySearchResults"
            :key="`${result.messageIndex}-${result.resultIndex}`"
            class="history-result-item"
            :class="{ active: activeResultIndex === result.resultIndex }"
            type="button"
            @click="goToSearchResult(result.resultIndex)"
          >
            <strong>{{ result.roleLabel }} · 第 {{ result.messageIndex + 1 }} 条</strong>
            <span>{{ result.snippet }}</span>
          </button>
        </div>
      </section>

      <LearningMap v-if="mapOpen" :messages="workspaceStore.messages" :conversations="workspaceStore.conversations" :current-id="workspaceStore.currentConversationId" :user-id="authStore.user?.id ?? null" :can-branch="workspaceStore.currentConversation?.mode === 'chat' && !learningFlow && !workspaceStore.sending" :branching="branching" @locate="locateMapMessage" @branch="startBranch" @open-conversation="openMapConversation" />
      <div v-show="!mapOpen" ref="messageScroller" v-loading="workspaceStore.loadingMessages" class="message-list wide">
        <div v-if="workspaceStore.messages.length === 0" class="empty-chat">
          <h3>把问题交给 AI Tutor</h3>
          <p v-if="isRagConversation">先选择教材，再围绕其中的概念提问；也可以输入一个具体主题，点击“依据教材学习”完成诊断、讲解和练习。</p>
          <p v-else>可以直接输入“我想学习 HashMap”，也可以从左侧导航进入学习路径、图谱和练习。</p>
        </div>

        <article
          v-for="(message, index) in workspaceStore.messages"
          :key="`${message.createTime}-${index}`"
          class="message"
          :class="[
            message.role,
            {
              'search-match': matchedMessageIndexes.has(index),
              'active-search-match': activeMessageIndex === index
            }
          ]"
          :data-message-index="index"
        >
          <div class="message-meta">{{ message.role === 'user' ? '你' : 'AI Tutor' }}</div>
          <div
            v-if="message.role === 'assistant' && message.messageContent"
            class="message-bubble markdown-body"
            v-html="renderMarkdown(message.messageContent)"
          />
          <div v-else class="message-bubble">{{ message.messageContent }}</div>
          <MessageStreamStatus :message="message" />
          <RagSources :sources="message.sources" />
          <RagRetry :message="message" />
          <div v-if="message.role === 'assistant' && message.memoryUpdates?.length" class="message-memory-updates">
            <span v-for="update in message.memoryUpdates" :key="update">{{ update }}</span>
          </div>
          <div v-if="message.role === 'assistant' && !message.streamState && !isRagConversation && !learningFlow" class="message-quick-actions">
            <el-button
              v-for="action in quickPromptActions"
              :key="action.prompt"
              size="small"
              plain
              @click="sendPrompt(action.prompt)"
            >
              {{ action.label }}
            </el-button>
          </div>
          <div v-if="message.role === 'assistant' && message.actions?.length" class="message-actions">
            <button
              v-for="action in message.actions"
              :key="`${message.createTime}-${action.actionType}-${action.routeName}`"
              class="message-action-card"
              :data-impact="action.impactLevel"
              type="button"
              @click="runTutorAction(action)"
            >
              <span>
                <strong>{{ action.title }}</strong>
                <small>{{ action.description }}</small>
              </span>
              <em>{{ action.label }}</em>
            </button>
          </div>
        </article>
      </div>

      <section v-if="learningFlow" class="learning-flow" aria-label="循序学习进度">
        <strong>循序学习 · {{ flowStageLabel }}</strong>
        <p v-if="learningFlow.selectionReason">{{ learningFlow.selectionReason }}</p>
        <p v-if="learningFlow.textbookBased">本轮教材已固定。回答下方的引用是本轮备课资料；更换教材请先结束本轮学习。</p>
        <p v-if="learningFlow.stage === 'CLARIFYING'">请在下方补充所属领域、定义或一小段参考资料，再发送。</p>
        <p v-else-if="learningFlow.options.length">根据上方题目选择一个答案；不确定时可以回顾资料。</p>
        <div class="flow-actions">
          <el-button v-for="(option, index) in learningFlow.options" :key="index"
            :disabled="flowBusy"
            @click="sendFlow(String.fromCharCode(65 + index), 'answer')">{{ String.fromCharCode(65 + index) }}. {{ option }}</el-button>
          <el-button v-if="learningFlow.canContinue" type="primary" :disabled="flowBusy"
            @click="sendFlow('开始理解检查', 'continue')">开始理解检查</el-button>
          <el-button text :disabled="workspaceStore.sending || workspaceStore.loadingMessages"
            @click="completeLearningSession">结束本轮学习</el-button>
        </div>
        <small>仅记录本轮作答；题目和参考答案由模型依据所提供资料生成，不等同于掌握度评定。</small>
      </section>
      <footer class="composer">
        <el-input
          v-model="draft"
          type="textarea"
          aria-label="输入消息"
          resize="none"
          :autosize="{ minRows: 2, maxRows: 5 }"
          placeholder="问一个问题，或让 AI Tutor 继续解释当前知识点..."
          @keydown.enter.exact.prevent="send"
        />
        <div class="composer-actions">
          <el-button v-if="workspaceStore.sending" @click="workspaceStore.stopReceiving()">停止接收</el-button>
          <el-button type="primary" :icon="Promotion" :loading="workspaceStore.sending"
            :disabled="workspaceStore.loadingMessages || workspaceStore.savingDocuments || (isRagConversation && (sourcesLoading || !workspaceStore.currentConversation?.documentIds.length || unavailableTextbooks))" @click="send">
            发送
          </el-button>
          <el-button v-if="!learningFlow && featureFlags.sequentialLearningEnabled" :disabled="!draft.trim() || flowBusy"
            @click="sendFlow(draft, 'start')">{{ isRagConversation ? '依据教材学习' : '循序学习' }}</el-button>
        </div>
      </footer>
    </section>

  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  ArrowDown,
  ArrowUp,
  Close,
  Plus,
  Promotion,
  Search
} from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import {
  listDocuments, branchConversation
} from '../api'
import { useFeatureFlags } from '../composables/useFeatureFlags'
import { useWorkspaceStore } from '../stores/workspace'
import { useAuthStore } from '../stores/auth'
import type {
  LearningDocument,
  TutorAction
} from '../types/domain'
import { renderMarkdown } from '../utils/markdown'
import MessageStreamStatus from '../components/MessageStreamStatus.vue'
import RagSources from '../components/RagSources.vue'
import RagRetry from '../components/RagRetry.vue'
import LearningMap from '../components/LearningMap.vue'

interface HistorySearchResult {
  resultIndex: number
  messageIndex: number
  roleLabel: string
  snippet: string
}

const workspaceStore = useWorkspaceStore()
const authStore = useAuthStore()
const { flags: featureFlags, ensureLoaded } = useFeatureFlags()
void ensureLoaded()
const route = useRoute()
const router = useRouter()
const draft = ref('')
const mapOpen = ref(false)
const branching = ref(false)
const historySearchOpen = ref(false)
const historyQuery = ref('')
const activeResultIndex = ref(0)
const messageScroller = ref<HTMLElement | null>(null)
const documents = ref<LearningDocument[]>([])
const sourcesLoading = ref(false)

const quickPromptActions = [
  { label: '举例解释', prompt: '请用一个具体例子解释一下。' },
  { label: '补前置知识', prompt: '请先帮我补齐理解这个问题需要的前置知识。' },
  { label: '生成练习', prompt: '请基于当前知识点生成一道练习题。' },
  { label: '总结一下', prompt: '请总结一下当前知识点和下一步。' }
]

const isRagConversation = computed(() => workspaceStore.currentConversation?.mode === 'rag')
const learningFlow = computed(() => workspaceStore.activeLearningSession?.flow)
const flowStageLabel = computed(() => learningFlow.value ? ({CLARIFYING:'确认主题', DIAGNOSING:'诊断理解',
  TEACHING:'针对性讲解', CHECKING:'理解检查', RETEACHING:'补充讲解', PRACTICE:'应用练习', FEEDBACK:'本轮反馈', REVIEW:'需要复习'}[learningFlow.value.stage]) : '')
const selectedTextbookNames = computed(() => (workspaceStore.currentConversation?.documentIds || [])
  .map(id => documents.value.find(document => document.id === id)?.fileName || `资料 #${id}（不可用）`).join('、'))
const unavailableTextbooks = computed(() => !sourcesLoading.value && (workspaceStore.currentConversation?.documentIds || [])
  .some(id => !documents.value.some(document => document.id === id && document.processStatus === 'completed')))
const flowBusy = computed(() => workspaceStore.sending || workspaceStore.loadingMessages || workspaceStore.savingDocuments
  || (isRagConversation.value && (sourcesLoading.value || unavailableTextbooks.value || !workspaceStore.currentConversation?.documentIds.length)))
const normalizedHistoryQuery = computed(() => historyQuery.value.trim().toLowerCase())
const historySearchResults = computed<HistorySearchResult[]>(() => {
  const keyword = normalizedHistoryQuery.value
  if (!keyword) {
    return []
  }

  return workspaceStore.messages
    .map((message, messageIndex) => ({
      messageIndex,
      roleLabel: message.role === 'user' ? '你' : 'AI Tutor',
      snippet: buildSearchSnippet(message.messageContent, keyword),
      matched: message.messageContent.toLowerCase().includes(keyword)
    }))
    .filter((result) => result.matched)
    .map((result, resultIndex) => ({
      resultIndex,
      messageIndex: result.messageIndex,
      roleLabel: result.roleLabel,
      snippet: result.snippet
    }))
})
const matchedMessageIndexes = computed(() =>
  new Set(historySearchResults.value.map((result) => result.messageIndex))
)
const activeHistoryResult = computed(() => historySearchResults.value[activeResultIndex.value] || null)
const activeMessageIndex = computed(() => activeHistoryResult.value?.messageIndex ?? -1)
const historySearchLabel = computed(() => {
  if (!normalizedHistoryQuery.value) {
    return '输入关键词'
  }
  if (historySearchResults.value.length === 0) {
    return '无匹配'
  }
  return `${activeResultIndex.value + 1} / ${historySearchResults.value.length}`
})

onMounted(async () => {
  try {
    await loadSourcesSummary()
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '加载聊天失败')
  }
})

watch(
  () => workspaceStore.messages.length,
  async (newLength, oldLength) => {
    await nextTick()
    if (!messageScroller.value || newLength === 0) {
      return
    }

    const lastMessage = workspaceStore.messages[newLength - 1]
    const isSingleNewMessage = newLength === oldLength + 1
    if (isSingleNewMessage && workspaceStore.sending && lastMessage?.role === 'assistant') {
      scrollToMessageStart(newLength - 1)
      return
    }

    messageScroller.value.scrollTop = messageScroller.value.scrollHeight
  }
)

watch(
  () => workspaceStore.messages[workspaceStore.messages.length - 1]?.messageContent,
  async () => {
    const scroller = messageScroller.value
    if (!scroller || !workspaceStore.sending || normalizedHistoryQuery.value) return
    const nearBottom = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 100
    await nextTick()
    if (nearBottom) scroller.scrollTop = scroller.scrollHeight
  }
)

watch(normalizedHistoryQuery, async (keyword) => {
  activeResultIndex.value = 0
  if (keyword && historySearchResults.value.length > 0) {
    await nextTick()
    scrollToActiveSearchResult()
  }
})

watch(
  () => workspaceStore.currentConversationId,
  () => {
    historyQuery.value = ''
    activeResultIndex.value = 0
  }
)

async function loadSourcesSummary() {
  sourcesLoading.value = true
  try {
    documents.value = await listDocuments()
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '加载资料来源失败')
  } finally {
    sourcesLoading.value = false
  }
}

async function createNewConversation() {
  workspaceStore.startDraftConversation()
  await router.push({ name: 'chat' })
}

function openTextbooks() {
  return router.push({ name: 'library', query: { conversationId: workspaceStore.currentConversationId || undefined } })
}

function toggleHistorySearch() {
  mapOpen.value = false
  historySearchOpen.value = !historySearchOpen.value
  if (!historySearchOpen.value) {
    historyQuery.value = ''
    activeResultIndex.value = 0
  }
}

async function locateMapMessage(index: number) {
  mapOpen.value = false
  await nextTick()
  messageScroller.value?.querySelector<HTMLElement>(`[data-message-index="${index}"]`)?.scrollIntoView({ block: 'center' })
}

async function openMapConversation(id: number) {
  if (id === workspaceStore.currentConversationId) return
  try { await workspaceStore.selectConversation(id) }
  catch (error) { ElMessage.error(error instanceof Error ? error.message : '打开分支失败') }
}

async function startBranch(answerId: number) {
  const conversationId = workspaceStore.currentConversationId
  if (!conversationId || branching.value) return
  branching.value = true
  try {
    const result = await branchConversation(conversationId, answerId)
    if (workspaceStore.currentConversationId !== conversationId) return
    await workspaceStore.loadConversations(result.conversationId)
    ElMessage.success('已创建分支，可以继续提问')
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '创建分支失败')
  } finally { branching.value = false }
}

function closeHistorySearch() {
  historySearchOpen.value = false
  historyQuery.value = ''
  activeResultIndex.value = 0
}

async function goToPreviousSearchResult() {
  if (historySearchResults.value.length === 0) {
    return
  }
  activeResultIndex.value =
    (activeResultIndex.value - 1 + historySearchResults.value.length) % historySearchResults.value.length
  await nextTick()
  scrollToActiveSearchResult()
}

async function goToNextSearchResult() {
  if (historySearchResults.value.length === 0) {
    return
  }
  activeResultIndex.value = (activeResultIndex.value + 1) % historySearchResults.value.length
  await nextTick()
  scrollToActiveSearchResult()
}

async function goToSearchResult(resultIndex: number) {
  activeResultIndex.value = resultIndex
  await nextTick()
  scrollToActiveSearchResult()
}

function scrollToActiveSearchResult() {
  if (!activeHistoryResult.value || !messageScroller.value) {
    return
  }
  const target = messageScroller.value.querySelector<HTMLElement>(
    `[data-message-index="${activeHistoryResult.value.messageIndex}"]`
  )
  target?.scrollIntoView({ block: 'center', behavior: 'smooth' })
}

function scrollToMessageStart(messageIndex: number) {
  if (!messageScroller.value) {
    return
  }
  const target = messageScroller.value.querySelector<HTMLElement>(`[data-message-index="${messageIndex}"]`)
  target?.scrollIntoView({ block: 'start', behavior: 'smooth' })
}

function buildSearchSnippet(content: string, keyword: string) {
  const normalizedContent = content.replace(/\s+/g, ' ').trim()
  const position = normalizedContent.toLowerCase().indexOf(keyword)
  if (position < 0) {
    return normalizedContent.slice(0, 90)
  }
  const start = Math.max(0, position - 28)
  const end = Math.min(normalizedContent.length, position + keyword.length + 52)
  return `${start > 0 ? '...' : ''}${normalizedContent.slice(start, end)}${end < normalizedContent.length ? '...' : ''}`
}

async function runTutorAction(action: TutorAction) {
  if (!action.routeName) {
    return
  }

  const query: Record<string, string> = {}
  const payload = action.payload || {}
  if (payload.knowledgePointId) {
    query.knowledgePointId = String(payload.knowledgePointId)
  }
  if (payload.subject) {
    query.subject = String(payload.subject)
  }
  if (payload.topic) {
    query.topic = String(payload.topic)
    query.source = 'chat'
  }

  await router.push({ name: action.routeName, query })
}

async function send() {
  await sendPrompt(draft.value)
}

async function sendPrompt(content: string) {
  const message = content.trim()
  if (!message) {
    return
  }
  try {
    const completed = await workspaceStore.sendMessage(message)
    if (completed && content === draft.value) draft.value = ''
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '发送失败')
  }
}

async function sendFlow(content: string, action: import('../types/domain').LearningFlowAction) {
  if (!content.trim() || flowBusy.value) return
  try {
    const completed = await workspaceStore.sendMessage(content.trim(), action)
    if (completed && content === draft.value) draft.value = ''
  } catch (error) { ElMessage.error(error instanceof Error ? error.message : '学习步骤未保存，请重试或重新打开会话') }
}

async function completeLearningSession() {
  try {
    await workspaceStore.completeActiveLearningSession()
    ElMessage.success('本次学习会话已完成')
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '完成学习会话失败')
  }
}

</script>

<style scoped>
.composer-actions { display: flex; flex-direction: column; gap: 8px; }
.composer-actions .el-button { margin-left: 0; }
.learning-flow { flex: 0 0 auto; max-height: 240px; overflow: auto; padding: 12px 20px; border-top: 1px solid var(--el-border-color); }
.learning-flow p { margin: 8px 0; }
.learning-flow small { display: block; color: var(--el-text-color-secondary); margin-top: 8px; }
.flow-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
.flow-actions .el-button { margin-left: 0; white-space: normal; height: auto; min-height: 32px; text-align: left; }
</style>
