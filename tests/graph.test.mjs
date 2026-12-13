import assert from 'node:assert/strict'
import test from 'node:test'
import { createDisplayGraph, createGraph, traceItem } from '../src/graph.ts'
import { getLayout } from '../src/layout.ts'

const items = Object.fromEntries(
  ['ore', 'ring', 'gem', 'staff', 'relic', 'crown', 'other'].map((name, id) => [
    name, { id, name, label: name, icon: name, scroll: false },
  ]),
)
const graph = createGraph(items, {
  ring: [[{ item: 'ore', count: 2 }]],
  gem: [[{ item: 'ore', count: 1 }]],
  staff: [[{ item: 'ring', count: 1 }, { item: 'gem', count: 1 }]],
  relic: [[{ item: 'staff', count: 1 }], [{ item: 'other', count: 1 }]],
  crown: [[{ item: 'ring', count: 1 }]],
})

test('shared components use one node and repeated ingredients use one edge', () => {
  assert.equal(graph.items.size, 7)
  assert.equal(graph.edges.length, 7)
  assert.deepEqual(graph.edges.find((edge) => edge.id === 'ore:ring')?.counts, [2])
})

test('highlight traverses upstream and downstream independently', () => {
  const focus = traceItem(graph, 'ring')
  assert.deepEqual(new Set(focus.upstream), new Set(['ore']))
  assert.deepEqual(new Set(focus.downstream), new Set(['staff', 'relic', 'crown']))
  assert.deepEqual(new Set(focus.edges), new Set(['ore:ring', 'ring:staff', 'staff:relic', 'ring:crown']))
})

test('all alternate recipes are reachable from the result', () => {
  assert.deepEqual(new Set(traceItem(graph, 'relic').upstream), new Set(['staff', 'ring', 'gem', 'ore', 'other']))
})

test('choosing a nested recipe hides its other materials and uses only the chosen quantity', () => {
  const alternatives = createGraph(items, {
    relic: [[{ item: 'staff', count: 1 }]],
    staff: [[{ item: 'ring', count: 1 }, { item: 'gem', count: 1 }], [{ item: 'gem', count: 2 }]],
    gem: [[{ item: 'ore', count: 1 }]],
  })
  const trace = traceItem(alternatives, 'relic', new Map([['staff', 1]]))
  assert.deepEqual([...trace.upstream], ['staff', 'gem', 'ore'])
  assert.deepEqual([...trace.edges], ['staff:relic', 'gem:staff', 'ore:gem'])
  assert.equal(trace.activeRecipes.staff[0][0].count, 2)
  assert.deepEqual(alternatives.edges.find(({ id }) => id === 'gem:staff').counts, [1, 2])
})

test('a material can reach upgrades that use it only in a later recipe', () => {
  const trace = traceItem(graph, 'other', new Map())
  assert.deepEqual([...trace.downstream], ['relic'])
  assert.deepEqual(trace.activeRecipes.relic, [[{ item: 'other', count: 1 }]])
})

test('a shared material keeps one node with each recipe quantity and updates when a variant changes', async () => {
  const variants = createGraph(items, {
    staff: [[{ item: 'ring', count: 1 }, { item: 'gem', count: 1 }]],
    ring: [[{ item: 'ore', count: 3 }], [{ item: 'ore', count: 1 }]],
    gem: [[{ item: 'ore', count: 2 }]],
  })
  for (const [variant, quantities] of [[0, [2, 3]], [1, [2]]]) {
    const { nodes } = await getLayout(variants, 'staff', new Map([['ring', variant]]))
    const ore = nodes.filter(({ id }) => id === 'ore')
    assert.equal(ore.length, 1)
    assert.deepEqual(ore[0].data.quantities, quantities)
    assert.equal(nodes.find(({ id }) => id === 'ring').data.quantities, undefined)
  }
})

test('the display graph aggregates repeated materials and removes hidden scroll endpoints without mutating recipes', async () => {
  const fixtures = {
    ...items,
    scroll: { id: 999, name: 'scroll', label: '卷轴', icon: 'recipe', scroll: true },
  }
  const recipes = {
    ring: [[{ item: 'ore', count: 1 }, { item: 'scroll', count: 1 }, { item: 'ore', count: 2 }]],
  }
  const display = createDisplayGraph(fixtures, recipes)
  const { nodes, edges } = await getLayout(display, 'ring')
  assert.deepEqual(new Set(nodes.map(({ id }) => id)), new Set(['ring', 'ore']))
  assert.deepEqual(nodes.find(({ id }) => id === 'ore').data.quantities, [3])
  assert.deepEqual(edges.map(({ id, data }) => [id, data.relation.counts]), [['ore:ring', [3]]])
  assert.deepEqual(recipes.ring[0].map(({ item, count }) => [item, count]), [['ore', 1], ['scroll', 1], ['ore', 2]])
})
