const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const ts = require('typescript')
const source = fs.readFileSync(path.join(__dirname, '../src/features/interactive-3d/lessons/cpu-add/simulation.ts'), 'utf8')
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText
const api = {}
vm.runInNewContext(code, { exports: api, Number, RangeError })

test('ADD executes in five steps and preserves R2', () => {
  let state = api.initialState(5, 3)
  for (let i = 0; i < 3; i++) state = api.nextStep(state)
  assert.equal(state.result, null)
  state = api.nextStep(state)
  assert.equal(state.result, 8)
  state = api.nextStep(state)
  assert.equal(state.step, 5)
  assert.equal(state.r2, 3)
  assert.equal(api.nextStep(state), state)
})

test('ADD validates 8-bit operands and reports overflow', () => {
  let state = api.initialState(255, 1)
  for (let i = 0; i < 5; i++) state = api.nextStep(state)
  assert.equal(state.result, 0)
  assert.equal(state.overflow, true)
  assert.equal(api.initialState(0, 255).r2, 255)
  for (const bad of [-1, 256, 1.5, NaN, '', null]) assert.throws(() => api.initialState(bad, 0))
})
