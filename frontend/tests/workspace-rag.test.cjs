const assert = require('node:assert/strict')
const { test } = require('node:test')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const ts = require('typescript')
const { createPinia, setActivePinia } = require('pinia')

function workspace() {
  const conversations = [
    { id: 1, title: '教材会话', mode: 'rag', documentIds: [21], updateTime: '2026-09-23' },
    { id: 2, title: '普通会话', mode: 'chat', documentIds: [], updateTime: '2026-09-23' }
  ]
  const calls = []
  const api = {
    listConversations: async () => conversations.map(item => ({ ...item })),
    getConversation: async id => ({ ...conversations.find(item => item.id === id) }),
    listMessages: async () => [],
    getActiveLearningSession: async () => null,
    sendRagChat: async (id, question) => {
      calls.push(['rag', id, question])
      return { conversationId: id, answer: '选择 ArrayList。', sources: [{ documentId: 21, fileName: 'Java.txt', chunkIndex: 0, snippet: '索引访问快' }] }
    },
    sendTutorAgentChat: async (id, question) => {
      calls.push(['tutor', id, question])
      return { answer: '普通讲解', actions: [], memoryUpdates: [], learningSession: null }
    },
    updateConversationDocuments: async (id, ids) => {
      const conversation = conversations.find(item => item.id === id)
      conversation.documentIds = [...ids]
      return { ...conversation }
    }
  }
  const source = fs.readFileSync(path.join(__dirname, '../src/stores/workspace.ts'), 'utf8')
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  const context = { exports: {}, AbortController, require: name => name === '../api' ? api : require(name) }
  context.crypto = require('node:crypto').webcrypto
  vm.runInNewContext(code, context)
  setActivePinia(createPinia())
  return { store: context.exports.useWorkspaceStore(), api, calls, conversations }
}

test('ordinary chat displays each delta before completion and adds metadata only at done', async () => {
  const { store, api } = workspace()
  await store.loadConversations(2)
  let finish, options
  api.sendTutorAgentChat = (...args) => {
    options = args[5]
    return new Promise(resolve => { finish = resolve })
  }
  const pending = store.sendMessage('解释导数')
  assert.equal(store.messages[0].messageContent, '解释导数')
  options.onStatus('正在组织讲解…')
  options.onDelta('导数表示')
  assert.equal(store.messages[1].messageContent, '导数表示')
  assert.equal(store.messages[1].streamState, 'streaming')
  assert.equal(store.sending, true)
  options.onDelta('变化率。')
  finish({ answer: '导数表示变化率。', answerId: 47, actions: [{ title: '下一步' }], learningSession: { id: 9 } })
  await pending
  assert.equal(store.messages.length, 2)
  assert.equal(store.messages[1].streamState, undefined)
  assert.equal(store.messages[1].id, 47)
  assert.equal(store.messages[1].actions[0].title, '下一步')
  assert.equal(store.activeLearningSession.id, 9)
})

test('RAG streaming retains its request key and final citations without duplicate answers', async () => {
  const { store, api } = workspace()
  await store.loadConversations(1)
  let finish, options, key
  api.sendRagChat = (...args) => {
    key = args[3]; options = args[5]
    return new Promise(resolve => { finish = resolve })
  }
  const pending = store.sendMessage('ArrayList')
  options.onDelta('索引访问')
  assert.equal(store.messages[1].messageContent, '索引访问')
  assert.equal(store.messages[0].ragRequestId, key)
  assert.equal(store.messages[0].ragStatus, 'processing')
  finish({ answer: '索引访问快。[1]', sources: [{ documentId: 21 }], attempt: 1 })
  await pending
  assert.equal(store.messages.length, 2)
  assert.equal(store.messages[0].ragStatus, 'completed')
  assert.equal(store.messages[1].sources[0].documentId, 21)
  assert.equal(store.messages[1].ragRequestId, key)
})

test('switching away and back cannot attach late fragments to reloaded history', async () => {
  const { store, api } = workspace()
  await store.loadConversations(2)
  let finish, options
  api.sendTutorAgentChat = (...args) => {
    options = args[5]
    return new Promise(resolve => { finish = resolve })
  }
  const pending = store.sendMessage('解释导数')
  options.onDelta('旧片段')
  await store.selectConversation(1)
  await store.selectConversation(2)
  options.onDelta('更晚的片段')
  assert.equal(options.signal.aborted, true)
  finish({ answer: '迟到的完整回答', actions: [] })
  await pending
  assert.equal(store.messages.length, 0)
})

