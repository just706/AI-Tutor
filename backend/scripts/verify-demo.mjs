// 使用独立本机 MySQL 测试库和随机端口验证互动演示；不会调用外部模型。
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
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
} finally {
  await stop();
  if (created) {
    assert(/^ai_tutor_demo_verify_[0-9]+_[a-f0-9]{8}$/.test(schema));
    sql(`DROP DATABASE ${schema}`, false);
    console.log('隔离测试库已清理');
  }
}
