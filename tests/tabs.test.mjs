import assert from 'node:assert/strict'
import test from 'node:test'
import { updateTabs } from '../src/tabs.ts'

const empty = { open: [] }
const select = (state, name) => updateTabs(state, { type: 'select', name })
const close = (state, name) => updateTabs(state, { type: 'close', name })
const filled = { open: ['a', 'b', 'c'], active: 'b' }

test('仅保留一个末尾融合标签，重新融合才更新目标、配方和颜色', () => {
  const single = select(empty, 'a')
  assert.deepEqual(updateTabs(single, { type: 'merge' }), single)
  const chosen = updateTabs(filled, { type: 'recipe', name: 'b', choices: new Map([['x', 2]]) })
  const merged = updateTabs(chosen, { type: 'merge' })
  assert.deepEqual(merged.open, ['a', 'b', 'c', 'fusion-1'])
  assert.equal(merged.active, 'fusion-1')
  const changed = updateTabs(merged, { type: 'recipe', name: 'b', choices: new Map([['x', 1]]) })
  const added = select(close(changed,'a'), 'd')
  assert.deepEqual(added.open, ['b','c','d','fusion-1'])
  assert.equal(added.fusion[1].choices.get('x'),2)
  const next = updateTabs(added, { type: 'merge' })
  assert.deepEqual(next.open, added.open)
  assert.deepEqual(next.fusion.map(t => t.name), ['b','c','d'])
  assert.equal(next.fusion[0].choices.get('x'), 1)
  assert.equal(next.fusion[0].colorIndex,merged.fusion[1].colorIndex)
  assert.equal(new Set(next.fusion.map(t=>t.colorIndex)).size,3)
  assert.equal(updateTabs(next, { type:'merge' }).fusion,next.fusion)
  const more = updateTabs(next,{type:'batch',names:['e','c','f','e']})
  assert.deepEqual(more.open,['b','c','d','e','f','fusion-1'])
  const one = updateTabs(close(close(next,'b'),'d'),{type:'merge'})
  assert.deepEqual(one.fusion.map(t=>t.name),['c'])
  const remaining = close(one, 'fusion-1')
  assert.equal(remaining.fusion, undefined)
  assert.equal(remaining.choices?.b, undefined)
  assert.deepEqual(updateTabs(remaining, { type: 'closeAll' }), empty)
})

test('selecting a new item adds a tab and selecting an open item keeps the original order', () => {
  const first = select(empty, 'a')
  const second = select(first, 'b')
  assert.deepEqual(second, { open: ['a', 'b'], active: 'b' })
  assert.deepEqual(select(second, 'a'), { open: ['a', 'b'], active: 'a' })
})

test('opening the catalog keeps tabs and closing a tab there keeps the catalog visible', () => {
  const browsing = updateTabs(filled, { type: 'catalog' })
  assert.deepEqual(browsing, { open: ['a', 'b', 'c'] })
  assert.deepEqual(close(browsing, 'b'), { open: ['a', 'c'] })
})

test('closing an inactive tab leaves the selected item in place', () => {
  assert.deepEqual(close(filled, 'c'), { open: ['a', 'b'], active: 'b' })
})

test('closing the active tab selects its right neighbor, then its left neighbor, then the catalog', () => {
  const right = close(filled, 'b')
  assert.deepEqual(right, { open: ['a', 'c'], active: 'c' })
  const left = close(right, 'c')
  assert.deepEqual(left, { open: ['a'], active: 'a' })
  assert.deepEqual(close(left, 'a'), empty)
})

test('batch opening reuses existing tabs and selects the first equipment in image order', () => {
  assert.deepEqual(updateTabs(filled, { type: 'batch', names: ['c', 'e', 'd', 'e'] }), {
    open: ['a', 'b', 'c', 'e', 'd'], active: 'c',
  })
  assert.deepEqual(updateTabs(filled, { type: 'batch', names: [] }), filled)
})
