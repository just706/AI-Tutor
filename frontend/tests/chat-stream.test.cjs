const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const ts = require('typescript')

function parser() {
  const source = fs.readFileSync(require.resolve('../src/api/stream.ts'), 'utf8')
    .replaceAll('import.meta.env.VITE_API_BASE_URL', 'undefined')
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  class ApiError extends Error { constructor(code, message) { super(message); this.code = code } }
  const removed = []
  const context = { exports: {}, require: () => ({ ApiError, TOKEN_KEY: 'token' }), TextDecoder,
    localStorage: { removeItem: key => removed.push(key) } }
  vm.runInNewContext(code, context)
  return { read: context.exports.readChatStream, removed }
}

function stream(chunks) {
  return new Response(new ReadableStream({
    start(controller) { for (const chunk of chunks) controller.enqueue(chunk); controller.close() }
  }), { headers: { 'content-type': 'text/event-stream; charset=utf-8' } })
}

test('decodes split UTF-8, CRLF, comments and multiple events without losing newlines', async () => {
  const { read } = parser()
  const wire = ': heartbeat\r\n\r\nevent: status\r\ndata: {"message":"准备中"}\r\n\r\n' +
    'event: delta\r\ndata: {"text":"你好\\n"}\r\n\r\nevent: delta\ndata: {"text":"世界"}\n\n' +
    'event: done\ndata: {"answer":"你好\\n世界","sources":[{"documentId":1}]}\n\n'
  const bytes = new TextEncoder().encode(wire)
  const deltas = [], statuses = []
  const result = await read(stream(Array.from(bytes, byte => Uint8Array.of(byte))),
    { onDelta: text => deltas.push(text), onStatus: text => statuses.push(text) })
  assert.equal(deltas.join(''), '你好\n世界')
  assert.deepEqual(statuses, ['准备中'])
  assert.equal(result.sources[0].documentId, 1)
})

test('a partial answer followed by EOF is a failure', async () => {
  const { read } = parser()
  const chunks = []
  await assert.rejects(read(stream([new TextEncoder().encode('event: delta\ndata: {"text":"部分"}\n\n')]),
    { onDelta: text => chunks.push(text), onStatus() {} }), /中断/)
  assert.deepEqual(chunks, ['部分'])
})

test('business errors after a partial answer remain errors', async () => {
  const { read } = parser()
  await assert.rejects(read(stream([new TextEncoder().encode('event: error\ndata: {"code":409,"message":"状态变化"}\n\n')]),
    { onDelta() {}, onStatus() {} }), error => error.code === 409)
})

test('JSON authentication failures clear the token', async () => {
  const { read, removed } = parser()
  await assert.rejects(read(new Response('{"code":401,"message":"请登录"}', { headers: { 'content-type': 'application/json' } }),
    { onDelta() {}, onStatus() {} }), error => error.code === 401)
  assert.deepEqual(removed, ['token'])
})

test('a first fragment arrives while the response is still open', async () => {
  const { read } = parser()
  let producer, arrived
  const first = new Promise(resolve => { arrived = resolve })
  const response = new Response(new ReadableStream({ start(controller) { producer = controller } }),
    { headers: { 'content-type': 'text/event-stream' } })
  let complete = false
  const result = read(response, { onDelta: arrived, onStatus() {} }).then(value => { complete = true; return value })
  producer.enqueue(new TextEncoder().encode('event: delta\ndata: {"text":"第一段"}\n\n'))
  assert.equal(await first, '第一段')
  assert.equal(complete, false)
  producer.enqueue(new TextEncoder().encode('event: done\ndata: {"answer":"第一段"}\n\n'))
  assert.equal((await result).answer, '第一段')
})
