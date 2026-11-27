const assert = require('node:assert/strict')
const http = require('node:http')
const fs = require('node:fs/promises')
const path = require('node:path')
const { chromium } = require(require.resolve('playwright', {
  paths: [path.resolve(__dirname, '../../backend/target/browser-tools'), path.resolve(__dirname, '..')]
}))

async function main() {
  const output = path.resolve(__dirname, '../../backend/target/gravity-demo-browser')
  await fs.mkdir(output, { recursive: true })
  const courses = [{ slug: 'gravity-energy', contentVersion: '1.0.0', subject: 'physics', title: '高度和重力势能', summary: '调整高度并观察能量', template: 'gravity-energy', question: { id: 'height-3m', prompt: '质量 1 kg 的物体上升 3 m，重力势能是多少？', options: [{value:'9.8',label:'9.8 J'},{value:'19.6',label:'19.6 J'},{value:'29.4',label:'29.4 J'}] } }]
  const accounts = new Map()
  let failNextSave = false
  let failNextAttempt = false
  let attemptRequests = []
  let pendingAttemptRelease = null
  let delayNextAttempt = false
  const api = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost')
    const reply = data => {
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify({ code: 200, data }))
    }
    if (url.pathname === '/api/public/config') return reply({ demoEnabled: true })
    if (url.pathname === '/api/users/me') return reply({ id: 1, username: 'demo-test', role: 'student' })
    if (url.pathname === '/api/profile') return reply({})
    if (url.pathname === '/api/conversations') return reply([])
    if (url.pathname === '/api/demos') return reply(courses)
    if (url.pathname === '/api/demos/gravity-energy') return reply(courses[0])
    const key = req.headers.authorization
    if (!accounts.has(key)) accounts.set(key, { revision: 0, state: null, attempts: new Map() })
    const account = accounts.get(key)
    const progress = () => ({ contentVersion: '1.0.0', stateVersion: 1, revision: account.revision, state: account.state, lastAttempt: account.attempts.get(account.state?.activeAttemptRequestId) || null })
    const readBody = async () => { const parts = []; for await (const part of req) parts.push(part); return JSON.parse(Buffer.concat(parts).toString()) }
    const fail = (code, message) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ code, message, data: null })) }
    if (url.pathname === '/api/demos/gravity-energy/progress') {
      if (req.method === 'GET') return reply(progress())
      const body = await readBody()
      if (failNextSave) { failNextSave = false; return fail(500, 'temporary error') }
      if (body.revision !== account.revision) return fail(409, 'conflict')
      account.state = body.state
      account.revision++
      return reply(progress())
    }
    if (url.pathname === '/api/demos/gravity-energy/attempts' && req.method === 'POST') {
      const body = await readBody()
      attemptRequests.push(body)
      let result = account.attempts.get(body.requestId)
      if (!result) {
        result = { questionId: body.questionId, answer: body.answer, correct: body.answer === '29.4', explanation: '1 × 9.8 × 3 = 29.4 J', requestId: body.requestId }
        account.attempts.set(body.requestId, result)
      }
      if (failNextAttempt) { failNextAttempt = false; return fail(500, 'response lost') }
      if (delayNextAttempt) { delayNextAttempt = false; await new Promise(resolve => { pendingAttemptRelease = resolve }) }
      return reply(result)
    }
    return reply(null)
  })
  await new Promise(resolve => api.listen(0, '127.0.0.1', resolve))
  const { createServer } = await import('vite')
  const { default: vue } = await import('@vitejs/plugin-vue')
  const vite = await createServer({ root: path.resolve(__dirname, '..'), configFile: false, plugins: [vue()],
    server: { host: '127.0.0.1', port: 0, proxy: { '/api': { target: 'http://127.0.0.1:' + api.address().port } } } })
  let browser
  const checks = []
  const errors = []
  try {
    await vite.listen()
    browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
      args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
    const origin = 'http://127.0.0.1:' + vite.httpServer.address().port
    for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      const label = viewport.width > 800 ? 'desktop' : 'mobile'
      const context = await browser.newContext({ viewport, reducedMotion: 'reduce' })
      await context.addInitScript((name) => {
        localStorage.setItem('ai_tutor_token', `local-browser-fixture-${name}`)
        // 强制模拟 WebGL 不可用，确认替代内容仍能完成同一学习流程。
        const originalGetContext = HTMLCanvasElement.prototype.getContext
        HTMLCanvasElement.prototype.getContext = function (type, ...args) {
          if (type === 'webgl' || type === 'webgl2' || type === 'experimental-webgl') return null
          return originalGetContext.call(this, type, ...args)
        }
      }, label)
      const page = await context.newPage()
      page.setDefaultTimeout(20000)
      page.on('pageerror', error => errors.push(`${label}: ${error.message}`))
      await page.goto(origin + '/demos/gravity-energy')
      await page.getByRole('heading', { name: '高度和重力势能' }).waitFor()
      assert.equal(await page.getByText('高度越高，势能越大').count(), 0, `${label}: 预测前不应揭晓规律`)
      assert.equal(await page.getByText('先完成上面的预测，再开始实验。').count(), 1)
      assert.equal(await page.getByRole('button', { name: '确认预测，开始探索' }).isDisabled(), true)
      await page.getByLabel('变大', { exact: true }).check()
      await page.getByRole('button', { name: '确认预测，开始探索' }).click()
      await page.getByText('当前显示二维示意图。').waitFor()
      await page.getByText('进度已保存', { exact: true }).waitFor()
      const slider = page.getByLabel('物体高度')
      for (const [height, energy] of [['0', '0.0'], ['1', '9.8'], ['2', '19.6'], ['5', '49.0']]) {
        await slider.fill(height)
        await page.locator('.energy-readout strong').first().getByText(energy, { exact: false }).waitFor()
        assert((await page.locator('#gravity-scene-caption').innerText()).includes(`${energy} 焦耳`), `${label}: 场景和数值不同步`)
      }
      await page.getByText('进度已保存', { exact: true }).waitFor()
      await page.reload()
      await page.getByText('已记录你的预测：变大').waitFor()
      assert.equal(await page.getByLabel('物体高度').inputValue(), '5')
      await page.getByLabel('19.6 J', { exact: true }).check()
      await page.getByRole('button', { name: '检查答案' }).click()
      await page.getByText('再看一下计算过程').waitFor()
      await page.getByText('进度已保存', { exact: true }).waitFor()
      await page.reload()
      await page.getByText('再看一下计算过程').waitFor()
      await page.getByRole('button', { name: '再试一次' }).click()
      await page.getByText('进度已保存', { exact: true }).waitFor()
      await page.getByLabel('29.4 J', { exact: true }).check()
      await page.getByRole('button', { name: '检查答案' }).click()
      await page.getByText('回答正确').waitFor()
      await page.getByText('进度已保存', { exact: true }).waitFor()
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, `${label}: 存在水平溢出`)
      await page.screenshot({ path: path.join(output, `${label}.png`), fullPage: true })
      await page.getByRole('button', { name: '重新开始' }).click()
      await page.getByText('进度已保存', { exact: true }).waitFor()
      assert.equal(await page.getByText('先完成上面的预测，再开始实验。').count(), 1)
      assert.equal(await page.getByRole('button', { name: '确认预测，开始探索' }).isDisabled(), true)
      await page.goto(origin + '/chat')
      await page.goBack()
      await page.getByRole('heading', { name: '高度和重力势能' }).waitFor()
      assert.equal(await page.getByText('先完成上面的预测，再开始实验。').count(), 1)
      checks.push(`${label}: 预测、四个高度与读数、二维替代、错题重试、正确反馈、重置及返回`)
      await context.close()
    }
    const graphicsContext = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    await graphicsContext.addInitScript(() => localStorage.setItem('ai_tutor_token', 'local-browser-fixture-graphics'))
    const graphicsPage = await graphicsContext.newPage()
    graphicsPage.setDefaultTimeout(20000)
    graphicsPage.on('pageerror', error => errors.push(`3d: ${error.message}`))
    await graphicsPage.goto(origin + '/demos/gravity-energy')
    await graphicsPage.getByLabel('变大', { exact: true }).check()
    await graphicsPage.getByRole('button', { name: '确认预测，开始探索' }).click()
    await graphicsPage.locator('.gravity-scene__canvas canvas').waitFor({ state: 'visible' })
    await graphicsPage.getByLabel('物体高度').fill('2')
    assert((await graphicsPage.locator('#gravity-scene-caption').innerText()).includes('19.6 焦耳'))
    await graphicsPage.screenshot({ path: path.join(output, 'desktop-3d.png'), fullPage: true })
    await graphicsPage.getByRole('link', { name: 'AI Chat', exact: true }).click()
    await graphicsPage.waitForURL('**/chat*')
    await graphicsPage.locator('.gravity-scene__canvas canvas').waitFor({ state: 'detached' })
    assert.equal(await graphicsPage.locator('.gravity-scene__canvas canvas').count(), 0)
    await graphicsPage.goBack()
    await graphicsPage.getByText('已记录你的预测：变大').waitFor()
    assert.equal(await graphicsPage.getByLabel('物体高度').inputValue(), '2')
    await graphicsPage.locator('.gravity-scene__canvas canvas').waitFor({ state: 'visible' })
    assert.equal(await graphicsPage.locator('.gravity-scene__canvas canvas').count(), 1)
    checks.push('desktop: WebGL 软件渲染初始化、更新数值、离开和返回后重新挂载')
    await graphicsContext.close()
    const extraContext = await browser.newContext({ viewport: { width: 1100, height: 800 } })
    await extraContext.addInitScript(() => localStorage.setItem('ai_tutor_token', 'local-browser-fixture-extra'))
    const extra = await extraContext.newPage()
    extra.on('pageerror', error => errors.push(`extra: ${error.message}`))
    extra.setDefaultTimeout(20000)
    await extra.goto(origin + '/demos')
    await extra.getByRole('link', { name: '开始学习 →' }).click()
    await extra.getByLabel('变大', { exact: true }).check()
    await extra.getByRole('button', { name: '确认预测，开始探索' }).click()
    await extra.getByText('进度已保存', { exact: true }).waitFor()
    const extraAccount = accounts.get('Bearer local-browser-fixture-extra')
    failNextSave = true
    await extra.getByLabel('物体高度').fill('2')
    await extra.getByText('进度未保存，请重试。').waitFor()
    extra.once('dialog', dialog => dialog.dismiss())
    await extra.getByRole('button', { name: '退出登录' }).click()
    assert.equal(await extra.evaluate(() => localStorage.getItem('ai_tutor_token')), 'local-browser-fixture-extra')
    assert.equal(new URL(extra.url()).pathname, '/demos/gravity-energy')
    await extra.getByRole('button', { name: '重试保存' }).click()
    await extra.getByText('进度已保存', { exact: true }).waitFor()
    assert.equal(extraAccount.state.heightM, 2)
    extraAccount.revision++
    await extra.getByLabel('物体高度').fill('3')
    await extra.getByText('进度已在其他位置更新，请选择如何处理。').waitFor()
    await extra.getByRole('button', { name: '读取已保存进度' }).click()
    await extra.waitForFunction(() => document.querySelector('#demo-height')?.value === '2')
    assert.equal(await extra.getByLabel('物体高度').inputValue(), '2')
    extraAccount.revision++
    await extra.getByLabel('物体高度').fill('4')
    await extra.getByText('进度已在其他位置更新，请选择如何处理。').waitFor()
    await extra.getByRole('button', { name: '用当前进度覆盖' }).click()
    await extra.getByText('进度已保存', { exact: true }).waitFor()
    assert.equal(extraAccount.state.heightM, 4)
    await extra.getByLabel('物体高度').fill('4.5')
    await extra.getByRole('link', { name: 'AI Chat', exact: true }).click()
    await extra.waitForURL('**/chat*')
    assert.equal(extraAccount.state.heightM, 4.5)
    await extra.goBack()
    await extra.getByText('已记录你的预测：变大').waitFor()
    assert.equal(await extra.getByLabel('物体高度').inputValue(), '4.5')
    failNextAttempt = true
    await extra.getByLabel('29.4 J', { exact: true }).check()
    await extra.getByRole('button', { name: '检查答案' }).click()
    await extra.getByText('作答结果未确认，请重试。').waitFor()
    await extra.getByRole('button', { name: '检查答案' }).click()
    await extra.getByText('回答正确').waitFor()
    assert.equal(attemptRequests.at(-1).requestId, attemptRequests.at(-2).requestId)
    assert.equal(extraAccount.attempts.size, 1)
    await extra.getByText('进度已保存', { exact: true }).waitFor()
    await extra.getByRole('button', { name: '再试一次' }).click()
    await extra.getByText('进度已保存', { exact: true }).waitFor()
    delayNextAttempt = true
    await extra.getByLabel('19.6 J', { exact: true }).check()
    await extra.getByRole('button', { name: '检查答案' }).click()
    await extra.getByRole('button', { name: '正在检查…' }).waitFor()
    assert.equal(await extra.getByRole('button', { name: '重新开始' }).isDisabled(), true)
    while (!pendingAttemptRelease) await new Promise(resolve => setTimeout(resolve, 10))
    pendingAttemptRelease()
    await extra.getByText('再看一下计算过程').waitFor()
    await extra.getByText('进度已保存', { exact: true }).waitFor()
    const other = await extraContext.newPage()
    await other.goto(origin + '/login')
    await other.evaluate(() => localStorage.setItem('ai_tutor_token', 'another-account'))
    await extra.getByText('账号已更换，请刷新页面后重新进入课程。').waitFor()
    assert.equal(await extra.getByRole('heading', { name: '高度和重力势能' }).count(), 0)
    await other.close()
    await extraContext.close()
    checks.push('保存失败取消退出和重试、两种版本冲突处理、离开前保存、丢失响应幂等重试、作答中重置保护及跨标签账号切换')
    const timeoutContext = await browser.newContext()
    await timeoutContext.addInitScript(() => {
      localStorage.setItem('ai_tutor_token', 'local-browser-fixture-timeout')
      const originalTimer = window.setTimeout
      window.__shortenDemoTimeout = false
      window.setTimeout = (fn, ms, ...args) => originalTimer(fn, window.__shortenDemoTimeout && ms === 15000 ? 100 : ms, ...args)
      const originalFetch = window.fetch
      window.fetch = (url, options) => {
        if (String(url).endsWith('/demos/gravity-energy/progress') && options?.method === 'PUT') {
          return new Promise((resolve, reject) => options.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError'))))
        }
        return originalFetch(url, options)
      }
    })
    const timeoutPage = await timeoutContext.newPage()
    timeoutPage.setDefaultTimeout(10000)
    await timeoutPage.goto(origin + '/demos/gravity-energy')
    await timeoutPage.getByRole('heading', { name: '高度和重力势能' }).waitFor().catch(async error => {
      console.error('超时场景页面状态:', timeoutPage.url(), (await timeoutPage.locator('body').innerText()).slice(0, 1500))
      throw error
    })
    // 课程及进度 GET 成功后，再缩短 PUT 超时，避免将启动期负载误判为保存失败。
    await timeoutPage.evaluate(() => { window.__shortenDemoTimeout = true })
    await timeoutPage.getByLabel('变大', { exact: true }).check()
    await timeoutPage.getByRole('button', { name: '确认预测，开始探索' }).click()
    await timeoutPage.getByText('进度未保存，请重试。').waitFor()
    timeoutPage.once('dialog', dialog => dialog.dismiss())
    await timeoutPage.getByRole('link', { name: 'AI Chat', exact: true }).click()
    assert.equal(new URL(timeoutPage.url()).pathname, '/demos/gravity-energy')
    const clearPage = await timeoutContext.newPage()
    await clearPage.goto(origin + '/login')
    await clearPage.evaluate(() => localStorage.clear())
    await timeoutPage.getByText('账号已更换，请刷新页面后重新进入课程。').waitFor()
    await timeoutContext.close()
    checks.push('请求超时后提示未保存，取消离开保留页面；其他标签清空登录状态后隐藏原账号内容')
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
