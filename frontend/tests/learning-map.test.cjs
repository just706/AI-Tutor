const assert = require('node:assert/strict')
const { test } = require('node:test')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const ts = require('typescript')

const source = fs.readFileSync(path.join(__dirname, '../src/features/learning-map/turns.ts'), 'utf8')
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
const context = { exports: {} }
vm.runInNewContext(code, context)
const { learningTurns } = context.exports
const branchesSource = fs.readFileSync(path.join(__dirname, '../src/features/learning-map/branches.ts'), 'utf8')
const branchesCode = ts.transpileModule(branchesSource, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
const branchesContext = { exports: {} }
vm.runInNewContext(branchesCode, branchesContext)
const { branchRows } = branchesContext.exports
const preferencesSource = fs.readFileSync(path.join(__dirname, '../src/features/learning-map/preferences.ts'), 'utf8')
const preferencesCode = ts.transpileModule(preferencesSource, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
const preferencesContext = { exports: {} }
vm.runInNewContext(preferencesCode, preferencesContext)
const { readMapPreferences, saveMapPreferences } = preferencesContext.exports

test('map preferences are isolated by account and conversation and survive storage failures', () => {
  const data = new Map()
  const storage = { getItem: key => data.get(key), setItem: (key, value) => data.set(key, value) }
  saveMapPreferences(storage, 7, 11, { scale: 1.25, collapsed: [2] })
  assert.equal(readMapPreferences(storage, 7, 11).scale, 1.25)
  assert.equal(readMapPreferences(storage, 8, 11).scale, 1)
  assert.equal(readMapPreferences(storage, 7, 12).scale, 1)
  const unavailable = { getItem() { throw new Error('denied') }, setItem() { throw new Error('denied') } }
  assert.equal(readMapPreferences(unavailable, 7, 11).scale, 1)
  assert.doesNotThrow(() => saveMapPreferences(unavailable, 7, 11, { scale: 1, collapsed: [] }))
})

test('branch family includes siblings and descendants and preserves collapsed descendants', () => {
  const conversations = [{ id: 1 }, { id: 2, parentConversationId: 1 }, { id: 3, parentConversationId: 1 }, { id: 4, parentConversationId: 2 }, { id: 9 }]
  const rows = branchRows(conversations, 4, new Set())
  assert.equal(JSON.stringify(rows.map(row => [row.conversation.id, row.depth])), '[[1,0],[2,1],[4,2],[3,1]]')
  assert.equal(JSON.stringify(branchRows(conversations, 4, new Set([2])).map(row => row.conversation.id)), '[1,2,3]')
})

test('map groups responses under each question without inventing turns for system messages', () => {
  const messages = [
    { role: 'assistant', messageContent: '旧回答' },
    { role: 'user', messageContent: '问题一' },
    { role: 'assistant', messageContent: '回答一' },
    { role: 'system', messageContent: '系统信息' },
    { role: 'user', messageContent: '问题二' }
  ]
  const turns = learningTurns(messages)
  assert.equal(turns.length, 2)
  assert.equal(turns[0].questionIndex, 1)
  assert.equal(turns[0].answers[0].messageContent, '回答一')
  assert.equal(turns[1].questionIndex, 4)
  assert.equal(turns[1].answers.length, 0)
})