test('stop receiving marks partial text incomplete without resending the question', async () => {
  const { store, api } = workspace()
  await store.loadConversations(2)
  let requests = 0
  api.sendTutorAgentChat = (...args) => {
    requests++
    const options = args[5]
    options.onDelta('部分内容')
    return new Promise((resolve, reject) => options.signal.addEventListener('abort', () => reject(new Error('aborted'))))
  }
  const pending = store.sendMessage('解释导数')
  store.stopReceiving()
  const completed = await pending
  assert.equal(requests, 1)
  assert.equal(completed, false)
  assert.equal(store.messages[1].messageContent, '部分内容')
  assert.equal(store.messages[1].streamState, 'interrupted')
  assert.equal(store.sending, false)
})

test('switching conversation cancels a RAG stream without reporting an error in the new conversation', async () => {
  const { store, api } = workspace()
  await store.loadConversations(1)
  api.sendRagChat = (...args) => new Promise((resolve, reject) => {
    args[5].signal.addEventListener('abort', () => reject(new Error('aborted')))
  })
  const pending = store.sendMessage('ArrayList')
  await store.selectConversation(2)
  await pending
  assert.equal(store.currentConversationId, 2)
  assert.equal(store.messages.length, 0)
})

test('textbook guided start uses the tutor endpoint and retains lesson citations', async () => {
  const {store, api, calls}=workspace()
  await store.loadConversations(1)
  const sources=[{documentId:21,fileName:'数学.txt',chunkIndex:0,snippet:'导数定义'}]
  let sent
  api.sendTutorAgentChat=async(...args)=>{sent=args;return {answer:'诊断题',sources,learningSession:{id:9,flow:{version:1,stage:'DIAGNOSING',textbookBased:true}}}}
  await store.sendMessage('导数','start')
  assert.deepEqual(sent.slice(0,5),[1,'导数',undefined,'start',undefined])
  assert.equal(calls.length,0)
  assert.equal(store.messages.at(-1).sources[0].snippet,'导数定义')
  assert.equal(store.activeLearningSession.flow.stage,'DIAGNOSING')
})

test('textbook guided progress restores and sends answers with its version', async () => {
  const {store,api}=workspace()
  api.getActiveLearningSession=async()=>({id:9,flow:{version:4,stage:'CHECKING',textbookBased:true}})
  await store.loadConversations(1)
  assert.equal(store.activeLearningSession.flow.version,4)
  let sent
  api.sendTutorAgentChat=async(...args)=>{sent=args;return {answer:'练习',learningSession:{id:9,flow:{version:5,stage:'PRACTICE',textbookBased:true}}}}
  await store.sendMessage('B')
  assert.deepEqual(sent.slice(0,5),[1,'B',9,undefined,4])
  assert.equal(store.activeLearningSession.flow.stage,'PRACTICE')
})

test('active textbook learning prevents changing materials or retrying unrelated RAG questions', async () => {
  const {store,api}=workspace()
  await store.loadConversations(1)
  store.activeLearningSession={id:9,flow:{version:1,stage:'DIAGNOSING',textbookBased:true}}
  let changed=false
  api.updateConversationDocuments=async()=>{changed=true;throw new Error('unexpected update')}
  await assert.rejects(store.setConversationDocuments([22]),/结束.*循序学习/)
  assert.equal(changed,false)
  await assert.rejects(store.retryRagMessage({role:'user',ragRequestId:'old'}),/结束.*循序学习/)
})

test('a lost textbook start response reloads the saved lesson and its citations without retrying', async () => {
  const {store,api}=workspace()
  await store.loadConversations(1)
  let requests=0
  api.sendTutorAgentChat=async()=>{
    requests++
    api.getActiveLearningSession=async()=>({id:9,flow:{version:1,stage:'DIAGNOSING',textbookBased:true}})
    api.listMessages=async()=>[{role:'user',messageContent:'导数'},{role:'assistant',messageContent:'诊断题',sources:[{documentId:21,snippet:'原备课资料'}]}]
    throw new Error('response lost')
  }
  await assert.rejects(store.sendMessage('导数','start'),/response lost/)
  assert.equal(requests,1)
  assert.equal(store.activeLearningSession.flow.version,1)
  assert.equal(store.messages.length,2)
  assert.equal(store.messages.at(-1).sources[0].snippet,'原备课资料')
})

