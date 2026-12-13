import assert from 'node:assert/strict'
import test from 'node:test'
import { createCatalogIndex, filterCatalog } from '../src/catalog.ts'
import { createDisplayGraph } from '../src/graph.ts'
import ordinary from '../src/equipment.json' with { type: 'json' }
import midway from '../src/midway.json' with { type: 'json' }

const graph = createDisplayGraph({ ...ordinary.items, ...midway.items }, { ...ordinary.recipes, ...midway.recipes })
const catalog = createCatalogIndex(graph, [...graph.items.values()])
const entries = new Map(catalog.map((entry) => [entry.item.name, entry]))

test('classifies equipment by both direct attributes and actual skill effects', () => {
  for (const [name, uses] of [
    ['item_blink', ['movement']],
    ['item_blight_stone', ['physical']],
    ['item_wind_lace', ['movement']],
    ['item_branches', ['other']],
    ['item_butterfly', ['physical', 'survival', 'other']],
    ['item_black_king_bar', ['physical', 'survival', 'support', 'other']],
    ['item_hand_of_midas', ['physical', 'other']],
    ['item_refresher', ['physical', 'spell', 'survival']],
    ['item_dc_ogre_seal_totem', ['movement', 'physical', 'survival', 'support', 'other']],
    ['item_dc_spell_prism', ['spell', 'survival', 'other']],
  ]) assert.deepEqual(new Set(entries.get(name).modes[0].uses), new Set(uses), name)
})

test('stages follow same-mode upgrade edges and only the highest tier is final', () => {
  for (const [name, stage] of [
    ['item_boots', 'base'],
    ['item_blink', 'base'],
    ['item_magic_stick', 'base'],
    ['item_ancient_janggo', 'intermediate'],
    ['item_power_treads', 'final'],
    ['item_dagon', 'intermediate'],
    ['item_dagon_4', 'intermediate'],
    ['item_dagon_5', 'final'],
    ['item_travel_boots', 'intermediate'],
    ['item_travel_boots_2', 'final'],
    ['item_necronomicon_3', 'intermediate'],
    ['item_necronomicon_4', 'final'],
    ['item_dc_tranquil_boots', 'intermediate'],
    ['item_treads_of_ermacor', 'final'],
    ['item_dc_ogre_seal_totem', 'final'],
  ]) assert.equal(entries.get(name).modes[0].stage, stage, name)
})

test('unions multiple stages or uses within each group and intersects the groups with mode', () => {
  const selected = ['item_butterfly', 'item_broadsword', 'item_chainmail', 'item_blink', 'item_ancient_janggo', 'item_dc_paladin_sword']
  const sample = selected.map((name) => entries.get(name))
  const filters = { modes: ['original'], stages: ['final', 'base'], uses: ['physical', 'survival'] }
  assert.deepEqual(filterCatalog(sample, filters).map(({ name }) => name), selected.slice(0, 3))
  assert.deepEqual(filterCatalog(sample, { ...filters, uses: [] }).map(({ name }) => name), selected.slice(0, 4))
  assert.deepEqual(filterCatalog(sample, { ...filters, stages: [] }).map(({ name }) => name), [...selected.slice(0, 3), 'item_ancient_janggo'])
  assert.deepEqual(filterCatalog(sample, { ...filters, modes: ['midway'], uses: [], stages: [] }).map(({ name }) => name), ['item_dc_paladin_sword'])
})

test('clearing all filters shows each equipment item exactly once in its own mode', () => {
  for (const [mode, source] of [['original', ordinary.items], ['midway', midway.items]]) {
    const expected = Object.values(source).filter(({ scroll }) => !scroll).map(({ name }) => name).sort()
    const result = filterCatalog(catalog, { modes: [mode], stages: [], uses: [] }).map(({ name }) => name).sort()
    assert.deepEqual(result, expected)
  }
})

test('selecting both modes unions the libraries and deselecting both returns no equipment', () => {
  const all = { modes: ['original', 'midway'], stages: [], uses: [] }
  const separateModes = all.modes.flatMap((mode) => filterCatalog(catalog, { ...all, modes: [mode] }))
  assert.deepEqual(new Set(filterCatalog(catalog, all).map(({ name }) => name)),
    new Set(separateModes.map(({ name }) => name)))
  assert.deepEqual(filterCatalog(catalog, { ...all, modes: [] }), [])
})

test('a selected hero intersects the current mode, stages and uses with their equipment pool', () => {
  const hero = { id: 'example', label: '测试', items: ['item_blink', 'item_dc_fairy_trinket'] }
  const filters = { modes: ['original', 'midway'], stages: [], uses: [], hero }
  assert.deepEqual(new Set(filterCatalog(catalog, filters).map(({ name }) => name)), new Set(hero.items))
  assert.deepEqual(filterCatalog(catalog, { ...filters, modes: ['original'] }).map(({ name }) => name), ['item_blink'])
  assert.deepEqual(filterCatalog(catalog, { ...filters, stages: ['base'], uses: ['movement'] }).map(({ name }) => name), ['item_blink'])
})

test('related upgrades stay adjacent after mode or stage filters are applied', () => {
  const filters = { modes: ['original', 'midway'], stages: [], uses: [] }
  const all = filterCatalog(catalog, filters).map(({ name }) => name)
  const shoes = all.slice(all.indexOf('item_boots'), all.indexOf('item_blink'))
  assert.equal(shoes.length, 15)
  assert.ok(shoes.includes('item_guardian_greaves') && shoes.includes('item_treads_of_ermacor'))
  assert.deepEqual(all.slice(all.indexOf('item_blink'), all.indexOf('item_blink') + 4),
    ['item_blink', 'item_arcane_blink', 'item_swift_blink', 'item_overwhelming_blink'])
  const final = filterCatalog(catalog, { ...filters, stages: ['final'] }).map(({ name }) => name)
  const swords = final.filter((name) => ['item_sange_and_yasha', 'item_kaya_and_sange', 'item_yasha_and_kaya', 'item_dc_trident'].includes(name))
  assert.deepEqual(final.slice(final.indexOf(swords[0]), final.indexOf(swords[0]) + 4), swords)
  assert.equal(new Set(all).size, all.length)
})
