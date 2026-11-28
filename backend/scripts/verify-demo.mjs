// 使用独立本机 MySQL 测试库和随机端口验证互动演示；不会调用外部模型。
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const backend = path.join(root, 'backend');
const jar = path.join(backend, 'target/ai-tutor-backend-0.0.1-SNAPSHOT.jar');
assert(existsSync(jar), '请先构建后端 jar。');
const config = {};
const envPath = path.join(backend, '.env');
if (existsSync(envPath)) {
  for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/);
    if (match) config[match[1]] = match[2].trim().replace(/^(['"])(.*)\1$/, '$2');
  }
}
const setting = (name, fallback) => process.env[name] ?? config[name] ?? fallback;
const configured = new URL(setting('SPRING_DATASOURCE_URL', 'jdbc:mysql://localhost:3306/ai_tutor')
  .replace(/^jdbc:/, '').replace(/^mysql:/, 'http:'));
assert(['localhost', '127.0.0.1'].includes(configured.hostname), '仅允许连接本机 MySQL。');
const port = configured.port || '3306';
const username = setting('SPRING_DATASOURCE_USERNAME', 'root');
const password = setting('SPRING_DATASOURCE_PASSWORD', '');
const schema = `ai_tutor_demo_verify_${Date.now()}_${randomBytes(4).toString('hex')}`;
assert(/^ai_tutor_demo_verify_[0-9]+_[a-f0-9]{8}$/.test(schema));
const mysql = process.env.MYSQL_BIN || 'mysql';
const java = process.env.JAVA_BIN || 'java';
function sql(statement, useSchema = true) {
  const result = spawnSync(mysql, ['--protocol=TCP', '--host=127.0.0.1', `--port=${port}`,
    `--user=${username}`, '--default-character-set=utf8mb4', '--batch', '--skip-column-names',
    ...(useSchema ? [schema] : [])], {
    input: statement, encoding: 'utf8', env: { ...process.env, MYSQL_PWD: password }, windowsHide: true, timeout: 30000,
  });
  assert(!result.error, `MySQL 客户端无法运行：${result.error?.code}`);
  assert.equal(result.status, 0, `隔离库 SQL 失败：${result.stderr}`);
  return result.stdout.trim();
}
async function availablePort() {
  const server = createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const value = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return value;
}
let child;
async function stop() {
  if (!child) return;
  const current = child;
  child = null;
  if (current.exitCode === null) {
    current.kill();
    await Promise.race([once(current, 'exit'), delay(5000)]);
  }
}
async function start(enabled) {
  const appPort = await availablePort();
  child = spawn(java, ['-Dfile.encoding=UTF-8', '-jar', jar], {
    cwd: backend, windowsHide: true, stdio: 'ignore',
    env: { ...process.env, SERVER_ADDRESS: '127.0.0.1', SERVER_PORT: String(appPort),
      APP_ENV: 'development', APP_AUTH_REGISTRATION_ENABLED: 'true', APP_FEATURES_DEMO_ENABLED: String(enabled),
      SPRING_DATASOURCE_URL: `jdbc:mysql://127.0.0.1:${port}/${schema}?useUnicode=true&characterEncoding=utf8&serverTimezone=Asia/Shanghai&useSSL=false&allowPublicKeyRetrieval=true`,
      SPRING_DATASOURCE_USERNAME: username, SPRING_DATASOURCE_PASSWORD: password,
      JWT_SECRET: 'demo-verification-only-' + randomBytes(32).toString('hex'),
      DEEPSEEK_BASE_URL: 'http://127.0.0.1:1', DEEPSEEK_API_KEY: 'local-verification-only',
      PYTHON_AGENT_ENABLED: 'false' },
  });
  let error;
  child.once('error', value => { error = value; });
  const base = `http://127.0.0.1:${appPort}/api`;
  for (let i = 0; i < 100; i++) {
    assert(!error, `Java 无法启动：${error?.code}`);
    assert.equal(child.exitCode, null, '隔离后端异常退出。');
    try {
      const response = await fetch(`${base}/health`, { signal: AbortSignal.timeout(1000) });
      if (response.ok) return base;
    } catch { /* 等待进程启动 */ }
    await delay(300);
  }
  throw new Error('隔离后端启动超时。');
}
async function call(base, endpoint, { method = 'GET', token, body, code = 200 } = {}) {
  const response = await fetch(base + endpoint, { method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(12000) });
  const result = await response.json();
  assert.equal(result.code, code, `${method} ${endpoint} 的业务状态不符合预期`);
  return result.data;
}
const pass = name => console.log(`PASS ${name}`);
let created = false;
try {
  sql(`CREATE DATABASE ${schema} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`, false);
  created = true;
  sql(readFileSync(path.join(backend, 'src/main/resources/db/stage1-user.sql'), 'utf8'));
  sql(readFileSync(path.join(backend, 'src/main/resources/db/stage6-teaching.sql'), 'utf8'));
  sql(readFileSync(path.join(backend, 'src/main/resources/db/stage26-computing-foundations.sql'), 'utf8'));
  const migration = readFileSync(path.join(backend, 'src/main/resources/db/stage25-interactive-demo.sql'), 'utf8');
  sql(migration);
  sql(migration);
  assert.equal(sql("SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name IN ('interactive_demo_progress','interactive_demo_attempt')"), '2');
  pass('隔离库初始化和阶段 25 重复执行');

  let base = await start(true);
  await call(base, '/health/db');
  const passphrase = randomBytes(16).toString('hex');
  const tokens = [];
  for (const user of ['demo_verify_a', 'demo_verify_b']) {
    await call(base, '/auth/register', { method: 'POST', body: { username: user, password: passphrase } });
    tokens.push((await call(base, '/auth/login', { method: 'POST', body: { username: user, password: passphrase } })).token);
  }
  const [a, b] = tokens;
  if (process.env.DISCOVER_BASE_URL) {
    const require = createRequire(import.meta.url);
    const { chromium } = require(require.resolve('playwright', { paths: [path.join(backend, 'target/browser-tools')] }));
    const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
      await page.addInitScript(token => localStorage.setItem('ai_tutor_token', token), a);
      const writes = [];
      await page.route('**/api/**', async route => {
        const request = route.request();
        const pathname = new URL(request.url()).pathname;
        if (!pathname.startsWith('/api/')) return route.continue();
        if (request.method() !== 'GET') writes.push(`${request.method()} ${pathname}`);
        if (pathname === '/api/profile' || pathname === '/api/conversations') {
          return route.fulfill({ json: { code: 200, data: pathname.endsWith('profile') ? null : [] } });
        }
        const response = await route.fetch({ url: base + pathname.slice(4) + new URL(request.url()).search });
        return route.fulfill({ response });
      });
      const before = sql('SELECT COUNT(*) FROM learning_record');
      await page.goto(`${process.env.DISCOVER_BASE_URL}/discover`);
      await page.getByRole('heading', { name: '基础语法', exact: true }).waitFor();
      await page.getByRole('button', { name: '计算机网络', exact: true }).click();
      await page.getByRole('heading', { name: 'HTTP请求与响应', exact: true }).waitFor();
      const pointId = sql("SELECT id FROM knowledge_point WHERE subject='计算机网络' AND name='HTTP请求与响应'");
      const pointCard = page.locator('article').filter({ has: page.getByRole('heading', { name: 'HTTP请求与响应', exact: true }) });
      const pointUrl = new URL(await pointCard.getByRole('link', { name: '学习此知识点' }).getAttribute('href'), process.env.DISCOVER_BASE_URL);
      assert.equal(pointUrl.pathname, '/learn');
      assert.equal(pointUrl.searchParams.get('subject'), '计算机网络');
      assert.equal(pointUrl.searchParams.get('knowledgePointId'), pointId);
      await page.getByRole('button', { name: '物理', exact: true }).click();
      await page.getByRole('link', { name: '打开互动演示' }).waitFor();
      assert.deepEqual(writes, [], '浏览学习中心不得发出写入或 AI 请求');
      assert.equal(sql('SELECT COUNT(*) FROM learning_record'), before, '浏览学习中心不得新增学习记录');
      assert.equal(sql('SELECT COUNT(*) FROM interactive_demo_progress'), '0', '浏览学习中心不得新增演示进度');
      pass('真实知识树和演示接口驱动学习中心，浏览不写入学习记录');
      await page.getByRole('button', { name: '数据结构', exact: true }).click();
      await page.getByRole('heading', { name: '数组中的插入', exact: true }).waitFor();
      await page.getByRole('link', { name: '打开互动演示' }).click();
      await page.waitForURL('**/demos/array-insertion');
      await page.getByLabel('变大').check();
      await page.getByRole('button', { name: '确认预测，开始探索' }).click();
      const slider = page.getByLabel('插入索引');
      await slider.fill('0');
      await page.locator('.energy-readout').getByText('4 个', { exact: true }).waitFor();
      await slider.fill('4');
      await page.locator('.energy-readout').getByText('0 个', { exact: true }).waitFor();
      await page.getByText('进度已保存').waitFor();
      await page.reload();
      await page.locator('.energy-readout').getByText('0 个', { exact: true }).waitFor();
      await slider.fill('1');
      await page.getByText('准备在索引 1 插入 X，末尾已有空位。').waitFor();
      await page.getByRole('button', { name: '下一步' }).click();
      await page.getByText('将 D 从索引 3 复制到索引 4。').waitFor();
      await page.getByText('当前执行：第 2 行').waitFor();
      await page.getByRole('button', { name: '上一步' }).click();
      await page.getByText('步骤 1 / 5').waitFor();
      for (let i = 0; i < 4; i++) await page.getByRole('button', { name: '下一步' }).click();
      await page.getByText('将 X 写入索引 1，插入完成。').waitFor();
      await page.getByText('当前执行：第 4 行').waitFor();
      await page.getByRole('button', { name: '重置步骤' }).click();
      await page.getByText('步骤 1 / 5').waitFor();
      await slider.fill('4');
      await page.getByText('步骤 1 / 2').waitFor();
      await page.getByText('进度已保存').waitFor();
      await page.getByLabel('3 个', { exact: true }).check();
      await page.getByRole('button', { name: '检查答案' }).click();
      await page.getByText('原索引 1、2、3 的三个元素向右移动，腾出索引 1。这里假设已有足够容量。').waitFor();
      await page.setViewportSize({ width: 320, height: 800 });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, '手机宽度不应横向溢出');
      await slider.focus();
      await page.keyboard.press('ArrowLeft');
      await page.locator('.energy-readout').getByText('1 个', { exact: true }).waitFor();
      assert.equal(sql('SELECT COUNT(*) FROM learning_record'), before, '演示不应修改学习记录');
      pass('数组插入演示：边界、保存恢复、练习和学习记录隔离');
    } finally { await browser.close(); }
  }
  await call(base, '/demos', { code: 401 });
  const courses = await call(base, '/demos', { token: a });
  const course = await call(base, '/demos/gravity-energy', { token: a });
  assert(courses.some(item => item.slug === 'gravity-energy'));
  assert(!JSON.stringify(course).includes('correct'));
  assert(!JSON.stringify(course).includes('explanation'));
  const empty = await call(base, '/demos/gravity-energy/progress', { token: a });
  assert.equal(empty.revision, 0);
  assert.equal(empty.state, null);
  pass('双用户认证、课程读取与答案不泄露');

  const initial = { contentVersion: '1.0.0', stateVersion: 1, revision: 0,
    state: { prediction: 'increase', predictionConfirmed: true, heightM: 1, activeAttemptRequestId: null } };
  const simultaneous = await Promise.all([1, 2].map(async heightM => {
    const response = await fetch(`${base}/demos/gravity-energy/progress`, { method: 'PUT', headers: { Authorization: `Bearer ${a}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...initial, state: { ...initial.state, heightM } }) });
    return (await response.json()).code;
  }));
  assert.deepEqual(simultaneous.sort((x,y) => x-y), [200,409]);
  const afterFirst = await call(base, '/demos/gravity-energy/progress', { token: a });
  assert.equal(afterFirst.revision, 1);
  await call(base, '/demos/gravity-energy/progress', { method: 'PUT', token: a, body: initial, code: 409 });
  const other = await call(base, '/demos/gravity-energy/progress', { token: b });
  assert.equal(other.revision, 0);
  assert.equal(other.state, null);
  const simultaneousUpdates = await Promise.all([3, 4].map(async heightM => {
    const response = await fetch(`${base}/demos/gravity-energy/progress`, { method: 'PUT', headers: { Authorization: `Bearer ${a}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...initial, revision: 1, state: { ...initial.state, heightM } }) });
    return (await response.json()).code;
  }));
  assert.deepEqual(simultaneousUpdates.sort((x,y) => x-y), [200,409]);
  const updated = await call(base, '/demos/gravity-energy/progress', { token: a });
  assert.equal(updated.revision, 2);
  assert([3,4].includes(updated.state.heightM));
  pass('并发首写、并发更新、版本冲突和用户隔离');

  const id = randomUUID();
  const payload = { contentVersion: '1.0.0', questionId: 'height-3m', answer: '29.4', requestId: id };
  const results = await Promise.all([1,2].map(() => call(base, '/demos/gravity-energy/attempts', { method: 'POST', token: a, body: payload })));
  assert.deepEqual(results[0], results[1]);
  assert.equal(results[0].correct, true);
  await call(base, '/demos/gravity-energy/attempts', { method: 'POST', token: a, body: { ...payload, answer: '9.8' }, code: 409 });
  assert.equal(sql(`SELECT COUNT(*) FROM interactive_demo_attempt WHERE request_id='${id}'`), '1');
  const withAttempt = { ...updated.state, activeAttemptRequestId: id };
  await call(base, '/demos/gravity-energy/progress', { method: 'PUT', token: a, body: { ...initial, revision: updated.revision, state: withAttempt } });
  const restored = await call(base, '/demos/gravity-energy/progress', { token: a });
  assert.equal(restored.state.activeAttemptRequestId, id);
  assert.equal(restored.lastAttempt.requestId, id);
  assert.equal((await call(base, '/demos/gravity-energy/progress', { token: b })).lastAttempt, null);
  await call(base, '/demos/gravity-energy/progress', { method: 'PUT', token: b,
    body: { ...initial, state: { ...initial.state, activeAttemptRequestId: id } }, code: 400 });
  pass('作答并发幂等、冲突和刷新恢复');

  const mathCourse = await call(base, '/demos/linear-function', { token: a });
  assert.equal(mathCourse.subject, 'math');
  assert.equal(mathCourse.template, 'linear-function');
  assert(!JSON.stringify(mathCourse).includes('correct'));
  assert(!JSON.stringify(mathCourse).includes('explanation'));
  assert(courses.some(item => item.slug === 'linear-function'));
  assert.equal((await call(base, '/demos?subject=math', { token: a })).length, 1);
  const mathInitial = { contentVersion: '1.0.0', stateVersion: 1, revision: 0,
    state: { prediction: 'increase', predictionConfirmed: true, k: 2, b: -1, activeAttemptRequestId: null } };
  const mathFirst = await call(base, '/demos/linear-function/progress', { method: 'PUT', token: a, body: mathInitial });
  assert.equal(mathFirst.revision, 1);
  assert.deepEqual(mathFirst.state, mathInitial.state);
  assert.equal((await call(base, '/demos/linear-function/progress', { token: b })).state, null);
  const badState = { ...mathInitial, revision: 1, state: { ...mathInitial.state, k: 4 } };
  await call(base, '/demos/linear-function/progress', { method: 'PUT', token: a, body: badState, code: 400 });
  await call(base, '/demos/linear-function/progress', { method: 'PUT', token: a,
    body: { ...mathInitial, revision: 1, state: { ...mathInitial.state, activeAttemptRequestId: id } }, code: 400 });
  const mathId = randomUUID();
  const mathPayload = { contentVersion: '1.0.0', questionId: 'linear-evaluate', answer: '5', requestId: mathId };
  const mathAttempt = await call(base, '/demos/linear-function/attempts', { method: 'POST', token: a, body: mathPayload });
  assert.equal(mathAttempt.correct, true);
  assert.deepEqual(await call(base, '/demos/linear-function/attempts', { method: 'POST', token: a, body: mathPayload }), mathAttempt);
  await call(base, '/demos/linear-function/attempts', { method: 'POST', token: a, body: { ...mathPayload, answer: '3' }, code: 409 });
  await call(base, '/demos/gravity-energy/attempts', { method: 'POST', token: a, body: { ...payload, requestId: mathId }, code: 409 });
  await call(base, '/demos/linear-function/progress', { method: 'PUT', token: a,
    body: { ...mathInitial, revision: 1, state: { ...mathInitial.state, activeAttemptRequestId: mathId } } });
  const restoredMath = await call(base, '/demos/linear-function/progress', { token: a });
  assert.equal(restoredMath.state.k, 2);
  assert.equal(restoredMath.state.b, -1);
  assert.equal(restoredMath.lastAttempt.requestId, mathId);
  const stillGravity = await call(base, '/demos/gravity-energy/progress', { token: a });
  assert.equal(stillGravity.revision, restored.revision);
  assert.deepEqual(stillGravity.state, restored.state);
  assert.equal(stillGravity.lastAttempt.requestId, id);
  pass('数学课程的参数校验、作答恢复与重力课程及用户隔离');

  // 模拟历史版本采用了完全不同的状态结构：不解析、不覆盖旧记录。
  sql("UPDATE interactive_demo_progress SET content_version='0.9.0', state_version=0, state_json=JSON_OBJECT('oldFormat', TRUE) WHERE demo_slug='gravity-energy' AND user_id=(SELECT id FROM user WHERE username='demo_verify_a')");
  await call(base, '/demos/gravity-energy/progress', { token: a, code: 409 });
  await call(base, '/demos/gravity-energy/progress', { method: 'PUT', token: a, body: initial, code: 409 });
  assert.equal(sql("SELECT COUNT(*) FROM interactive_demo_progress WHERE content_version='0.9.0' AND JSON_EXTRACT(state_json, '$.oldFormat') = TRUE"), '1');
  pass('旧版本状态保留并返回版本冲突');

  await stop();
  base = await start(false);
  const disabledUser = (await call(base, '/auth/login', { method: 'POST', body: { username: 'demo_verify_a', password: passphrase } })).token;
  assert.equal((await call(base, '/public/config')).demoEnabled, false);
  await call(base, '/demos', { token: disabledUser, code: 403 });
  await call(base, '/demos/gravity-energy/progress', { token: disabledUser, code: 403 });
  pass('服务端关闭时拒绝访问');
  if (process.env.DISCOVER_BASE_URL) {
    const require = createRequire(import.meta.url);
    const { chromium } = require(require.resolve('playwright', { paths: [path.join(backend, 'target/browser-tools')] }));
    const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
    try {
      const page = await browser.newPage();
      await page.addInitScript(token => localStorage.setItem('ai_tutor_token', token), disabledUser);
      const demoRequests = [];
      await page.route('**/api/**', async route => {
        const request = route.request();
        const url = new URL(request.url());
        if (!url.pathname.startsWith('/api/')) return route.continue();
        if (url.pathname.startsWith('/api/demos')) demoRequests.push(url.pathname);
        if (url.pathname === '/api/profile' || url.pathname === '/api/conversations') {
          return route.fulfill({ json: { code: 200, data: url.pathname.endsWith('profile') ? null : [] } });
        }
        return route.fulfill({ response: await route.fetch({ url: base + url.pathname.slice(4) + url.search }) });
      });
      await page.goto(`${process.env.DISCOVER_BASE_URL}/discover`);
      await page.getByRole('heading', { name: '基础语法', exact: true }).waitFor();
      assert.equal(await page.getByRole('heading', { name: '互动演示', exact: true }).count(), 0);
      assert.equal(await page.getByRole('link', { name: '打开互动演示' }).count(), 0);
      assert.deepEqual(demoRequests, [], '关闭开关时不应请求演示目录');
      pass('真实配置关闭时学习中心隐藏演示且不请求演示目录');
    } finally { await browser.close(); }
  }
} finally {
  await stop();
  if (created) {
    assert(/^ai_tutor_demo_verify_[0-9]+_[a-f0-9]{8}$/.test(schema));
    sql(`DROP DATABASE ${schema}`, false);
    console.log('隔离测试库已清理');
  }
}