test('closing a lesson cannot clear a different conversation opened while the request is pending', async () => {
  const {store,api}=workspace()
  api.getActiveLearningSession=async id=>({id:id+8,flow:{version:1,stage:'DIAGNOSING'}})
  await store.loadConversations(1)
  let finish
  api.closeLearningSession=()=>new Promise(resolve=>{finish=resolve})
  const closing=store.completeActiveLearningSession()
  await store.selectConversation(2)
  finish()
  await closing
  assert.equal(store.activeLearningSession.id,10)
})

test('a delayed lesson close refreshes the reopened conversation from the server', async () => {
  const { store, api } = workspace()
  api.getActiveLearningSession = async () => ({ id: 9, flow: { version: 1, stage: 'DIAGNOSING' } })
  await store.loadConversations(1)
  let finish
  api.closeLearningSession = () => new Promise(resolve => { finish = resolve })
  const closing = store.completeActiveLearningSession()
  await store.selectConversation(2)
  await store.selectConversation(1)
  api.getActiveLearningSession = async () => null
  finish()
  await closing
  assert.equal(store.activeLearningSession, null)
})

test('guided answers use restored server version and save the returned step', async () => {
  const {store,api}=workspace()
  api.getActiveLearningSession=async()=>({id:8,flow:{version:4,stage:'CHECKING'}})
  await store.loadConversations(2)
  let sent
  api.sendTutorAgentChat=async(...args)=>{sent=args;return {answer:'进入练习',learningSession:{id:8,flow:{version:5,stage:'PRACTICE'}}}}
  await store.sendMessage('B','answer')
  assert.deepEqual(sent.slice(0,5),[2,'B',8,'answer',4])
  assert.equal(store.activeLearningSession.flow.stage,'PRACTICE')
  assert.equal(store.messages.length,2)
})

test('failed guided submission reloads committed progress without a phantom message or retry', async () => {
  const {store,api}=workspace()
  api.getActiveLearningSession=async()=>({id:8,flow:{version:4,stage:'CHECKING'}})
  await store.loadConversations(2)
  let requests=0
  api.sendTutorAgentChat=async()=>{
    requests++
    api.listMessages=async()=>[{role:'user',messageContent:'B'},{role:'assistant',messageContent:'进入练习'}]
    api.getActiveLearningSession=async()=>({id:8,flow:{version:5,stage:'PRACTICE'}})
    throw new Error('response lost')
  }
  await assert.rejects(store.sendMessage('B','answer'),/response lost/)
  assert.equal(requests,1)
  assert.equal(store.messages.length,2)
  assert.equal(store.activeLearningSession.flow.version,5)
})

test('late guided recovery cannot replace progress after reopening the same conversation', async () => {
  const { store, api } = workspace()
  api.getActiveLearningSession = async () => ({ id: 8, flow: { version: 4, stage: 'CHECKING' } })
  await store.loadConversations(2)
  let finishRecovery, startedRecovery
  const started = new Promise(resolve => { startedRecovery = resolve })
  api.sendTutorAgentChat = async () => { throw new Error('response lost') }
  let calls = 0
  api.listMessages = async () => {
    if (++calls === 1) {
      startedRecovery()
      return new Promise(resolve => { finishRecovery = resolve })
    }
    return [{ role: 'assistant', messageContent: '最新进度' }]
  }
  const pending = store.sendMessage('B', 'answer').catch(() => {})
  await started
  await store.selectConversation(1)
  await store.selectConversation(2)
  finishRecovery([{ role: 'assistant', messageContent: '过期进度' }])
  await pending
  assert.equal(store.messages[0].messageContent, '最新进度')
})

