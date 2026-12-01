const assert = require('node:assert/strict')
const path = require('node:path')
const { chromium } = require(require.resolve('playwright', { paths: [path.resolve(__dirname, '../../backend/target/browser-tools'), path.resolve(__dirname, '..')] }))

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: process.env.CPU_WEBGL ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [] })
  try {
    const context = await browser.newContext({ serviceWorkers: 'block' })
    await context.addInitScript(({ webgl }) => {
      localStorage.setItem('ai_tutor_token', 'test-token')
      if (webgl) return
      const original = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
        if (kind === 'webgl' || kind === 'webgl2') return null
        return original.call(this, kind, ...args)
      }
    }, { webgl: Boolean(process.env.CPU_WEBGL) })
    await context.route('**/api/**', route => {
      const endpoint = new URL(route.request().url()).pathname
      if (!endpoint.startsWith('/api/')) return route.continue()
      const data = endpoint === '/api/public/config' ? { demoEnabled: true } : endpoint === '/api/users/me' ? { id: 1, username: 'test', role: 'student' } : []
      return route.fulfill({ json: { code: 200, message: 'success', data } })
    })
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    for (const width of [320, 1440]) {
      await page.setViewportSize({ width, height: 800 })
      await page.goto(`${process.env.LAYOUT_BASE_URL || 'http://127.0.0.1:5173'}/demos/cpu-add`)
      try { await page.getByRole('heading', { name: 'CPU 如何执行一条 ADD 指令？' }).waitFor({ timeout: 8000 }) }
      catch (error) { console.error('Page:', page.url(), await page.locator('body').innerText(), errors); throw error }
      if (process.env.CPU_WEBGL) assert.equal(await page.locator('.canvas canvas').count(), 1)
      else assert(await page.getByText('3D 场景不可用，仍可使用下方按钮与文字完成实验。').isVisible())
      await page.getByLabel('R1', { exact: true }).fill('255')
      await page.getByLabel('R2', { exact: true }).fill('1')
      await page.getByRole('button', { name: '应用并重置' }).click()
      for (let i = 0; i < 5; i++) await page.getByRole('button', { name: '单步执行' }).click()
      assert(await page.getByText('R1：0', { exact: true }).isVisible())
      assert(await page.getByText('R2：1', { exact: true }).isVisible())
      assert(await page.getByText(/发生溢出/).isVisible())
      await page.getByRole('button', { name: '重置', exact: true }).click()
      await page.getByRole('button', { name: '播放', exact: true }).click()
      await page.getByRole('button', { name: '暂停', exact: true }).click()
      assert(await page.getByRole('button', { name: '单步执行' }).isEnabled())
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
    }
    assert.deepEqual(errors, [])
    console.log(`CPU demo browser checks passed at 320px and 1440px (${process.env.CPU_WEBGL ? 'software WebGL' : 'fallback'})`)
  } finally { await browser.close() }
}
main().catch(error => { console.error(error); process.exitCode = 1 })
