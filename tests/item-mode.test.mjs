import assert from 'node:assert/strict'
import test from 'node:test'
import { formatItemPrice, itemDetailViews, itemModeViews, itemPriceRows, withMidwayProfiles } from '../src/item-mode.ts'
import { createDisplayGraph, enhancementSlotLabel } from '../src/graph.ts'
import { createCatalogIndex, filterCatalog } from '../src/catalog.ts'
import { loadEquipmentSnapshots } from '../src/equipment-snapshots.ts'
import ordinary from '../src/equipment.json' with { type: 'json' }
import midway from '../src/midway.json' with { type: 'json' }
import metadata from '../src/midway-catalog.json' with { type: 'json' }

const shared = {
  name: 'item_shared',
  scroll: false,
  details: { cost: 2500, stats: [{ label: '攻击力', value: '+10' }] },
  midway: { details: { cost: 3925, stats: [{ label: '攻击力', value: '+15' }] }, enhancementSlotCount: 3 },
}

test('the same equipment resolves attributes, price and slots for the chosen mode', () => {
  const [original] = itemModeViews(shared, ['original'])
  const [midway] = itemModeViews(shared, ['midway'])
  assert.equal(original.details.cost, 2500)
  assert.equal(original.details.stats[0].value, '+10')
  assert.equal(enhancementSlotLabel(original), undefined)
  assert.equal(midway.details.cost, 3925)
  assert.equal(midway.details.stats[0].value, '+15')
  assert.equal(enhancementSlotLabel(midway), '×3')
  assert.deepEqual(itemModeViews(shared, ['midway', 'original']), [original, midway])
})

test('identical details need only one content section even with different prices', () => {
  const sameDetails = { ...shared, midway: { ...shared.midway, details: { ...shared.details, cost: 3925 } } }
  const modes = ['original', 'midway']
  assert.equal(itemDetailViews(itemModeViews(sameDetails, modes)).length, 1)
  assert.equal(itemDetailViews(itemModeViews(shared, modes)).length, 2)
})

test('prices use thousands separators and preserve unknown values', () => {
  assert.equal(formatItemPrice(3925), '3,925')
  assert.equal(formatItemPrice(undefined), undefined)
  assert.equal(formatItemPrice(null), undefined)
  assert.equal(formatItemPrice(0), '0')
  assert.deepEqual(itemPriceRows(itemModeViews(shared, ['original', 'midway'])), [
    { mode: 'original', price: '2,500' }, { mode: 'midway', price: '3,925' },
  ])
  assert.deepEqual(itemPriceRows(itemModeViews(shared, ['midway'])), [{ mode: undefined, price: '3,925' }])
  const unknown = { ...shared, midway: { enhancementSlotCount: null } }
  assert.equal(itemModeViews(unknown, ['midway'])[0].details, undefined)
  assert.equal(enhancementSlotLabel(itemModeViews(unknown, ['midway'])[0]), '未确认')
  const none = { ...shared, midway: { enhancementSlotCount: 0 } }
  assert.equal(enhancementSlotLabel(itemModeViews(none, ['midway'])[0]), undefined)
})

test('the verified Midway profiles cover the hero pools without duplicate catalog equipment', () => {
  const items = withMidwayProfiles({ ...ordinary.items, ...midway.items }, metadata.details, metadata.enhancementSlotCount)
  const graph = createDisplayGraph(items, { ...ordinary.recipes, ...midway.recipes })
  const catalog = createCatalogIndex(graph, [...graph.items.values()])
  const filters = { modes: ['midway'], stages: [], uses: [] }
  const inMode = filterCatalog(catalog, filters)
  const itemNames = new Set(inMode.map(({ name }) => name))
  assert.equal(itemNames.size, inMode.length)
  assert.equal(inMode.length, 186)
  assert.equal(filterCatalog(catalog, { ...filters, modes: ['original'] }).length, 177)
  assert.equal(filterCatalog(catalog, { ...filters, modes: ['original', 'midway'] }).length, 217)
  for (const name of metadata.heroes.flatMap(({ items: pool }) => pool)) {
    if (graph.items.has(name)) assert.ok(itemNames.has(name), name)
  }
  const [originalRadiance, midwayRadiance] = itemModeViews(items.item_radiance, ['original', 'midway'])
  assert.notDeepEqual(originalRadiance.details, midwayRadiance.details)
  assert.equal(enhancementSlotLabel(itemModeViews(items.item_butterfly, ['midway'])[0]), '×3')
  assert.equal(formatItemPrice(itemModeViews(items.item_dc_minotaur_horn, ['midway'])[0].details.cost), '3,925')
})

test('the site discards mismatched mode recipes and never applies a stale mode supplement', () => {
  const patch = loadEquipmentSnapshots(ordinary, midway, metadata)
  assert.equal(patch.midwayHeroes.length, 31)
  assert.ok(patch.graph.items.get('item_radiance').midway)
  for (const incompatible of [{ build: '7016' }, { sourceRevision: 'older' }, { patch: '7.42' }]) {
    const stale = loadEquipmentSnapshots(ordinary, midway, { ...metadata, ...incompatible })
    assert.deepEqual(stale.midwayHeroes, [])
    assert.ok(stale.graph.recipes.item_dc_apex)
    assert.equal(stale.graph.items.get('item_radiance').midway, undefined)
    assert.equal(enhancementSlotLabel(stale.graph.items.get('item_dc_apex')), '未确认')
  }
  const staleRecipes = loadEquipmentSnapshots(ordinary, { ...midway, meta: { ...midway.meta, build: '7010' } }, metadata)
  assert.equal(staleRecipes.graph.items.has('item_dc_apex'), false)
  assert.deepEqual(staleRecipes.midwayHeroes, [])
})
