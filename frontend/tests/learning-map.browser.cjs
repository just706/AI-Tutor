const assert = require('node:assert/strict')
const path = require('node:path')
const { chromium } = require(require.resolve('playwright', {
  paths: [path.resolve(__dirname, '../../backend/target/browser-tools'), path.resolve(__dirname, '..')]
}))

async function main() {
  const base = process.env.LAYOUT_BASE_URL || 'http://127.0.0.1:5173'
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true })
  const errors = []
  try {
    const context = await browser.newContext({ serviceWorkers: 'block' })
    await context.addInitScript(() => localStorage.setItem('ai_tutor_token', 'test-token'))
    const conversation = { id: 1, title: '测试会话', mode: 'chat', documentIds: [], updateTime: '2026-01-01' }
    const otherConversation = { id: 2, title: '另一会话', mode: 'chat', parentConversationId: 1, parentMessageId: 20, documentIds: [], updateTime: '2026-01-01' }
    const messages = [
      { id: 19, role: 'user', messageContent: '什么是导数？', createTime: '2026-01-01' },
      { id: 20, role: 'assistant', messageContent: '导数描述变化率。', createTime: '2026-01-01' },
      { role: 'user', messageContent: '请举例', createTime: '2026-01-01' },
      { role: 'assistant', messageContent: '速度是位移的变化率。', createTime: '2026-01-01' },
      { role: 'user', messageContent: '没有回答的问题', createTime: '2026-01-01', ragStatus: 'failed', ragRequestId: 'failed-1' }
    ]
    await context.route('**/api/**', async route => {
      const url = new URL(route.request().url())
      if (!url.pathname.startsWith('/api/')) return route.continue()
      const endpoint = url.pathname.replace(/^\/api/, '')
      let data
      if (endpoint === '/conversations/1/messages/20/branch' && route.request().method() === 'POST') {
        return route.fulfill({ json: { code: 200, message: 'success', data: { conversationId: 2 } } })
      }
      if (endpoint === '/tutor-agent/chat/stream' && route.request().method() === 'POST') {
        return route.fulfill({ status: 200, contentType: 'text/event-stream', body: 'event: delta\ndata: {"text":"正在讲解"}\n\nevent: done\ndata: {"answer":"完整讲解","answerId":30,"actions":[],"learningSession":null}\n\n' })
      }
      if (endpoint === '/public/config') data = {}
      else if (endpoint === '/users/me') data = { id: 1, username: 'test', role: 'student' }
      else if (endpoint === '/profile') data = null
      else if (endpoint === '/conversations') data = [conversation, otherConversation]
      else if (endpoint === '/conversations/1') data = conversation
      else if (endpoint === '/conversations/1/messages') data = messages
      else if (endpoint === '/conversations/2') data = otherConversation
      else if (endpoint === '/conversations/2/messages') data = [{ role: 'user', messageContent: '另一个主题', createTime: '2026-01-01' }]
      else if (endpoint === '/learning-sessions/active') data = null
      else if (endpoint === '/documents') data = []
      else if (endpoint === '/learner-memories' || endpoint === '/knowledge-points/tree') data = []
      else { errors.push(`Unexpected ${endpoint}`); return route.abort() }
      await route.fulfill({ json: { code: 200, message: 'success', data } })
    })
    const page = await context.newPage()
    page.on('pageerror', error => errors.push(error.message))
    for (const width of [320, 1440]) {
      await page.setViewportSize({ width, height: 800 })
      await page.goto(`${base}/chat?conversationId=1`)
      try { await page.getByText('什么是导数？', { exact: true }).first().waitFor({ timeout: 8000 }) }
      catch (error) { console.error('Page:', page.url(), await page.locator('body').innerText(), errors); throw error }
      await page.getByRole('button', { name: '学习地图', exact: true }).click()
      assert.equal(await page.locator('.map-card').count(), 3)
      const handle = page.getByRole('button', { name: '移动第 1 张卡片，使用方向键调整' })
      const beforeMove = await page.locator('.map-card').first().boundingBox()
      await handle.focus()
      await page.keyboard.press('ArrowDown')
      const afterMove = await page.locator('.map-card').first().boundingBox()
      assert(afterMove.y > beforeMove.y)
      if (width === 1440) {
        const grip = await handle.boundingBox()
        await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2)
        await page.mouse.down()
        await page.mouse.move(grip.x + grip.width / 2 + 30, grip.y + grip.height / 2 + 25, { steps: 5 })
        await page.mouse.up()
        const moved = await page.locator('.map-card').first().boundingBox()
        assert(moved.x > afterMove.x && moved.y > afterMove.y)
      }
      const finalPosition = await page.locator('.map-card').first().boundingBox()
      await page.getByRole('button', { name: '返回对话', exact: true }).click()
      await page.getByRole('button', { name: '学习地图', exact: true }).click()
      const restored = await page.locator('.map-card').first().boundingBox()
      assert(Math.abs(restored.y - finalPosition.y) < 2)
      await page.getByRole('button', { name: '整理卡片' }).click()
      const initialWidth = await page.locator('.map-card').first().evaluate(el => el.getBoundingClientRect().width)
      await page.getByRole('button', { name: '放大地图' }).click()
      assert((await page.locator('.map-card').first().evaluate(el => el.getBoundingClientRect().width)) > initialWidth)
      await page.getByRole('button', { name: '返回对话', exact: true }).click()
      await page.getByRole('button', { name: '学习地图', exact: true }).click()
      assert.equal(await page.getByRole('button', { name: '重置地图缩放' }).innerText(), '125%')
      await page.getByRole('button', { name: '重置地图缩放' }).click()
      assert.equal(await page.getByRole('button', { name: '重置地图缩放' }).innerText(), '100%')
      assert(await page.locator('.card-branches').getByRole('button', { name: /另一会话/ }).isVisible())
      await page.getByRole('button', { name: '折叠 测试会话 的分支' }).click()
      assert.equal(await page.locator('.branch-tree').getByRole('button', { name: /另一会话/ }).count(), 0)
      await page.getByRole('button', { name: '展开 测试会话 的分支' }).click()
      assert(await page.locator('.branch-tree').getByRole('button', { name: /另一会话/ }).isVisible())
      await page.getByRole('button', { name: '定位最新问题' }).click()
      assert.equal(await page.locator('.map-detail .detail-question').innerText(), '没有回答的问题')
      assert(await page.locator('.map-detail').getByText('回答未完成，可在对话中重试').isVisible())
      await page.locator('.map-card').nth(1).click()
      assert.equal(await page.locator('.map-detail .detail-question').innerText(), '请举例')
      assert(await page.locator('.map-detail').getByText('速度是位移的变化率。').isVisible())
      await page.getByRole('button', { name: '折叠回答' }).click()
      assert.equal(await page.locator('.detail-answer').count(), 0)
      await page.getByRole('button', { name: '展开回答' }).click()
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `page overflow at ${width}`)
      await page.getByRole('button', { name: '在对话中查看' }).click()
      assert(await page.locator('[data-message-index="2"]').isVisible())
      if (width === 1440) {
        await page.getByRole('button', { name: '学习地图', exact: true }).click()
        await page.locator('.map-card').first().click()
        await page.getByRole('button', { name: '从这里开始分支' }).click()
        await page.locator('.map-card').getByText('另一个主题').waitFor()
        assert.equal(await page.locator('.map-card').count(), 1)
        assert.equal(await page.locator('.map-detail .detail-question').innerText(), '另一个主题')
        await page.getByLabel('输入消息').fill('新问题')
        await page.getByRole('button', { name: '发送', exact: true }).click()
        await page.locator('.map-card').getByText('新问题').waitFor()
        await page.getByRole('button', { name: '定位最新问题' }).click()
        await page.locator('.map-detail').getByText('完整讲解').waitFor()
        assert(await page.getByRole('button', { name: '从这里开始分支' }).isVisible())
      }
    }
    assert.deepEqual(errors, [])
    console.log('Learning map browser checks passed at 320px and 1440px')
  } finally { await browser.close() }
}
main().catch(error => { console.error(error); process.exitCode = 1 })
