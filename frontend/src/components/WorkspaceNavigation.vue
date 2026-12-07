<template>
  <div class="brand-block">
    <div class="brand-mark">AI</div>
    <div>
      <div class="brand-name">AI Tutor</div>
      <div class="brand-subtitle">Learning Workspace</div>
    </div>
  </div>

  <el-button class="sidebar-primary" type="primary" :icon="Plus" @click="newStudySession">
    新学习会话
  </el-button>

  <nav class="workspace-nav workspace-hub-nav" aria-label="主导航">
    <RouterLink
      class="workspace-nav-item"
      :to="{ name: 'discover' }"
      :class="{ active: route.name === 'discover' }"
      :aria-current="route.name === 'discover' ? 'page' : undefined"
      @click="emit('navigate')"
    >
      <el-icon><Reading /></el-icon>
      <span>学习中心</span>
    </RouterLink>
    <RouterLink
      class="workspace-nav-item"
      :to="{ name: 'chat', query: conversationQuery }"
      :class="{ active: route.name === 'chat' }"
      :aria-current="route.name === 'chat' ? 'page' : undefined"
      @click="emit('navigate')"
    >
      <el-icon><ChatDotRound /></el-icon>
      <span>AI Chat</span>
    </RouterLink>
    <RouterLink
      class="workspace-nav-item"
      :to="{ name: 'learn', query: learningQuery }"
      :class="{ active: route.name === 'learn' }"
      :aria-current="route.name === 'learn' ? 'page' : undefined"
      @click="emit('navigate')"
    >
      <el-icon><Reading /></el-icon>
      <span>学习路径</span>
    </RouterLink>
    <RouterLink
      class="workspace-nav-item"
      :to="{ name: 'knowledgeGraph', query: graphQuery }"
      :class="{ active: route.name === 'knowledgeGraph' }"
      :aria-current="route.name === 'knowledgeGraph' ? 'page' : undefined"
      @click="emit('navigate')"
    >
      <el-icon><Compass /></el-icon>
      <span>知识图谱</span>
    </RouterLink>
    <RouterLink class="workspace-nav-item" :to="{ name: 'practice', query: learningQuery }" :class="{ active: route.name === 'practice' }" :aria-current="route.name === 'practice' ? 'page' : undefined" @click="emit('navigate')">
      <el-icon><EditPen /></el-icon><span>练习</span>
    </RouterLink>
    <RouterLink class="workspace-nav-item" :to="{ name: 'library', query: conversationQuery }" :class="{ active: route.name === 'library' }" :aria-current="route.name === 'library' ? 'page' : undefined" @click="emit('navigate')">
      <el-icon><Collection /></el-icon><span>资料库</span>
    </RouterLink>
    <RouterLink class="workspace-nav-item" :to="{ name: 'analysis' }" :class="{ active: route.name === 'analysis' }" :aria-current="route.name === 'analysis' ? 'page' : undefined" @click="emit('navigate')">
      <el-icon><DataAnalysis /></el-icon><span>学习分析</span>
    </RouterLink>
    <RouterLink
      v-if="featureFlags.demoEnabled"
      class="workspace-nav-item"
      :to="{ name: 'demoCatalog' }"
      :class="{ active: route.name === 'gravityDemo' || route.name === 'linearDemo' || route.name === 'arrayDemo' || route.name === 'binarySearchDemo' || route.name === 'demoCatalog' }"
      :aria-current="['gravityDemo', 'linearDemo', 'arrayDemo', 'binarySearchDemo', 'demoCatalog'].includes(String(route.name)) ? 'page' : undefined"
      @click="emit('navigate')"
    >
      <el-icon><Opportunity /></el-icon>
      <span>互动演示</span>
    </RouterLink>
    <RouterLink
      v-if="featureFlags.agentEnabled"
      class="workspace-nav-item"
      :to="{ name: 'agent' }"
      :class="{ active: route.name === 'agent' }"
      :aria-current="route.name === 'agent' ? 'page' : undefined"
      @click="emit('navigate')"
    >
      <el-icon><MagicStick /></el-icon>
      <span>AI 建议</span>
    </RouterLink>
  </nav>

  <section class="sidebar-conversations">
    <div class="sidebar-section-head">
      <span>最近会话</span>
      <el-button text type="primary" size="small" @click="workspaceStore.loadConversations()">刷新</el-button>
    </div>
    <div v-loading="workspaceStore.loadingConversations" class="sidebar-conversation-list">
      <button
        v-for="conversation in workspaceStore.conversations.slice(0, 8)"
        :key="conversation.id"
        class="sidebar-conversation-item"
        :class="{ active: workspaceStore.currentConversationId === conversation.id && route.name === 'chat' }"
        type="button"
        @click="selectConversation(conversation.id)"
      >
        <strong>{{ conversation.title || '未命名会话' }}</strong>
        <small>{{ modeLabel(conversation.mode) }} · {{ formatTime(conversation.updateTime) }}</small>
      </button>
      <div v-if="!workspaceStore.loadingConversations && workspaceStore.conversations.length === 0" class="sidebar-empty">
        暂无会话
      </div>
    </div>
  </section>

  <div class="sidebar-footer">
    <RouterLink class="workspace-nav-item soft" :to="{ name: 'profile' }" @click="emit('navigate')">
      <el-icon><Setting /></el-icon>
      <span>学习档案</span>
    </RouterLink>
    <button class="workspace-nav-item soft as-button" type="button" @click="logout">
      <el-icon><SwitchButton /></el-icon>
      <span>退出登录</span>
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { ChatDotRound, Collection, Compass, DataAnalysis, EditPen, MagicStick, Opportunity, Plus, Reading, Setting, SwitchButton } from '@element-plus/icons-vue'
import { useFeatureFlags } from '../composables/useFeatureFlags'
import { useAuthStore } from '../stores/auth'
import { useWorkspaceStore } from '../stores/workspace'
import { formatTime, modeLabel } from '../utils/format'

const emit = defineEmits<{ navigate: [] }>()
const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const workspaceStore = useWorkspaceStore()
const { flags: featureFlags, ensureLoaded } = useFeatureFlags()
void ensureLoaded()
const conversationQuery = computed(() => ({ conversationId: workspaceStore.currentConversationId || undefined }))
const learningQuery = computed(() => {
  const map = workspaceStore.activeLearningSession?.knowledgeMap
  if (map?.knowledgePointId) return { knowledgePointId: String(map.knowledgePointId), subject: map.subject }
  const topic = workspaceStore.activeLearningSession?.topic
  return topic ? { topic, source: 'chat' } : {}
})
const graphQuery = computed(() => {
  const map = workspaceStore.activeLearningSession?.knowledgeMap
  return { subject: map?.subject || undefined, focusKnowledgePointId: map?.knowledgePointId ? String(map.knowledgePointId) : undefined }
})

async function newStudySession() {
  workspaceStore.startDraftConversation()
  await router.push({ name: 'chat' })
  emit('navigate')
}

async function selectConversation(conversationId: number) {
  await router.push({ name: 'chat', query: { conversationId } })
  emit('navigate')
}

async function logout() {
  // 先离开演示页，允许其保存进度或让用户取消离开。
  if (route.name === 'gravityDemo' || route.name === 'linearDemo' || route.name === 'arrayDemo' || route.name === 'binarySearchDemo') {
    await router.push({ name: 'chat' })
    if (route.name === 'gravityDemo' || route.name === 'linearDemo' || route.name === 'arrayDemo' || route.name === 'binarySearchDemo') return
  }
  workspaceStore.reset()
  authStore.logout()
  await router.push('/login')
  emit('navigate')
}
</script>
