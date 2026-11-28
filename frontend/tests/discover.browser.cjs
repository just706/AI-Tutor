const assert = require('node:assert/strict')
const path = require('node:path')
const { chromium } = require(require.resolve('playwright', {
  paths: [path.resolve(__dirname, '../../backend/target/browser-tools'), path.resolve(__dirname, '..')]
}))

const base = process.env.DISCOVER_BASE_URL || 'http://127.0.0.1:5173'
const points = [
  { id: 1, parentId: 0, subject: 'Java', name: 'Java 基础', children: [{ id: 2, parentId: 1, subject: 'Java', name: '变量', children: [] }] },
  { id: 3, parentId: 0, subject: '数据结构', name: '数组', children: [] }
]
const demos = [
  { slug: 'gravity-energy', template: 'gravity-energy', subject: 'physics', title: '重力势能', summary: '观察高度变化' },
  { slug: 'linear-function', template: 'linear-function', subject: 'math', title: '一次函数', summary: '观察斜率变化' }
]

async function main() {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe' })
  const calls = []
  let treeFailures = 1
  let demoFailures = 1
  async function setup(enabled, authenticated = true) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' })
    if (authenticated) await context.addInitScript(() => localStorage.setItem('ai_tutor_token', 'discover-test'))
    await context.route('**/api/**', async route => {
      const request = route.request()
      const pathname = new URL(request.url()).pathname
      if (!pathname.startsWith('/api/')) return route.continue()
      const endpoint = pathname.replace(/^\/api/, '')
      calls.push(`${request.method()} ${endpoint}`)
      let data
      if (endpoint === '/public/config') data = { demoEnabled: enabled }
      else if (endpoint === '/users/me') data = { id: 1, username: 'tester', role: 'student' }
      else if (endpoint === '/profile') data = null
      else if (endpoint === '/conversations' || endpoint === '/learning-records') data = []
      else if (endpoint === '/knowledge-points/tree') {
        if (treeFailures-- > 0) return route.fulfill({ status: 500, json: { code: 500, message: 'fixture failure' } })
        data = points
      } else if (endpoint === '/demos') {
        if (demoFailures-- > 0) return route.fulfill({ status: 500, json: { code: 500, message: 'fixture failure' } })
        data = demos
      } else return route.fulfill({ status: 500, json: { code: 500, message: `Unexpected ${endpoint}` } })
      return route.fulfill({ json: { code: 200, data } })
    })
    return context
  }
  try {
    let context = await setup(true)
    let page = await context.newPage()
    page.setDefaultTimeout(8000)
    await page.goto(`${base}/discover`)
    await page.getByText('知识目录加载失败。').waitFor()
    await page.getByText('互动演示加载失败。').waitFor()
    await page.getByRole('button', { name: '重试', exact: true }).click()
    await page.getByRole('button', { name: '重试演示' }).click()
    await page.getByRole('heading', { name: '变量', exact: true }).waitFor()
    await page.getByRole('heading', { name: '重力势能', exact: true }).waitFor()
    if (process.env.DISCOVER_SCREENSHOTS) await page.screenshot({ path: path.join(process.env.DISCOVER_SCREENSHOTS, 'desktop.png'), fullPage: true })
    assert.equal(await page.getByRole('link', { name: '打开互动演示' }).count(), 2)
    assert.equal(await page.getByRole('link', { name: '打开互动演示' }).first().getAttribute('href'), '/demos/gravity-energy')
    assert.equal(await page.getByRole('link', { name: '打开互动演示' }).nth(1).getAttribute('href'), '/demos/linear-function')
    await page.getByRole('button', { name: '数据结构', exact: true }).click()
    assert.equal(await page.getByRole('heading', { name: '数组', exact: true }).count(), 1)
    assert.equal(await page.getByRole('heading', { name: '变量', exact: true }).count(), 0)
    await page.getByRole('searchbox', { name: '搜索学习内容' }).fill('不存在的关键词')
    await page.getByText('没有找到相关内容，试试其他关键词或学科。').waitFor()
    await page.getByRole('searchbox', { name: '搜索学习内容' }).fill('Open Data')
    await page.getByRole('link', { name: '查看资料' }).click()
    await page.getByRole('heading', { name: 'Open Data Structures' }).waitFor()
    assert.equal(await page.getByRole('link', { name: '打开原站' }).getAttribute('href'), 'https://opendatastructures.org/')
    await page.getByRole('button', { name: '返回学习中心' }).click()
    assert.equal(await page.getByRole('searchbox', { name: '搜索学习内容' }).inputValue(), 'Open Data')
    await page.setViewportSize({ width: 320, height: 800 })
    await page.getByRole('searchbox', { name: '搜索学习内容' }).fill('')
    await page.getByRole('button', { name: 'Java', exact: true }).focus()
    await page.keyboard.press('Enter')
    await page.getByRole('heading', { name: '变量', exact: true }).waitFor()
    if (process.env.DISCOVER_SCREENSHOTS) await page.screenshot({ path: path.join(process.env.DISCOVER_SCREENSHOTS, 'mobile.png'), fullPage: true })
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, 'mobile page must not overflow')
    const target = await page.getByRole('link', { name: '学习此知识点' }).first().getAttribute('href')
    assert.match(target, /subject=Java/)
    assert.match(target, /knowledgePointId=2/)
    const browseCalls = [...calls]
    assert.equal(browseCalls.filter(call => !call.startsWith('GET ')).length, 0, 'browsing must never send write or AI requests')
    assert.equal(browseCalls.some(call => /learning-records|teaching|\/chat/.test(call)), false)
    await page.getByRole('link', { name: '学习此知识点' }).first().click()
    await page.waitForURL('**/learn?**')
    assert.equal(new URL(page.url()).searchParams.get('knowledgePointId'), '2')
    assert.equal(new URL(page.url()).searchParams.get('subject'), 'Java')
    await page.getByRole('button', { name: '开始教学' }).waitFor()
    assert.equal(calls.some(call => call.startsWith('POST ')), false, 'entering a point must not start teaching')
    await page.goto(`${base}/learn?knowledgePointId=2`)
    await page.getByRole('button', { name: '开始教学' }).waitFor()
    await context.close()

    const beforeDisabled = calls.length
    context = await setup(false)
    page = await context.newPage()
    await page.goto(`${base}/discover`)
    await page.getByRole('heading', { name: '变量', exact: true }).waitFor()
    assert.equal(await page.getByRole('heading', { name: '互动演示', exact: true }).count(), 0)
    assert.equal(calls.slice(beforeDisabled).includes('GET /demos'), false)
    await page.goto(`${base}/`)
    await page.waitForURL('**/chat')
    await context.close()

    context = await setup(false, false)
    page = await context.newPage()
    await page.goto(`${base}/discover`)
    await page.waitForURL('**/login')
    await context.close()
    console.log('学习中心浏览器验收通过：分类、搜索、重试、资料、跳转、开关、手机、键盘和登录保护。')
  } finally { await browser.close() }
}
main().catch(error => { console.error(error); process.exitCode = 1 })
