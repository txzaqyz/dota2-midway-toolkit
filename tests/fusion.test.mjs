import assert from 'node:assert/strict'
import test from 'node:test'
import { createDisplayGraph } from '../src/graph.ts'
import * as layout from '../src/layout.ts'
import { craftStage } from '../src/catalog.ts'
import { graph as catalog } from '../src/midway-view.ts'
import { purchases, emptyProgress } from '../src/purchase.ts'
import { fusionSlopes, toBezierPath } from '../src/edge-path.ts'
import data from '../src/equipment.json' with { type: 'json' }
import midway from '../src/midway.json' with { type: 'json' }

const items = Object.fromEntries(['ore', 'ring', 'gem', 'staff', 'a', 'b', 'alone'].map((name, id) =>
  [name, { name, label: name, id, scroll: false }]))
const graph = createDisplayGraph(items, {
  staff: [[{ item: 'ore', count: 2 }, { item: 'ring', count: 1 }],
    [{ item: 'ore', count: 3 }, { item: 'gem', count: 1 }]],
  a: [[{ item: 'staff', count: 1 }]],
  b: [[{ item: 'staff', count: 1 }]],
})
const routes = [{ name: 'a' }, { name: 'b', choices: new Map([['staff', 1]]) }, { name: 'alone' }]

function checkLayout({ nodes, edges }) {
  const positions = new Map(nodes.map(({ id, position }) => [id, position]))
  assert.equal(nodes.length, positions.size)
  assert.equal(edges.length, new Set(edges.map(({ id }) => id)).size)
  for (const [i, { position: p }] of nodes.entries()) {
    assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y))
    for (const { position: q, height } of nodes.slice(i + 1)) {
      assert.ok(Math.abs(p.x - q.x) >= layout.nodeWidth || p.y >= q.y + height || q.y >= p.y + nodes[i].height)
    }
  }
  for (const { source, target, data } of edges) {
    assert.ok(positions.get(source).y > positions.get(target).y)
    assert.match(toBezierPath(data.points), /^M .* C /)
    assert.ok(data.points.every(({ x, y }) => Number.isFinite(x) && Number.isFinite(y)))
    for (let i = 0; i < data.points.length - 1; i += 3) {
      const start = data.points[i]
      const end = data.points[i + 3]
      assert.ok(start.y > end.y)
      for (const { position: { x, y }, height } of nodes) {
        // 跨越节点行时曲线必须走独立通道。
        if (end.y >= y + height || start.y <= y) continue
        // 三次贝塞尔在控制点的凸包内，整段均须处于节点同一侧。
        const segment = data.points.slice(i, i + 4)
        assert.ok(segment.every((p) => p.x < x) || segment.every((p) => p.x > x + layout.nodeWidth))
      }
    }
  }
}

test('共享节点和边按来源保留配方、数量与独立颜色，高亮时只显示该路线的用量', async () => {
  const result = await layout.getFusionLayout(graph, routes)
  checkLayout(result)
  assert.equal(result.nodes.length, 7)
  assert.equal(result.edges.length, 5)
  const edge = result.edges.find(({ id }) => id === 'ore:staff')
  assert.deepEqual(edge.data.uses.map(({ owner, variant, count }) => [owner.name, variant, count]),
    [['a', 0, 2], ['b', 1, 3]])
  assert.equal(new Set(result.owners.map(({ color }) => color)).size, 3)
  const ore = result.nodes.find(({ id }) => id === 'ore')
  assert.deepEqual(ore.data.quantities, [2, 3])
  const focus = layout.focusFusion(result, 'b')
  assert.deepEqual(focus.nodes.find(({ id }) => id === 'ore').data.quantities, [3])
  assert.ok(focus.nodes.find(({ id }) => id === 'ring').data.dim)
  assert.ok(focus.edges.find(({ id }) => id === 'ring:staff').data.dim)
  assert.equal(focus.edges.find(({ id }) => id === 'ore:staff').data.uses.length, 1)
  assert.deepEqual(ore.data.quantities, [2, 3])
})

test('无阻挡时分层采样与完整竖切线贝塞尔的坐标和斜率一致', () => {
  const stops = [300, 210, 158, 95, 43, 0].map(y => ({ x: y === 0 ? 200 : 0, y }))
  const slopes = fusionSlopes(stops, [[-10, 210], [-10, 210]])
  for (const [i, { x, y }] of stops.entries()) {
    const t = 1 - y / 300
    assert.ok(Math.abs(x - 200 * t * t * (3 - 2 * t)) < 1e-8)
    assert.ok(Math.abs(slopes[i] - 4 * t * (1 - t)) < 1e-8)
  }
})