test('guided state and late answers cannot leak into another selected conversation', async () => {
  const {store,api}=workspace()
  api.getActiveLearningSession=async id=>id===2?{id:8,flow:{version:4,stage:'CHECKING'}}:null
  await store.loadConversations(2)
  let finish
  api.sendTutorAgentChat=()=>new Promise(resolve=>{finish=resolve})
  const pending=store.sendMessage('A','answer')
  await new Promise(resolve=>setImmediate(resolve))
  await store.selectConversation(1)
  finish({answer:'旧流程回答',learningSession:{id:8,flow:{version:5,stage:'PRACTICE'}}})
  await pending
  assert.equal(store.activeLearningSession,null)
  assert.equal(store.messages.length,0)
})

test('a textbook conversation uses RAG and keeps source evidence on its answer', async () => {
  const { store, calls } = workspace()
  await store.loadConversations()
  await store.selectConversation(1)
  await store.sendMessage('经常按下标读取元素，应该选哪一种？')
  assert.deepEqual(calls, [['rag', 1, '经常按下标读取元素，应该选哪一种？']])
  assert.equal(store.messages.at(-1).sources[0].documentId, 21)
  assert.equal(store.activeLearningSession, null)
})

test('a failed textbook answer retains one recoverable question', async () => {
  const { store, api } = workspace()
  api.sendRagChat = async () => { throw new Error('connection lost') }
  await store.loadConversations(1)
  await assert.rejects(store.sendMessage('什么是导数？'), /connection lost/)
  assert.equal(store.messages.length, 1)
  assert.equal(store.messages[0].ragStatus, 'uncertain')
  assert.match(store.messages[0].ragRequestId, /^[0-9a-f-]{36}$/)
  assert.equal(store.messages[0].ragAttempt, 1)
})

test('ordinary conversations still use the tutor endpoint', async () => {
  const { store, calls } = workspace()
  await store.loadConversations()
  await store.selectConversation(2)
  await store.sendMessage('解释一下 Java')
  assert.deepEqual(calls, [['tutor', 2, '解释一下 Java']])
  assert.equal(store.messages.at(-1).messageContent, '普通讲解')
})

test('a refreshed page restores the requested conversation rather than the first one', async () => {
  const { store } = workspace()
  await store.loadConversations(2)
  assert.equal(store.currentConversationId, 2)
  assert.equal(store.currentConversation.mode, 'chat')
})

test('a late RAG reply cannot appear in another selected conversation', async () => {
  const { store, api } = workspace()
  let resolveReply
  api.sendRagChat = () => new Promise(resolve => { resolveReply = resolve })
  api.sendTutorAgentChat = api.sendRagChat
  await store.loadConversations()
  const pending = store.sendMessage('ArrayList')
  await new Promise(resolve => setImmediate(resolve))
  await store.selectConversation(2)
  resolveReply({ conversationId: 1, answer: '这是教材会话的回答', sources: [] })
  await pending
  assert.equal(store.currentConversationId, 2)
  assert.equal(store.messages.length, 0)
})

test('changing textbooks saves the selection and reload restores it', async () => {
  const { store } = workspace()
  await store.loadConversations()
  await store.setConversationDocuments([22, 23])
  await store.selectConversation(2)
  await store.selectConversation(1)
  assert.deepEqual(Array.from(store.currentConversation.documentIds), [22, 23])
})

test('an empty saved selection never sends an ungrounded answer request', async () => {
  const { store, conversations, calls } = workspace()
  conversations[0].documentIds = []
  await store.loadConversations()
  await assert.rejects(store.sendMessage('ArrayList'), /选择教材/)
  assert.equal(calls.length, 0)
  assert.equal(store.messages.length, 0)
})

test('reopening a conversation restores server citations without leaking the previous conversation', async () => {
  const { store, api } = workspace()
  api.listMessages = async id => id === 1 ? [{ role: 'assistant', messageContent: '旧回答', createTime: '2026-09-24', sources: [
    { documentId: 21, fileName: '原教材.txt', chunkIndex: 7, snippet: '回答时的证据', available: true }
  ] }] : []
  await store.loadConversations(1)
  await store.selectConversation(2)
  assert.equal(store.messages.length, 0)
  store.reset()
  await store.loadConversations(1)
  assert.equal(store.messages[0].sources[0].snippet, '回答时的证据')
  assert.equal(store.messages[0].sources[0].chunkIndex, 7)
  assert.equal(store.messages[0].sources[0].available, true)
})

