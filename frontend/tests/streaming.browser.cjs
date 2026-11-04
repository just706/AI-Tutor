const assert = require('node:assert/strict')
const http = require('node:http')
const fs = require('node:fs/promises')
const path = require('node:path')
const { chromium } = require(require.resolve('playwright', {
  paths: [path.resolve(__dirname, '../../backend/target/browser-tools'), path.resolve(__dirname, '..')]
}))

// 使用可控的真实 HTTP 分片，页面必须在服务端结束响应前显示首段。
async function main() {
  const output = path.resolve(__dirname, '../../backend/target/streaming-browser')
  await fs.mkdir(output, { recursive: true })
  const conversation = { id: 1, mode: 'chat', title: '流式回答验证', documentIds: [], updateTime: new Date().toISOString() }
  let finish, requests = 0
  const history = []
  const api = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost')
    const reply = data => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ code: 200, data })) }
    if (url.pathname.endsWith('/chat/stream')) {
      requests++
      assert.equal(req.headers.authorization, 'Bearer local-browser-fixture')
      const chunks = []
      for await (const chunk of req) chunks.push(chunk)
      const payload = JSON.parse(Buffer.concat(chunks))
      history.push({ role: 'user', messageContent: payload.message, createTime: new Date().toISOString() })
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' })
      const event = (name, data) => res.write('event: ' + name + '\ndata: ' + JSON.stringify(data) + '\n\n')
      event('status', { message: '正在组织讲解…' })
      event('delta', { text: '导数描述函数在某一点的**变化率**。\n\n' })
      finish = () => {
        const answer = '导数描述函数在某一点的**变化率**。\n\n例如，位置对时间的导数就是速度。'
        event('delta', { text: '例如，位置对时间的导数就是速度。' })
        history.push({ role: 'assistant', messageContent: answer, createTime: new Date().toISOString() })
        event('done', { answer, sources: [], actions: [], memoryUpdates: [], learningSession: null })
        res.end()
      }
      return
    }
    if (url.pathname === '/api/users/me') return reply({ id: 1, username: 'stream-test', role: 'student' })
    if (url.pathname === '/api/profile') return reply({})
    if (url.pathname === '/api/conversations') return reply([conversation])
    if (url.pathname === '/api/conversations/1') return reply(conversation)
    if (url.pathname === '/api/conversations/1/messages') return reply(history)
    if (url.pathname === '/api/documents') return reply([])
    reply(null)
  })
  await new Promise(resolve => api.listen(0, '127.0.0.1', resolve))
  const { createServer } = await import('vite')
  const { default: vue } = await import('@vitejs/plugin-vue')
  const vite = await createServer({ root: path.resolve(__dirname, '..'), configFile: false, plugins: [vue()],
    server: { host: '127.0.0.1', port: 0, proxy: { '/api': { target: 'http://127.0.0.1:' + api.address().port } } } })
  let browser
  const errors = [], checks = []
  try {
    await vite.listen()
    browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true })
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    await context.addInitScript(() => localStorage.setItem('ai_tutor_token', 'local-browser-fixture'))
    const page = await context.newPage()
    page.setDefaultTimeout(20000)
    page.on('pageerror', error => errors.push(error.message))
    const origin = 'http://127.0.0.1:' + vite.httpServer.address().port
    await page.goto(origin + '/chat?conversationId=1')
    await page.locator('.composer textarea').fill('导数是什么？')
    await page.getByRole('button', { name: '发送', exact: true }).click()
    await page.locator('.message.assistant strong').filter({ hasText: '变化率' }).waitFor()
    assert.equal(await page.locator('.stream-status.streaming').count(), 1)
    assert.equal(await page.locator('.message.assistant').count(), 1)
    assert.equal(await page.locator('.message-quick-actions').count(), 0)
    assert.equal(history.length, 1, '服务端此时仍未完成回答')
    await page.screenshot({ path: path.join(output, 'streaming-desktop.png'), fullPage: true })
    checks.push('在响应保持打开时显示首段及生成状态，Markdown 正常')
    finish()
    await page.waitForFunction(() => !document.querySelector('.stream-status.streaming'))
    assert((await page.locator('.message.assistant').innerText()).includes('速度'))
    await page.reload()
    await page.locator('.message.assistant').filter({ hasText: '速度' }).waitFor()
    assert.equal(requests, 1)
    checks.push('完成后更新同一条消息，刷新不重复发送')
    await page.setViewportSize({ width: 390, height: 844 })
    await page.locator('.composer textarea').fill('再解释一下')
    await page.getByRole('button', { name: '发送', exact: true }).click()
    await page.locator('.stream-status.streaming').waitFor()
    await page.getByRole('button', { name: '停止接收', exact: true }).click()
    await page.locator('.stream-status.interrupted').waitFor()
    assert.equal(requests, 2)
    await page.screenshot({ path: path.join(output, 'stopped-mobile.png'), fullPage: true })
    checks.push('移动端停止接收保留部分内容并标记未完成')
    assert.deepEqual(errors, [])
    await fs.writeFile(path.join(output, 'result.json'), JSON.stringify({ passed: true, checks, errors }, null, 2))
    console.log(JSON.stringify({ passed: true, checks, output }, null, 2))
  } finally {
    await browser?.close()
    await vite.close()
    api.closeAllConnections()
    await new Promise(resolve => api.close(resolve))
  }
}
main().catch(error => { console.error(error); process.exitCode = 1 })
