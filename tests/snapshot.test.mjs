import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { createDisplayGraph, traceItem } from '../src/graph.ts'
import { getLayout, nodeHeight, nodeWidth } from '../src/layout.ts'
import { toBezierPath } from '../src/edge-path.ts'
import { fitFocusedGraph } from '../src/graph-viewport.ts'
import { recipeLayers } from '../src/recipe-layers.ts'
import { createEquipmentSearch } from '../src/search.ts'
import data from '../src/equipment.json' with { type: 'json' }
import midway from '../src/midway.json' with { type: 'json' }
import { createCatalogIndex } from '../src/catalog.ts'

const items = { ...data.items, ...midway.items }
const recipes = { ...data.recipes, ...midway.recipes }
const graph = createDisplayGraph(items, recipes)

test('all snapshot items have unique IDs, localized names, and valid local PNGs', () => {
  const entries = [...Object.values(data.items), ...Object.values(midway.items)]
  assert.equal(new Set(entries.map(({ id }) => id)).size, entries.length)
  for (const { name, label, icon } of entries) {
    assert.ok(/[\p{Script=Han}]/u.test(label), name)
    const file = readFileSync(new URL(`../public/items/${icon}.png`, import.meta.url))
    assert.equal(file.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', name)
  }
})

test('the live Midway snapshot has cross-mode, alternative, and standalone items', () => {
  assert.deepEqual(midway.meta, { patch: data.meta.patch, build: data.meta.build, sourceRevision: data.meta.sourceRevision })
  assert.ok(midway.recipes.item_dc_devils_will[0].some(({ item }) => item === 'item_dagon_5'))
  assert.equal(midway.recipes.item_dc_trident.length, 4)
  assert.ok(midway.recipes.item_dc_vambrace.flat().some(({ item, count }) => item === 'item_bracer' && count === 2))
  assert.ok(midway.recipes.item_necronomicon_3[0].some(({ item }) => item === 'item_necronomicon_2'))
  const standalone = traceItem(graph, 'item_dc_ogre_seal_totem')
  assert.equal(standalone.edges.size, 0)
})

test('the new antique data drives search, effects, uses, series and exact recipe variants', async () => {
  const index = createCatalogIndex(graph, [...graph.items.values()])
  const find = createEquipmentSearch([...graph.items.values()])
  assert.equal(find('zhuhongchangpao')[0].name, 'item_dc_vermillion_robe')
  for (const [name, price, use, series] of [
    ['item_dc_vermillion_robe', 9425, 'support', 'item_crimson_guard'],
    ['item_dc_arcanists_armor', 8250, 'support', 'item_consecrated_wraps'],
    ['item_dc_vindicators_axe', 6250, 'physical', 'item_mask_of_madness'],
    ['item_dc_apex', 7800, 'other', 'item_dc_vambrace'],
  ]) {
    const position = index.findIndex(({ item }) => item.name === name)
    const { item, modes } = index[position]
    assert.equal(item.details.cost, price)
    assert.ok(item.details.effects[0].text.length > 12)
    assert.ok(modes[0].uses.includes(use))
    const seriesPosition = index.findIndex(({ item }) => item.name === series)
    assert.ok(position > seriesPosition && position - seriesPosition <= 3, name)
  }
  assert.equal(items.item_dc_arcanists_armor.details.effects[0].title, '主动：巨盾')
  assert.match(items.item_dc_arcanists_armor.details.effects[0].text, /425点纯粹伤害/)
  assert.equal(items.item_dc_vermillion_robe.details.effects[0].title, '主动：三昧真火')
  assert.match(items.item_dc_devils_will.details.effects[1].text, /3秒内阵亡/)
  assert.match(items.item_dc_apex.details.effects[0].title, /切换属性/)
  for (const [index, component] of ['item_reaver', 'item_mystic_staff', 'item_eagle'].entries()) {
    const target = 'item_dc_apex'
    const layout = await getLayout(graph, target, new Map([[target, index]]))
    assert.deepEqual(layout.edges.filter(({ target: id }) => id === target).map(({ source }) => source).sort(),
      [component, 'item_dc_vambrace'].sort())
  }
})

test('the display graph and search retain every equipment item and exclude both sets of scrolls', () => {
  const all = Object.values(items)
  const find = createEquipmentSearch([...graph.items.values()])
  assert.deepEqual(find('').map(({ name }) => name), all.filter(({ scroll }) => !scroll).map(({ name }) => name))
  for (const { name, label } of all.filter(({ scroll }) => scroll)) {
    assert.equal(graph.items.has(name), false)
    assert.deepEqual(find(label), [])
  }
  assert.equal(find('sanchaji')[0].name, 'item_dc_trident')
  assert.equal(find('魔杖')[0].name, 'item_magic_wand')
  for (const [target, variants] of Object.entries(recipes)) {
    assert.deepEqual(graph.recipes[target], variants.map((recipe) => recipe.filter(({ item }) => !items[item].scroll)), target)
  }
})

test('details resolve the correct values for ordinary and Midway tooltips', () => {
  const sabatons = items.item_berserkers_sabatons.details
  assert.equal(sabatons.cost, 5950)
  assert.match(sabatons.effects[0].text, /每秒失去45点生命值/)
  assert.deepEqual(sabatons.stats.find(({ label }) => label === '移动速度（近战英雄）'), {
    label: '移动速度（近战英雄）', value: '+55',
  })
  const brine = items.item_wand_of_the_brine
  assert.equal(brine.label, '苍洋魔杖')
  assert.equal(brine.quality, '古董')
  assert.match(brine.details.effects[0].title, /主动.*苍洋泡沫/)
  assert.deepEqual(brine.details.stats.find(({ label }) => label === '智力'), { label: '智力', value: '+50' })
})

test('cubic segments share an endpoint without inserting straight SVG commands', () => {
  const points = [
    { x: 0, y: 100 }, { x: 0, y: 80 }, { x: 20, y: 65 }, { x: 40, y: 50 },
    { x: 60, y: 35 }, { x: 80, y: 20 }, { x: 80, y: 0 },
  ]
  assert.equal(toBezierPath(points), 'M 0,100 C 0,80 20,65 40,50 C 60,35 80,20 80,0')
})

test('a six-step upgrade keeps its tiers and bottom equipment inputs with hidden scrolls', async () => {
  const { nodes } = await getLayout(graph, 'item_dc_devils_will')
  const levels = nodes.map(({ position }) => position.y)
  const bottom = Math.max(...levels)
  assert.equal(new Set(levels).size, 7)
  assert.ok(bottom - Math.min(...levels) + nodeHeight <= 650)
  const y = (id) => nodes.find((node) => node.id === id)?.position.y
  assert.equal(y('item_dagon_5'), nodeHeight + 40)
  assert.equal(y('item_crown'), bottom)
  assert.equal(nodes.some(({ data }) => data.item.scroll), false)
})

test('Ristul’s Devotion places each generation of ingredients on its own tier', async () => {
  const { nodes } = await getLayout(graph, 'item_ristuls_devotion')
  const positions = new Map(nodes.map(({ id, position }) => [id, position.y]))
  const parents = recipes.item_ristuls_devotion[0].map(({ item }) => positions.get(item))
  const next = recipes.item_vladmir[0].map(({ item }) => positions.get(item))
  assert.equal(new Set(parents).size, 1)
  assert.equal(new Set(next).size, 1)
  assert.equal(parents[0] - positions.get('item_ristuls_devotion'), next[0] - parents[0])
  assert.ok(next[0] > parents[0])
  const x = (id) => nodes.find((node) => node.id === id)?.position.x
  assert.equal(x('item_vladmir'), x('item_ristuls_devotion'))
})

test('shared Wind Lace routes leave on one trunk and split toward different equipment', async () => {
  const { nodes, edges } = await getLayout(graph, 'item_boots_of_bearing')
  assert.equal(nodes.filter(({ id }) => id === 'item_wind_lace').length, 1)
  const windLaceRoutes = edges.filter(({ source }) => source === 'item_wind_lace')
  assert.deepEqual(windLaceRoutes.map(({ target }) => target).sort(), ['item_ancient_janggo', 'item_tranquil_boots'])
  const [first, second] = windLaceRoutes.map(({ data }) => data.points)
  assert.deepEqual(first.slice(0, 7), second.slice(0, 7))
  assert.notEqual(first.at(-1).x, second.at(-1).x)
})

test('速度之靴的两侧展开升级分支，远行鞋连续升级保持主轴且同层间连线不交叉', async () => {
  const { nodes, edges } = await getLayout(graph, 'item_boots')
  const positions = new Map(nodes.map(({ id, position }) => [id, position]))
  const x = (name) => positions.get(name).x
  const center = x('item_boots')
  assert.equal(x('item_travel_boots'), center)
  assert.equal(x('item_travel_boots_2'), center)
  const upgrades = edges.filter(({ source }) => source === 'item_boots')
  assert.equal(upgrades.filter(({ target }) => x(target) < center).length,
    upgrades.filter(({ target }) => x(target) > center).length)
  for (const a of edges) for (const b of edges) {
    if (positions.get(a.source).y !== positions.get(b.source).y) continue
    assert.ok((x(a.source) - x(b.source)) * (x(a.target) - x(b.target)) >= 0)
  }
})

test('successive Dagon upgrades share the selected item’s vertical axis', async () => {
  const { nodes } = await getLayout(graph, 'item_dc_devils_will')
  const upgradePath = nodes.filter(({ id }) => id === 'item_dc_devils_will' || /^item_dagon(?:_\d)?$/.test(id))
  assert.equal(upgradePath.length, 6)
  assert.equal(new Set(upgradePath.map(({ position }) => position.x)).size, 1)
})

test('Giant’s Ring is centered over a fan of evenly spaced ingredients', async () => {
  const { nodes } = await getLayout(graph, 'item_dc_giants_ring')
  const parent = nodes.find(({ id }) => id === 'item_dc_giants_ring').position.x
  const ingredients = nodes.filter(({ id }) => id !== 'item_dc_giants_ring').map(({ position }) => position.x).sort((a, b) => a - b)
  assert.deepEqual(ingredients.map((x) => x - parent), [-166, 0, 166])
})

test('an ingredient with a wider subtree gets more room than adjacent standalone ingredients', async () => {
  const { nodes } = await getLayout(graph, 'item_ristuls_devotion')
  const x = (id) => nodes.find((node) => node.id === id).position.x
  const root = x('item_ristuls_devotion')
  const complex = x('item_vladmir')
  const compactGap = nodeWidth + 20
  assert.equal(complex, root)
  assert.ok(Math.abs(x('item_voodoo_mask') - complex) > compactGap)
  assert.ok(Math.abs(x('item_splintmail') - complex) > compactGap)
  const descendants = recipes.item_vladmir[0].map(({ item }) => x(item))
  assert.equal((Math.min(...descendants) + Math.max(...descendants)) / 2, complex)
})

test('each Trident recipe displays its exact direct materials', async () => {
  const target = 'item_dc_trident'
  for (const [index, expected] of [
    ['item_kaya', 'item_sange', 'item_yasha'],
    ['item_kaya_and_sange', 'item_yasha'],
    ['item_sange_and_yasha', 'item_kaya'],
    ['item_yasha_and_kaya', 'item_sange'],
  ].entries()) {
    const { nodes, edges } = await getLayout(graph, target, new Map([[target, index]]))
    assert.deepEqual(new Set(edges.filter((edge) => edge.target === target).map(({ source }) => source)), new Set(expected))
    assert.equal(new Set(nodes.filter(({ id }) => expected.includes(id)).map(({ position }) => position.y)).size, 1)
    assert.equal(nodes.length, new Set(nodes.map(({ id }) => id)).size)
  }
})

test('Ermacor boots use the independently chosen Treads and Vambrace recipes', async () => {
  const target = 'item_treads_of_ermacor'
  const { nodes, edges, recipeItems } = await getLayout(graph, target,
    new Map([['item_power_treads', 1], ['item_dc_vambrace', 2]]))
  assert.deepEqual(recipeItems, ['item_power_treads', 'item_dc_vambrace'])
  const treads = edges.filter(({ target }) => target === 'item_power_treads').map(({ source }) => source)
  assert.deepEqual(new Set(treads), new Set(['item_boots', 'item_gloves', 'item_robe']))
  const vambrace = edges.filter(({ target }) => target === 'item_dc_vambrace')
  assert.deepEqual(vambrace.map(({ source, data }) => [source, data.relation.counts]), [['item_wraith_band', [2]]])
  assert.deepEqual(nodes.find(({ id }) => id === 'item_wraith_band').data.quantities, [2])
  assert.equal(nodes.some(({ id }) => id === 'item_bracer' || id === 'item_null_talisman'), false)
})

test('fitting an asymmetric graph places the focus on the centerline and keeps the whole graph visible', () => {
  const frame = { minX: -360, minY: 0, maxX: 415, maxY: 400, focus: { x: 0, y: 26 } }
  const { x, y, zoom } = fitFocusedGraph(frame, 900, 650)
  assert.ok(Math.abs(x + frame.focus.x * zoom - 450) < 0.01)
  assert.ok(x + frame.minX * zoom >= 22 && x + frame.maxX * zoom <= 878)
  assert.ok(y >= 28 && y + frame.maxY * zoom <= 589)
})

test('小图在宽屏适度放大，矮画布仍为底部工具栏保留空间', () => {
  const frame = { minX: -180, minY: 0, maxX: 180, maxY: 300, focus: { x: 0, y: 25 } }
  const normal = fitFocusedGraph(frame, 800, 800)
  const wide = fitFocusedGraph(frame, 1900, 1000)
  assert.ok(wide.zoom > normal.zoom && wide.zoom <= 1.65)
  const compact = fitFocusedGraph(frame, 1900, 400)
  assert.ok(compact.y >= 28 && compact.y + frame.maxY * compact.zoom <= 400 - 61)
})

test('cross-layer routes stay clear of shared component cards', async () => {
  const { nodes, edges } = await getLayout(graph, 'item_boots_of_bearing')
  assert.ok(edges.some(({ source, data }) => source === 'item_wind_lace' && data.points.length > 4))
  for (const edge of edges) {
    const { points } = edge.data
    for (let index = 0; index < points.length - 1; index += 3) {
      const [a, b, c, d] = points.slice(index, index + 4)
      for (let sample = 1; sample < 8; sample++) {
        const t = sample / 8
        const u = 1 - t
        const x = u ** 3 * a.x + 3 * u ** 2 * t * b.x + 3 * u * t ** 2 * c.x + t ** 3 * d.x
        const y = u ** 3 * a.y + 3 * u ** 2 * t * b.y + 3 * u * t ** 2 * c.y + t ** 3 * d.y
        assert.ok(!nodes.some(({ position }) => x > position.x && x < position.x + nodeWidth
          && y > position.y && y < position.y + nodeHeight), edge.id)
      }
    }
  }
})

test('each item gets a distinct non-overlapping layout of only its recipe paths', async () => {
  for (const name of graph.items.keys()) {
    const trace = traceItem(graph, name, new Map())
    const { nodes, edges } = await getLayout(graph, name)
    const positions = new Map(nodes.map(({ id, position }) => [id, position]))
    const expectedLayers = recipeLayers(name, [name, ...trace.upstream, ...trace.downstream],
      graph.edges.filter(({ id }) => trace.edges.has(id)), trace.activeRecipes)
    assert.equal(nodes.length, positions.size, name)
    assert.deepEqual(new Set(positions.keys()), new Set([name, ...trace.upstream, ...trace.downstream]), name)
    assert.deepEqual(edges.map(({ id }) => id).sort(), [...trace.edges].sort(), name)
    assert.deepEqual(nodes.filter(({ data }) => data.focus === 'selected').map(({ id }) => id), [name])
    for (const { id, source, target, data: route } of edges) {
      assert.ok(positions.get(source).y >= positions.get(target).y + nodeHeight, id)
      assert.ok(route.points[0].y > route.points.at(-1).y, id)
      assert.match(toBezierPath(route.points) ?? '', /^M [-\d.,]+(?: C [-\d.,]+ [-\d.,]+ [-\d.,]+)+$/, id)
      assert.equal(route.points[0].y, positions.get(source).y, id)
      assert.equal(route.points.at(-1).y, positions.get(target).y + nodeHeight, id)
    }

    for (const [index, { id, position }] of nodes.entries()) {
      assert.ok(Number.isFinite(position.x) && Number.isFinite(position.y), id)
      assert.equal(position.y - positions.get(name).y, expectedLayers.get(id) * (nodeHeight + 40), `${name}: ${id} tier`)
      if (trace.upstream.has(id)) assert.ok(position.y > positions.get(name).y, id)
      if (trace.downstream.has(id)) assert.ok(position.y < positions.get(name).y, id)
      for (const { id: other, position: candidate } of nodes.slice(index + 1)) {
        const overlaps = Math.abs(position.x - candidate.x) < nodeWidth
          && Math.abs(position.y - candidate.y) < nodeHeight
        assert.equal(overlaps, false, `${name}: ${id} overlaps ${other}`)
      }
    }
  }
})