test('refresh restores a failed question and retry reuses its key without adding another question', async () => {
  const { store, api } = workspace()
  const saved = { role: 'user', messageContent: '什么是导数？', createTime: '2026-09-26',
    ragRequestId: '11111111-1111-4111-8111-111111111111', ragStatus: 'failed', ragAttempt: 1 }
  api.listMessages = async () => [{ ...saved }]
  let request
  api.sendRagChat = async (...args) => { request = args; return { answer: '导数表示变化率。', sources: [], attempt: 2 } }
  await store.loadConversations(1)
  await store.retryRagMessage(store.messages[0])
  assert.equal(request[3], saved.ragRequestId)
  assert.equal(request[4], 2)
  assert.equal(store.messages.length, 2)
  assert.equal(store.messages[0].ragStatus, 'completed')
  assert.equal(store.messages[1].messageContent, '导数表示变化率。')
})

test('an answer saved during a lost response is recovered without another model request', async () => {
  const { store, api } = workspace()
  await store.loadConversations(1)
  api.sendRagChat = async (...args) => {
    api.listMessages = async () => [
      { role: 'user', messageContent: args[1], ragRequestId: args[3], ragStatus: 'completed', ragAttempt: 1 },
      { role: 'assistant', messageContent: '已保存的回答', ragRequestId: args[3], sources: [] }
    ]
    throw new Error('connection lost after commit')
  }
  await store.sendMessage('什么是导数？')
  assert.equal(store.messages.length, 2)
  assert.equal(store.messages[1].messageContent, '已保存的回答')
})

test('late recovery cannot replace history after leaving and reopening the same conversation', async () => {
  const { store, api } = workspace()
  await store.loadConversations(1)
  let finishRecovery, recoveryStarted
  const started = new Promise(resolve => { recoveryStarted = resolve })
  let requestId
  api.sendRagChat = async (...args) => { requestId = args[3]; throw new Error('connection lost') }
  let calls = 0
  api.listMessages = async () => {
    if (++calls === 1) {
      recoveryStarted()
      return new Promise(resolve => { finishRecovery = resolve })
    }
    return [{ role: 'assistant', messageContent: '最新历史' }]
  }
  const pending = store.sendMessage('导数').catch(() => {})
  await started
  await store.selectConversation(2)
  await store.selectConversation(1)
  finishRecovery([{ role: 'user', messageContent: '旧恢复结果', ragRequestId: requestId }])
  await pending
  assert.equal(store.messages[0].messageContent, '最新历史')
})

test('checking an active request never submits another attempt', async () => {
  const { store, api, calls } = workspace()
  api.listMessages = async () => [{ role: 'user', messageContent: '导数', ragRequestId: 'active', ragStatus: 'processing', ragAttempt: 1 }]
  await store.loadConversations(1)
  await store.retryRagMessage(store.messages[0])
  assert.equal(calls.length, 0)
  assert.equal(store.messages[0].ragStatus, 'processing')
})

test('repeated retry clicks cannot submit concurrently', async () => {
  const { store, api } = workspace()
  api.listMessages = async () => [{ role: 'user', messageContent: '导数', ragRequestId: 'failed', ragStatus: 'failed', ragAttempt: 1 }]
  await store.loadConversations(1)
  let finish
  api.sendRagChat = () => new Promise(resolve => { finish = resolve })
  const message = store.messages[0]
  const retry = store.retryRagMessage(message)
  await new Promise(resolve => setImmediate(resolve))
  await assert.rejects(store.retryRagMessage(message), /等待/)
  finish({ answer: '回答', sources: [] })
  await retry
  assert.equal(store.messages.length, 2)
})

test('a retry result cannot leak into a different account after reset', async () => {
  const { store, api } = workspace()
  api.listMessages = async () => [{ role: 'user', messageContent: '导数', ragRequestId: 'failed', ragStatus: 'failed', ragAttempt: 1 }]
  await store.loadConversations(1)
  let finish
  api.sendRagChat = () => new Promise(resolve => { finish = resolve })
  const pending = store.retryRagMessage(store.messages[0])
  await new Promise(resolve => setImmediate(resolve))
  store.reset()
  finish({ answer: '旧账号的回答', sources: [] })
  await pending
  assert.equal(store.messages.length, 0)
  assert.equal(store.currentConversationId, null)
})
