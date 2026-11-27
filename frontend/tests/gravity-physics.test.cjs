const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const ts = require('typescript')

const source = fs.readFileSync(path.join(__dirname, '../src/features/demos/scenes/gravity-energy/physics.ts'), 'utf8')
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText
const physics = {}
vm.runInNewContext(code, { exports: physics, Number, Math })

test('gravitational energy uses the stated mass, gravity and height', () => {
  assert.equal(physics.energyJoules(0), 0)
  assert.equal(physics.energyJoules(2), 19.6)
  assert.equal(physics.energyJoules(5), 49)
})

test('out-of-range and invalid heights cannot create misleading energy readings', () => {
  assert.equal(physics.energyJoules(-1), 0)
  assert.equal(physics.energyJoules(7), 49)
  assert.equal(physics.energyJoules(NaN), 0)
  assert.equal(physics.energyJoules(Infinity), 0)
})
