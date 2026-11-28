const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const ts = require('typescript')
const source = fs.readFileSync(path.join(__dirname, '../src/features/demos/scenes/array-insertion/steps.ts'), 'utf8')
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText
const exportsObject = {}
vm.runInNewContext(code, { exports: exportsObject, Number, Array, RangeError })

test('inserting at index 1 moves D, C, B in reverse order before writing X', () => {
  const steps = exportsObject.insertionSteps(1)
  assert.deepEqual(JSON.parse(JSON.stringify(steps.map(s => s.cells))), [
    ['A', 'B', 'C', 'D', null], ['A', 'B', 'C', 'D', 'D'],
    ['A', 'B', 'C', 'C', 'D'], ['A', 'B', 'B', 'C', 'D'], ['A', 'X', 'B', 'C', 'D']
  ])
  assert.equal(steps[1].source, 3)
  assert.equal(steps[3].source, 1)
})

test('insertion at either boundary produces correct steps and rejects invalid positions', () => {
  const start = exportsObject.insertionSteps(0)
  const end = exportsObject.insertionSteps(4)
  assert.equal(start.length, 6)
  assert.deepEqual(JSON.parse(JSON.stringify(start.at(-1).cells)), ['X', 'A', 'B', 'C', 'D'])
  assert.equal(end.length, 2)
  assert.deepEqual(JSON.parse(JSON.stringify(end.at(-1).cells)), ['A', 'B', 'C', 'D', 'X'])
  for (const index of [-1, 5, 1.5, NaN]) assert.throws(() => exportsObject.insertionSteps(index))
})
