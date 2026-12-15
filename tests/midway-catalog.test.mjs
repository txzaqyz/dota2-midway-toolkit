import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { extractMidwayCatalog } from '../scripts/midway-data.mjs'
import { enhancementSlotLabel } from '../src/graph.ts'
import catalog from '../src/midway-catalog.json' with { type: 'json' }
import midway from '../src/midway.json' with { type: 'json' }

test('the client hero pools use localized names, distinct equipment IDs and local portraits', () => {
  assert.equal(catalog.heroes.length, 31)
  assert.equal(new Set(catalog.heroes.map(({ id }) => id)).size, catalog.heroes.length)
  for (const { id, label, items } of catalog.heroes) {
    assert.match(label, /\p{Script=Han}/u)
    assert.equal(new Set(items).size, items.length, id)
    assert.ok(!items.some((item) => /^item_(?:recipe_|dark_carnival_relic_)/.test(item)), id)
    assert.equal(readFileSync(new URL(`../public/heroes/${id}.png`, import.meta.url)).subarray(0, 8).toString('hex'), '89504e470d0a1a0a', id)
  }
  const axe = catalog.heroes.find(({ id }) => id === 'npc_dota_hero_axe')
  const maiden = catalog.heroes.find(({ id }) => id === 'npc_dota_hero_crystal_maiden')
  assert.equal(axe.label, '斧王')
  assert.ok(axe.items.includes('item_dc_giants_ring'))
  assert.ok(axe.items.includes('item_black_king_bar'))
  assert.ok(!axe.items.includes('item_wand_of_the_brine'))
  assert.ok(maiden.items.includes('item_wand_of_the_brine'))
  assert.ok(!maiden.items.includes('item_dc_giants_ring'))
  const bex = catalog.heroes.find(({ id }) => id === 'npc_dota_hero_bex')
  const dawn = catalog.heroes.find(({ id }) => id === 'npc_dota_hero_dawnbreaker')
  assert.equal(bex.label, '贝格至友')
  assert.ok(bex.items.includes('item_dc_vermillion_robe'))
  assert.ok(!bex.items.includes('item_radiance'))
  for (const id of ['venomancer', 'troll_warlord', 'ursa']) {
    const pool = catalog.heroes.find(h => h.id === 'npc_dota_hero_' + id).items
    assert.ok(pool.includes('item_dc_princes_knife'))
  }
  for (const id of ['dawnbreaker', 'gyrocopter']) {
    const pool = catalog.heroes.find(h => h.id === 'npc_dota_hero_' + id).items
    assert.ok(pool.includes('item_watchers_gaze'))
  }
  assert.equal(dawn.label, '破晓辰星')
  assert.ok(dawn.items.includes('item_monkey_king_bar'))
  assert.ok(catalog.heroes.find(({ id }) => id === 'npc_dota_hero_gyrocopter').items.includes('item_monkey_king_bar'))
  assert.notDeepEqual(bex.items, dawn.items)
})

test('only the local hero roster is used and only equipment purchase pools are extracted', () => {
  const data = extractMidwayCatalog({
    items: {}, modeSources: [], itemSource: '"DOTAAbilities" {}',
    languageSource: '"lang" { "Tokens" { "npc_dota_hero_axe:n" "斧王" } }',
    heroList: '"CustomHeroList" { "npc_dota_hero_axe" "1" "npc_dota_hero_invoker" "0" }',
    pool: `axe = { m_sHeroName = "npc_dota_hero_axe"
      m_Items = { m_vecItemNames = [ "item_blink", "item_ring" ] }
      m_Antiques = { m_vecItemNames = [ "item_relic", "item_blink" ] }
      m_Souvenirs = { m_vecItemNames = [ "item_dark_carnival_relic_axe" ] }
    }
    invoker = { m_sHeroName = "npc_dota_hero_invoker"
      m_Items = { m_vecItemNames = [ "item_crown" ] }
    }`,
  })
  assert.deepEqual(data.heroes, [{ id: 'npc_dota_hero_axe', label: '斧王', items: ['item_blink', 'item_ring', 'item_relic'] }])
})

test('slot extraction counts recursive components including duplicates and distinguishes zero from missing data', () => {
  const items = Object.fromEntries(['item_primary', 'item_finished', 'item_varies', 'item_missing', 'item_dark_carnival_relic_example']
    .map((name) => [name, { name, mode: 'midway', scroll: false }]))
  const { enhancementSlotCount } = extractMidwayCatalog({
    items, modeSources: [],
    itemSource: `"DOTAAbilities" {
      "item_primary" { "ItemCost" "500" }
      "item_intermediate" { "ItemCost" "1000" }
      "item_recipe_intermediate" { "ItemRecipe" "1" "ItemResult" "item_intermediate" "ItemRequirements" { "01" "item_primary;item_primary*" } }
      "item_finished" { "ItemCost" "1500" }
      "item_recipe_finished" { "ItemRecipe" "1" "ItemResult" "item_finished" "ItemRequirements" { "01" "item_intermediate;item_primary;item_recipe_intermediate" } }
      "item_varies" { "ItemCost" "800" }
      "item_recipe_varies" { "ItemRecipe" "1" "ItemResult" "item_varies" "ItemRequirements" { "01" "item_primary" "02" "item_intermediate" } }
      "item_dark_carnival_relic_example" { "ItemCost" "100" }
    }`,
    languageSource: '"lang" { "Tokens" { "npc_dota_hero_axe:n" "斧王" } }',
    heroList: '"CustomHeroList" { "npc_dota_hero_axe" "1" }',
    pool: 'axe = { m_sHeroName = "npc_dota_hero_axe" m_Items = { m_vecItemNames = [ "item_primary" ] } }',
  })
  assert.deepEqual(enhancementSlotCount, {
    item_primary: 1, item_finished: 3, item_varies: null, item_missing: null, item_dark_carnival_relic_example: 0,
  })
})

test('the current Midway capacities cover the displayed items and drive their own detail labels', () => {
  const names = Object.values(midway.items).filter(({ scroll }) => !scroll).map(({ name }) => name).sort()
  assert.ok(names.every((name) => Object.hasOwn(catalog.enhancementSlotCount, name)))
  for (const [name, count] of [['item_dc_fairy_trinket', 2], ['item_dc_spell_prism', 3], ['item_dc_trident', 6],
    ['item_dc_apex', 5], ['item_dc_arcanists_armor', 7], ['item_dc_vermillion_robe', 6], ['item_dc_vindicators_axe', 5]]) {
    assert.equal(catalog.enhancementSlotCount[name], count)
    const item = { ...midway.items[name], enhancementSlotCount: count }
    assert.equal(enhancementSlotLabel(item), `×${count}`)
    assert.equal(enhancementSlotLabel({ ...item, mode: undefined }), undefined)
    assert.equal(enhancementSlotLabel({ ...item, enhancementSlotCount: 0 }), undefined)
    assert.equal(enhancementSlotLabel({ ...item, enhancementSlotCount: null }), '未确认')
  }
})
