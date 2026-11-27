const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const ts = require('typescript')

const source = fs.readFileSync(path.join(__dirname, '../src/api/config.ts'), 'utf8')
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
}).outputText

function loadConfig(fetchImpl) {
  const exported = {}
  vm.runInNewContext(code, { exports: exported, require: () => ({}), fetch: fetchImpl, console, Promise })
  return exported
}

function okFetch(data) {
  return async () => ({ ok: true, json: async () => ({ code: 200, data }) })
}

test('public config only exposes boolean feature flags', async () => {
  const config = loadConfig(okFetch({
    registrationEnabled: false,
    sequentialLearningEnabled: true,
    personalGraphEnabled: false,
    agentEnabled: true,
    demoEnabled: true,
    jwtSecret: 'must-not-appear'
  }))
  config.resetPublicConfigCache()

  const result = await config.fetchPublicConfig()

  assert.deepEqual(Object.keys(result).sort(), [
    'agentEnabled', 'demoEnabled', 'personalGraphEnabled', 'registrationEnabled', 'sequentialLearningEnabled'
  ])
  assert.equal(result.registrationEnabled, false)
  assert.equal(result.sequentialLearningEnabled, true)
  assert.equal(result.personalGraphEnabled, false)
  assert.equal(result.agentEnabled, true)
  assert.equal(result.demoEnabled, true)
})

test('failed public config request falls back to safe disabled defaults', async () => {
  const config = loadConfig(async () => { throw new Error('offline') })
  config.resetPublicConfigCache()

  const result = await config.fetchPublicConfig()

  assert.equal(result.registrationEnabled, false)
  assert.equal(result.sequentialLearningEnabled, false)
  assert.equal(result.personalGraphEnabled, false)
  assert.equal(result.agentEnabled, false)
  assert.equal(result.demoEnabled, false)
})

test('cached public config is reused until reset', async () => {
  let calls = 0
  const config = loadConfig(okFetch({
    registrationEnabled: true,
    sequentialLearningEnabled: true,
    personalGraphEnabled: true,
    agentEnabled: false
  }))
  config.resetPublicConfigCache()
  const fetchImpl = async () => { calls++; return { ok: true, json: async () => ({ code: 200, data: {} }) } }

  const patched = loadConfig(fetchImpl)
  await patched.fetchPublicConfig()
  await patched.fetchPublicConfig()
  assert.equal(calls, 1)
})
