const assert = require('node:assert/strict')
const http = require('node:http')
const fs = require('node:fs/promises')
const path = require('node:path')
const { chromium } = require(require.resolve('playwright', {
  paths: [path.resolve(__dirname, '../../backend/target/browser-tools'), path.resolve(__dirname, '..')]
}))

async function main() {
  const output = path.resolve(__dirname, '../../backend/target/linear-demo-browser')
  await fs.mkdir(output, { recursive: true })
  const courses = [
    { slug: 'gravity-energy', contentVersion: '1.0.0', subject: 'physics', title: '高度和重力势能', summary: '观察高度和能量', template: 'gravity-energy', question: { id: 'height-3m', prompt: '重力势能是多少？', options: [{ value: '9.8', label: '9.8 J' }, { value: '19.6', label: '19.6 J' }, { value: '29.4', label: '29.4 J' }] } },
    { slug: 'linear-function', contentVersion: '1.0.0', subject: 'math', title: '一次函数的图像', summary: '观察斜率和截距', template: 'linear-function', question: { id: 'linear-evaluate', prompt: '当 y = 2x + 1，x = 2 时，y 等于多少？', options: [{ value: '3', label: '3' }, { value: '5', label: '5' }, { value: '7', label: '7' }] } },
  ]
  const records = new Map()
  let failNextSave = null
  const record = (token, slug) => {
    const key = `${token}:${slug}`
    if (!records.has(key)) records.set(key, { revision: 0, state: null, attempts: new Map() })
    return records.get(key)
  }
  const api = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost')
    const reply = (data, code = 200) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ code, message: '', data })) }
    if (url.pathname === '/api/public/config') return reply({ demoEnabled: true })
    if (url.pathname === '/api/users/me') return reply({ id: 1, username: 'linear-test', role: 'student' })
    if (url.pathname === '/api/profile') return reply({})
    if (url.pathname === '/api/conversations') return reply([])
    if (url.pathname === '/api/demos') return reply(courses)
    const match = url.pathname.match(/^\/api\/demos\/(gravity-energy|linear-function)(?:\/(progress|attempts))?$/)
    if (!match) return reply(null, 404)
    const [, slug, operation] = match
    const item = record(req.headers.authorization, slug)
    const progress = () => ({ contentVersion: '1.0.0', stateVersion: 1, revision: item.revision, state: item.state, lastAttempt: item.attempts.get(item.state?.activeAttemptRequestId) || null })
    if (!operation) return reply(courses.find(course => course.slug === slug))
    if (operation === 'progress' && req.method === 'GET') return reply(progress())
    const parts = []
    for await (const part of req) parts.push(part)
    const body = JSON.parse(Buffer.concat(parts).toString())
    if (operation === 'progress') {
      if (failNextSave === slug) { failNextSave = null; return reply(null, 500) }
      if (body.revision !== item.revision) return reply(null, 409)
      item.state = body.state; item.revision++
      return reply(progress())
    }
    let result = item.attempts.get(body.requestId)
    if (!result) {
      result = { questionId: body.questionId, answer: body.answer, correct: body.answer === (slug === 'linear-function' ? '5' : '29.4'), explanation: slug === 'linear-function' ? '2 × 2 + 1 = 5' : '1 × 9.8 × 3 = 29.4 J', requestId: body.requestId }
      item.attempts.set(body.requestId, result)
    }
    return reply(result)
  })
  await new Promise(resolve => api.listen(0, '127.0.0.1', resolve))
  const { createServer } = await import('vite')
  const { default: vue } = await import('@vitejs/plugin-vue')
  const vite = await createServer({ root: path.resolve(__dirname, '..'), configFile: false, plugins: [vue()], server: { host: '127.0.0.1', port: 0, proxy: { '/api': { target: `http://127.0.0.1:${api.address().port}` } } } })
  let browser
  const errors = []
  const checks = []
  try {
    await vite.listen()
    browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true })
    const origin = `http://127.0.0.1:${vite.httpServer.address().port}`
    for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      const label = viewport.width > 800 ? 'desktop' : 'mobile'
      const context = await browser.newContext({ viewport, reducedMotion: 'reduce' })
      await context.addInitScript(name => localStorage.setItem('ai_tutor_token', `linear-test-${name}`), label)
      const page = await context.newPage()
      page.setDefaultTimeout(20000)
      page.on('pageerror', error => errors.push(`${label}: ${error.message}`))
      const openCatalog = async () => {
        if (viewport.width <= 860) await page.getByRole('button', { name: '打开导航' }).click()
        await page.getByRole('link', { name: '互动演示', exact: true }).filter({ visible: true }).click()
      }
      await page.goto(`${origin}/demos`)
      await page.getByRole('heading', { name: '高度和重力势能' }).waitFor()
      const mathCard = page.locator('article').filter({ has: page.getByRole('heading', { name: '一次函数的图像' }) })
      await mathCard.getByRole('link', { name: '开始学习 →' }).click()
      await page.getByRole('heading', { name: '一次函数的图像' }).waitFor()
      assert.equal(await page.getByLabel('斜率 k').count(), 0, '预测前不能直接调整图像')
      await page.getByLabel('变大', { exact: true }).check()
      await page.getByRole('button', { name: '确认预测，开始探索' }).click()
      await page.getByText('进度已保存', { exact: true }).waitFor()
      const slope = page.getByLabel('斜率 k')
      const intercept = page.getByLabel('截距 b')
      const caption = page.locator('.linear-scene figcaption')
      // 手算 x=-4、x=4 在画布中的纵坐标，涵盖负斜率、水平线及参数边界。
      for (const [k, b, y, yLeft, yRight] of [['-3', '-3', '-6', '-160', '800'], ['0', '3', '3', '80', '80'], ['3', '-3', '0', '800', '-160'], ['2', '1', '3', '480', '-160']]) {
        await slope.fill(k); await intercept.fill(b)
        await caption.getByText(`y = ${y}`, { exact: false }).waitFor()
        assert((await caption.innerText()).includes(`k = ${k}, b = ${b}`), `${label}: 图像说明与参数不同步`)
        const line = page.locator('.linear-scene g[clip-path] line')
        const endpoints = await line.evaluate(el => [el.getAttribute('y1'), el.getAttribute('y2')])
        assert.deepEqual(endpoints, [yLeft, yRight], `${label}: 直线位置与公式不一致`)
        if (k === '0') assert.equal(await page.getByText('k = 0 时是常值函数', { exact: false }).count(), 1)
      }
      await page.getByText('进度已保存', { exact: true }).waitFor()
      await page.reload()
      await page.getByText('已记录你的预测：变大').waitFor()
      assert.equal(await slope.inputValue(), '2')
      assert.equal(await intercept.inputValue(), '1')
      await page.getByLabel('3', { exact: true }).check()
      await page.getByRole('button', { name: '检查答案' }).click()
      await page.getByText('再看一下计算过程').waitFor()
      await page.getByText('进度已保存', { exact: true }).waitFor()
      await page.getByRole('button', { name: '再试一次' }).click()
      await page.getByText('进度已保存', { exact: true }).waitFor()
      await page.getByLabel('5', { exact: true }).check()
      await page.getByRole('button', { name: '检查答案' }).click()
      await page.getByText('回答正确').waitFor()
      await page.getByText('进度已保存', { exact: true }).waitFor()
      await page.reload()
      await page.getByText('回答正确').waitFor()
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${label}: 横向溢出`)
      await page.screenshot({ path: path.join(output, `${label}.png`), fullPage: true })
      await page.goto(`${origin}/demos/gravity-energy`)
      await page.getByRole('heading', { name: '高度和重力势能' }).waitFor()
      assert.equal(await page.getByText('先完成上面的预测，再开始实验。').count(), 1, '数学进度不能覆盖物理进度')
      await page.goto(`${origin}/demos/linear-function`)
      await page.getByText('回答正确').waitFor()
      assert.equal(await page.getByLabel('斜率 k').inputValue(), '2')
      const math = record(`Bearer linear-test-${label}`, 'linear-function')
      math.revision++
      await page.getByLabel('截距 b').fill('-2')
      await page.getByText('进度已在其他位置更新，请选择如何处理。').waitFor()
      await page.getByRole('button', { name: '读取已保存进度' }).click()
      await page.waitForFunction(() => document.querySelector('#demo-b')?.value === '1')
      // 保存失败时跨课程切换必须允许取消；重试后两门课各自保留状态。
      failNextSave = 'linear-function'
      await page.getByLabel('截距 b').fill('2')
      await page.getByText('进度未保存，请重试。').waitFor()
      page.once('dialog', dialog => dialog.dismiss())
      await openCatalog()
      assert.equal(new URL(page.url()).pathname, '/demos/linear-function')
      assert.equal(await page.getByLabel('截距 b').inputValue(), '2')
      await page.getByRole('button', { name: '重试保存' }).click()
      await page.getByText('进度已保存', { exact: true }).waitFor()
      await openCatalog()
      const gravityCard = page.locator('article').filter({ has: page.getByRole('heading', { name: '高度和重力势能' }) })
      await gravityCard.getByRole('link', { name: '开始学习 →' }).click()
      await page.getByLabel('变大', { exact: true }).check()
      await page.getByRole('button', { name: '确认预测，开始探索' }).click()
      await page.getByText('进度已保存', { exact: true }).waitFor()
      failNextSave = 'gravity-energy'
      await page.getByLabel('物体高度').fill('3')
      await page.getByText('进度未保存，请重试。').waitFor()
      page.once('dialog', dialog => dialog.dismiss())
      await openCatalog()
      assert.equal(new URL(page.url()).pathname, '/demos/gravity-energy')
      assert.equal(await page.getByLabel('物体高度').inputValue(), '3')
      await page.getByRole('button', { name: '重试保存' }).click()
      await page.getByText('进度已保存', { exact: true }).waitFor()
      await openCatalog()
      await page.locator('article').filter({ has: page.getByRole('heading', { name: '一次函数的图像' }) }).getByRole('link', { name: '开始学习 →' }).click()
      await page.getByText('回答正确').waitFor()
      assert.equal(await page.getByLabel('截距 b').inputValue(), '2')
      assert.equal(record(`Bearer linear-test-${label}`, 'gravity-energy').state.heightM, 3)
      checks.push(`${label}: 数学预测、参数边界、数值、作答、刷新恢复、跨课程隔离、冲突及双向离开保护`)
      await context.close()
    }
    assert.deepEqual(errors, [])
    console.log(JSON.stringify({ passed: true, checks, output }, null, 2))
  } finally {
    await browser?.close()
    await vite.close()
    api.closeAllConnections()
    await new Promise(resolve => api.close(resolve))
  }
}
main().catch(error => { console.error(error); process.exitCode = 1 })