test('叶子查成品，非叶子查材料，遍历不经共享节点串入其他配方', async () => {
  const result = await layout.getFusionLayout(graph, routes)
  const view = layout.highlightFusionNodes(result, new Set(['ring']))
  assert.deepEqual(view.nodes.filter(n => !n.data.dim).map(n => n.id).sort(), ['a', 'ring', 'staff'])
  assert.deepEqual(view.edges.filter(e => !e.data.dim).map(e => e.id).sort(), ['ring:staff', 'staff:a'])
  const lit = id => layout.highlightFusionNodes(result, new Set([id])).edges.filter(e => !e.data.dim).map(e => e.id).sort()
  assert.deepEqual(lit('staff'), ['gem:staff', 'ore:staff', 'ring:staff'])
  assert.deepEqual(lit('a'), ['ore:staff', 'ring:staff', 'staff:a'])
  assert.deepEqual(lit('b'), ['gem:staff', 'ore:staff', 'staff:b'])
  assert.deepEqual(lit('alone'), [])
  assert.deepEqual(lit('ore'), ['ore:staff', 'staff:a', 'staff:b'])
  assert.ok(result.nodes.every(n => !n.data.dim))
})

test('多选按各自方向合并，取消后保留共享边，不串入互斥路线', async () => {
  const result = await layout.getFusionLayout(graph, routes)
  const view = (...ids) => layout.highlightFusionNodes(result, new Set(ids))
  const lit = (...ids) => view(...ids).edges.filter(e => !e.data.dim).map(e => e.id).sort()
  assert.deepEqual(lit('ring','b'), ['gem:staff','ore:staff','ring:staff','staff:a','staff:b'])
  assert.deepEqual(lit('a','ring'), ['ore:staff','ring:staff','staff:a'])
  assert.deepEqual(lit('ring'), ['ring:staff','staff:a'])
  assert.deepEqual(lit('a','b'), ['gem:staff','ore:staff','ring:staff','staff:a','staff:b'])
  assert.deepEqual(lit('b'), ['gem:staff','ore:staff','staff:b'])
  assert.deepEqual(view('a','ring').nodes.filter(n => n.data.inspected).map(n => n.id).sort(), ['a','ring'])
  assert.equal(view(), result)
})

test('从下游推导实际使用的备选配方，重复关系不累加用量', async () => {
  const result = await layout.getFusionLayout(graph, [{ name: 'gem' }, routes[1]])
  const edge = result.edges.find(({ id }) => id === 'gem:staff')
  assert.deepEqual(edge.data.uses.map(({ variant, count }) => [variant, count]), [[1, 1], [1, 1]])
  assert.ok(!result.nodes.some(({ id }) => id === 'ring'))
  assert.ok(result.nodes.some(({ id }) => id === 'a'))
  const highlighted = layout.focusFusion(result, 'gem')
  const sharedTarget = highlighted.nodes.find(({ id }) => id === 'b')
  assert.equal(sharedTarget.data.target, undefined)
  assert.equal(sharedTarget.data.owners[0].name, 'gem')
  checkLayout(result)
})

test('不连通的配方各自围绕材料中心排列', async () => {
  const independent = createDisplayGraph(items, {
    a: [[{ item: 'ring', count: 1 }, { item: 'gem', count: 1 }, { item: 'ore', count: 1 }]],
    b: [[{ item: 'staff', count: 1 }, { item: 'alone', count: 1 }]],
  })
  const result = await layout.getFusionLayout(independent, [{ name: 'a' }, { name: 'b' }])
  checkLayout(result)
  const x = (name) => result.nodes.find(({ id }) => id === name).position.x
  assert.ok(Math.abs(x('a') - (x('ring') + x('gem') + x('ore')) / 3) < 10)
  assert.ok(Math.abs(x('b') - (x('staff') + x('alone')) / 2) < 10)
})

test('五目标融合的虚无宝石只列直接成品，分流跨层边，聚焦时按路线过滤', async () => {
  const all = createDisplayGraph({ ...data.items, ...midway.items }, { ...data.recipes, ...midway.recipes })
  const targets = ['octarine_core', 'dc_spell_prism', 'dc_force_boots', 'wind_waker', 'dc_trident']
    .map((key) => ({ name: 'item_' + key }))
  const result = await layout.getFusionLayout(all, targets)
  checkLayout(result)
  const stone = (view) => view.nodes.find(({ id }) => id === 'item_void_stone').data
  assert.deepEqual(stone(result).parents.map(({ name }) => name).sort(),
    ['item_aether_lens', 'item_cyclone', 'item_pers'])
  assert.equal(stone(result).owners.length, 3)
  const focused = layout.focusFusion(result, 'item_wind_waker')
  assert.deepEqual(stone(focused).parents.map(({ name }) => name), ['item_cyclone'])
  assert.equal(stone(result).parents.length, 3)
  const lanes = result.edges.filter(({ data }) => data.points.length > 4)
    .map(({ data }) => data.points[3].x).sort((a, b) => a - b)
  assert.ok(lanes.length > 5)
  assert.ok(lanes.slice(1).every((x, i) => x - lanes[i] >= 19))
  for (const { data: { points } } of result.edges) {
    for (let i = 3; i < points.length - 1; i += 3) {
      const [a, b, c] = points.slice(i - 1, i + 2)
      assert.ok(Math.abs((b.x - a.x) / (a.y - b.y) - (c.x - b.x) / (b.y - c.y)) < 1e-6)
    }
  }
  const boosters = result.edges.filter(e => e.target === 'item_soul_booster')
    .map(e => e.data.points).sort((a,b) => a[0].x - b[0].x)
  assert.equal(boosters.length, 3)
  for (const [i, points] of boosters.entries()) {
    assert.ok(points.slice(3, 7).some(p => p.x !== points[3].x))
    if (i) assert.ok(points.every((p, j) => p.x > boosters[i - 1][j].x))
  }
})

