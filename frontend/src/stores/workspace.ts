import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import {
  closeLearningSession,
  createConversation,
  getActiveLearningSession,
  getConversation,
  getProfile,
  listConversations,
  listMessages,
  saveProfile as saveProfileApi,
  sendTutorAgentChat,
  sendRagChat,
  updateConversationDocuments
} from '../api'
import type { StreamOptions } from '../api/stream'
import type { ChatMessage, Conversation, LearningSession, StudentProfile, TutorAction } from '../types/domain'

export const useWorkspaceStore = defineStore('workspace', () => {
  const profile = ref<StudentProfile>({
    learningDirection: '',
    learningGoal: '',
    currentLevel: '',
    learningPreference: ''
  })
  const conversations = ref<Conversation[]>([])
  const currentConversationId = ref<number | null>(null)
  const messages = ref<ChatMessage[]>([])
  const activeLearningSession = ref<LearningSession | null>(null)
  const draftConversation = ref(false)
  const loadingProfile = ref(false)
  const loadingConversations = ref(false)
  const loadingMessages = ref(false)
  const sending = ref(false)
  const savingDocuments = ref(false)
  let selectionVersion = 0
  let lifecycleVersion = 0
  let streamController: AbortController | null = null

  const currentConversation = computed(() =>
    conversations.value.find((item) => item.id === currentConversationId.value) || null
  )

  async function loadProfile() {
    loadingProfile.value = true
    try {
      const result = await getProfile()
      profile.value = {
        learningDirection: result?.learningDirection || '',
        learningGoal: result?.learningGoal || '',
        currentLevel: result?.currentLevel || '',
        learningPreference: result?.learningPreference || ''
      }
    } finally {
      loadingProfile.value = false
    }
  }

  async function saveProfile() {
    await saveProfileApi(profile.value)
  }

  async function loadConversations(preferredId?: number) {
    const lifecycle = lifecycleVersion
    loadingConversations.value = true
    try {
      const result = await listConversations()
      if (lifecycle !== lifecycleVersion) return
      conversations.value = result
      if (preferredId && preferredId !== currentConversationId.value) {
        await selectConversation(preferredId)
      } else if (!currentConversationId.value && !draftConversation.value && conversations.value.length > 0) {
        await selectConversation(conversations.value[0].id)
      }
    } finally {
      loadingConversations.value = false
    }
  }

  async function addConversation(title = '新的学习会话', mode = 'chat', documentIds?: number[]) {
    const result = await createConversation(title, mode, documentIds)
    await loadConversations()
    await selectConversation(result.conversationId)
    return result.conversationId
  }

  async function selectConversation(conversationId: number) {
    streamController?.abort()
    const version = ++selectionVersion
    currentConversationId.value = conversationId
    draftConversation.value = false
    messages.value = []
    activeLearningSession.value = null
    loadingMessages.value = true
    try {
      const conversation = await getConversation(conversationId)
      const [messageResult, sessionResult] = await Promise.all([
        listMessages(conversationId),
        getActiveLearningSession(conversationId)
      ])
      if (version !== selectionVersion) return
      replaceConversation(conversation)
      messages.value = messageResult
      activeLearningSession.value = sessionResult
    } catch (error) {
      if (version === selectionVersion) currentConversationId.value = null
      throw error
    } finally {
      if (version === selectionVersion) loadingMessages.value = false
    }
  }

  async function sendMessage(content: string, flowAction?: import('../types/domain').LearningFlowAction) {
    if (sending.value || loadingMessages.value || savingDocuments.value) throw new Error('请等待当前操作完成')
    const lifecycle = lifecycleVersion
    sending.value = true
    try {
      if (!currentConversationId.value) await addConversation(createConversationTitle(content))
      const conversationId = currentConversationId.value
      if (!conversationId || lifecycle !== lifecycleVersion) return false
      const isRag = currentConversation.value?.mode === 'rag'
      if (isRag && !currentConversation.value?.documentIds?.length) throw new Error('请先为当前会话选择教材')
      if (isRag && !flowAction && !activeLearningSession.value?.flow) {
        const message: ChatMessage = { role: 'user', messageContent: content, createTime: new Date().toISOString(),
          ragRequestId: crypto.randomUUID(), ragStatus: 'processing', ragAttempt: 1,
          ragDocumentIds: [...(currentConversation.value?.documentIds || [])] }
        messages.value.push(message)
        if (!await performRagRequest(conversationId, message, lifecycle)) return false
      } else {
        const flow = activeLearningSession.value?.flow
        const selection = selectionVersion
        appendMessage('user', content)
        const stream = beginStream(conversationId, lifecycle)
        let result
        try {
          result = await sendTutorAgentChat(conversationId, content, activeLearningSession.value?.id,
            flowAction, flow?.version, stream.options)
        } catch (error) {
          stream.fail()
          if (stream.options.signal?.aborted) return false
          // 网络结果不明或版本冲突时读取已提交记录，不自动重发备课请求。
          if ((flow || flowAction) && isCurrent(conversationId, lifecycle)) {
            try {
              const [history, session] = await Promise.all([listMessages(conversationId), getActiveLearningSession(conversationId)])
              if (isCurrent(conversationId, lifecycle) && selection === selectionVersion) { messages.value = history; activeLearningSession.value = session }
            } catch { /* 保留原进度，提示用户重新打开会话 */ }
          }
          throw error
        }
        const target = stream.target()
        if (target) {
          activeLearningSession.value = result.learningSession || null
          Object.assign(target, { id: result.answerId, messageContent: result.answer, sources: result.sources || [],
            actions: result.actions || [], intent: result.intent, memoryUpdates: result.memoryUpdates || [],
            streamState: undefined, streamStatus: undefined })
        } else return false
      }
      if (lifecycle !== lifecycleVersion) return false
      await loadConversations()
      return true
    } finally {
      streamController = null
      sending.value = false
    }
  }


  function beginStream(conversationId: number, lifecycle: number, ragRequestId?: string) {
    const selection = selectionVersion
    const clientId = crypto.randomUUID()
    const controller = new AbortController()
    streamController = controller
    messages.value.push({ role: 'assistant', messageContent: '', createTime: new Date().toISOString(),
      clientId, ragRequestId, streamState: 'streaming', streamStatus: '正在连接…' })
    // 切换会话、退出登录或刷新历史后，旧分片不能写入新的消息列表。
    const target = () => isCurrent(conversationId, lifecycle) && selection === selectionVersion
      ? messages.value.find(item => item.clientId === clientId) : undefined
    const options: StreamOptions = {
      signal: controller.signal,
      onDelta(text) {
        const message = target()
        if (message) { message.messageContent += text; message.streamStatus = '正在回答…' }
      },
      onStatus(status) {
        const message = target()
        if (message) message.streamStatus = status
      }
    }
    return { options, target, fail() {
      const message = target()
      if (message) {
        if (ragRequestId && !message.messageContent) {
          messages.value = messages.value.filter(item => item.clientId !== clientId)
          return
        }
        message.streamState = 'interrupted'
        message.streamStatus = controller.signal.aborted
          ? '已停止接收，重新打开会话可检查最终结果。'
          : '回答未完成，请重新打开会话检查结果。'
      }
    } }
  }

  function stopReceiving() { streamController?.abort() }

  function isCurrent(conversationId: number, lifecycle: number) {
    return currentConversationId.value === conversationId && lifecycle === lifecycleVersion
  }

  async function restoreRagRequest(conversationId: number, requestId: string, lifecycle: number) {
    const selection = selectionVersion
    const history = await listMessages(conversationId)
    if (!isCurrent(conversationId, lifecycle) || selection !== selectionVersion) return undefined
    const question = history.find(item => item.role === 'user' && item.ragRequestId === requestId)
    if (question) messages.value = history
    return question
  }

  async function performRagRequest(conversationId: number, message: ChatMessage, lifecycle: number) {
    const key = message.ragRequestId!
    messages.value = messages.value.filter(item => !(item.role === 'assistant' && item.ragRequestId === key))
    const stream = beginStream(conversationId, lifecycle, key)
    try {
      const result = await sendRagChat(conversationId, message.messageContent, message.ragDocumentIds, key, message.ragAttempt, stream.options)
      if (!stream.target()) return false
      const index = messages.value.findIndex(item => item.role === 'user' && item.ragRequestId === key)
      if (index < 0) return false
      messages.value[index] = { ...messages.value[index], ragStatus: 'completed', ragAttempt: result.attempt || message.ragAttempt }
      messages.value = messages.value.filter(item => !(item.role === 'assistant' && item.ragRequestId === key))
      messages.value.splice(index + 1, 0, { role: 'assistant', messageContent: result.answer,
        createTime: new Date().toISOString(), sources: result.sources || [], ragRequestId: key })
      activeLearningSession.value = null
      return true
    } catch (error) {
      stream.fail()
      if (isCurrent(conversationId, lifecycle)) {
        const question = messages.value.find(item => item.role === 'user' && item.ragRequestId === key)
        if (question) question.ragStatus = 'uncertain'
        if (stream.options.signal?.aborted) return false
        try {
          const saved = await restoreRagRequest(conversationId, key, lifecycle)
          if (saved?.ragStatus === 'completed') return true
        } catch { /* 网络中断时保留原请求标识，下次先检查服务端状态。 */ }
      }
      if (stream.options.signal?.aborted) return false
      throw error
    }
  }

  async function retryRagMessage(message: ChatMessage) {
    if (activeLearningSession.value?.flow) throw new Error('请先结束本轮循序学习，再重试教材问答')
    if (sending.value || loadingMessages.value || savingDocuments.value) throw new Error('请等待当前操作完成')
    const conversationId = currentConversationId.value
    if (!conversationId || currentConversation.value?.mode !== 'rag' || message.role !== 'user'
        || !message.ragRequestId || !messages.value.some(item => item === message)) return
    const lifecycle = lifecycleVersion
    const selection = selectionVersion
    sending.value = true
    try {
      // 先确认是否已成功，断网不等于模型失败，不能盲目增加尝试次数。
      const saved = await restoreRagRequest(conversationId, message.ragRequestId, lifecycle)
      if (!isCurrent(conversationId, lifecycle) || selection !== selectionVersion) return
      if (saved?.ragStatus === 'completed' || saved?.ragStatus === 'processing') return
      const retry = { ...(saved || message) }
      if (saved?.ragStatus === 'failed' || saved?.ragStatus === 'interrupted') retry.ragAttempt = (saved.ragAttempt || 1) + 1
      retry.ragStatus = 'processing'
      const index = messages.value.findIndex(item => item.role === 'user' && item.ragRequestId === retry.ragRequestId)
      if (index < 0) return
      messages.value[index] = retry
      await performRagRequest(conversationId, retry, lifecycle)
      if (lifecycle === lifecycleVersion) await loadConversations()
    } finally {
      streamController = null
      sending.value = false
    }
  }

  function replaceConversation(conversation: Conversation) {
    const index = conversations.value.findIndex(item => item.id === conversation.id)
    if (index === -1) conversations.value.unshift(conversation)
    else conversations.value[index] = conversation
  }

  async function setConversationDocuments(documentIds: number[]) {
    if (activeLearningSession.value?.flow) throw new Error('请先结束本轮循序学习，再更换教材')
    const conversationId = currentConversationId.value
    if (!conversationId || currentConversation.value?.mode !== 'rag') throw new Error('请先创建教材会话')
    if (sending.value || savingDocuments.value || loadingMessages.value) throw new Error('请等待当前操作完成')
    const lifecycle = lifecycleVersion
    savingDocuments.value = true
    try {
      const conversation = await updateConversationDocuments(conversationId, documentIds)
      if (lifecycle === lifecycleVersion) replaceConversation(conversation)
    } finally {
      savingDocuments.value = false
    }
  }

  async function completeActiveLearningSession() {
    const session = activeLearningSession.value
    const conversationId = currentConversationId.value
    const lifecycle = lifecycleVersion
    const selection = selectionVersion
    if (!session || !conversationId) return
    await closeLearningSession(session.id)
    if (isCurrent(conversationId, lifecycle) && selection === selectionVersion && activeLearningSession.value?.id === session.id) {
      activeLearningSession.value = null
    } else if (isCurrent(conversationId, lifecycle) && selection !== selectionVersion) {
      // 在结束请求期间重新打开了同一会话，以服务端的最新状态为准。
      const currentSelection = selectionVersion
      const latest = await getActiveLearningSession(conversationId)
      if (isCurrent(conversationId, lifecycle) && currentSelection === selectionVersion) activeLearningSession.value = latest
    }
  }

  function appendMessage(
    role: ChatMessage['role'],
    messageContent: string,
    actions: TutorAction[] = [],
    intent?: string,
    memoryUpdates: string[] = [],
    sources: ChatMessage['sources'] = []
  ) {
    messages.value.push({
      role,
      messageContent,
      createTime: new Date().toISOString(),
      actions,
      intent,
      memoryUpdates,
      sources
    })
  }

  function startDraftConversation() {
    streamController?.abort()
    selectionVersion++
    currentConversationId.value = null
    messages.value = []
    activeLearningSession.value = null
    draftConversation.value = true
    loadingMessages.value = false
  }

  function createConversationTitle(content: string) {
    const cleaned = content
      .replace(/[`*_>#()[\]{}]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()

    if (!cleaned) {
      return '学习问答'
    }

    const firstSentence = cleaned.split(/[。！？!?]/)[0]?.trim() || cleaned
    return firstSentence.length > 24 ? `${firstSentence.slice(0, 24)}...` : firstSentence
  }

  function reset() {
    streamController?.abort()
    lifecycleVersion++
    selectionVersion++
    profile.value = {
      learningDirection: '',
      learningGoal: '',
      currentLevel: '',
      learningPreference: ''
    }
    conversations.value = []
    currentConversationId.value = null
    messages.value = []
    activeLearningSession.value = null
    draftConversation.value = false
    loadingMessages.value = false
  }

  return {
    profile,
    conversations,
    currentConversationId,
    currentConversation,
    messages,
    activeLearningSession,
    draftConversation,
    loadingProfile,
    loadingConversations,
    loadingMessages,
    sending,
    savingDocuments,
    loadProfile,
    saveProfile,
    loadConversations,
    addConversation,
    selectConversation,
    sendMessage,
    retryRagMessage,
    stopReceiving,
    setConversationDocuments,
    completeActiveLearningSession,
    appendMessage,
    startDraftConversation,
    reset
  }
})