test('融合图购买折叠沿用完整布局，保持阶段、顺序、通道和操作锚点', async () => {
  const targets = ['item_octarine_core', 'item_dc_spell_prism', 'item_wind_waker', 'item_arcane_boots', 'item_dc_trident']
    .map(name => ({name}))
  const full = await layout.getFusionLayout(catalog, targets)
  const original = new Map(full.nodes.map(n => [n.id, { ...n.position }]))
  const plan = progress => purchases(catalog, targets, progress, () => 0)
  const project = async progress => {
    const view = await layout.getFusionLayout(catalog, targets, JSON.parse(plan(progress).visibility), full)
    checkLayout(view)
    for (const n of view.nodes) {
      const p = original.get(n.id)
      assert.equal(n.data.stage, craftStage(catalog, n.id, 'midway'))
      assert.equal(n.position.y, p.y)
      if (n.data.target || n.data.stage !== 'base') assert.equal(n.position.x, p.x)
      assert.ok(Math.abs(n.position.x - p.x) <= layout.nodeWidth * .35 + 1e-6)
      for (const other of view.nodes) {
        if (other.position.y === p.y && original.get(other.id).x < p.x) assert.ok(other.position.x < n.position.x)
      }
    }
    return view
  }
  const first = plan(emptyProgress()).change('item_octarine_core', 1)
  const folded = await project(first)
  assert.ok(folded.nodes.length < full.nodes.length)
  const second = plan(first).change('item_dc_trident', 1)
  await project(second)
  await project({ ...second, hide: true })
  const restored = await project({ ...second, expanded: new Set(targets.map(t => t.name)) })
  assert.deepEqual(restored.nodes.map(n => n.position), [...original.values()])
  const hidden = await project({ ...plan(emptyProgress()).change('item_vitality_booster', 1), hide: true })
  const shifted = hidden.nodes.filter(n => n.position.x !== original.get(n.id).x)
  assert.ok(shifted.length > 0)
  for (const n of shifted) {
    const edge = hidden.edges.find(e => e.source === n.id)
    const before = full.edges.find(e => e.id === edge.id)
    assert.ok(Math.abs((edge.data.points[0].x - before.data.points[0].x) - (n.position.x - original.get(n.id).x)) < 1e-6)
  }
  assert.deepEqual(full.nodes.map(n => n.position), [...original.values()])
})

test('全图鉴融合保持材料方向、节点唯一及无重叠', async () => {
  const all = createDisplayGraph({ ...data.items, ...midway.items }, { ...data.recipes, ...midway.recipes })
  const result = await layout.getFusionLayout(all, [...all.items.keys()].map((name) => ({ name })))
  assert.equal(result.nodes.length, all.items.size)
  assert.equal(new Set(result.owners.map(({ color }) => color)).size, all.items.size)
  for (const node of result.nodes) {
    const direct = result.edges.filter(({ source }) => source === node.id).map(({ target }) => target)
    const base = !result.edges.some(({ target }) => target === node.id)
    const expected = base && direct.length > 1 ? direct : []
    assert.deepEqual(node.data.parents?.map(({ name }) => name).sort() ?? [], expected.sort(), node.id)
    assert.equal(node.height > layout.nodeHeight, expected.length > 0)
  }
  for (const owner of result.owners) {
    const visible = result.edges.filter(({ data }) => data.uses.some((use) => use.owner === owner))
    const expected = all.outgoing.get(owner.name)
    for (const edge of expected) assert.ok(visible.some(({ id }) => id === edge.id))
    for (const { data, source, target } of visible) {
      const { variant, count } = data.uses.find((use) => use.owner === owner)
      assert.ok(all.recipes[target][variant].some((entry) => entry.item === source && entry.count === count))
    }
  }
  checkLayout(result)
})
