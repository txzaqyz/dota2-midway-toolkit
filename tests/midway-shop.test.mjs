import assert from 'node:assert/strict'
import test from 'node:test'
import { existsSync } from 'node:fs'
import { graph, midwayHeroes, catalogGroups, catalogIndex as index } from '../src/midway-view.ts'
import { filterCatalog } from '../src/catalog.ts'
import { itemSearch, equipmentGroups } from '../src/console-items.ts'
import rules from '../src/midway-view.json' with { type: 'json' }
import shop from '../src/midway-shop.json' with { type: 'json' }
import commands from '../src/console-items.json' with { type: 'json' }

const search = itemSearch({})
const names = rows => new Set(rows.map(row => row.name))
test('两页按英雄及合成阶段使用同一装备池，保留所有材料和限时装备', () => {
  assert.equal(shop.build, commands.build)
  assert.equal(shop.sourceRevision, commands.sourceRevision)
  assert.equal(midwayHeroes.length, 31)
  for (const hero of midwayHeroes) {
    const pool = shop.pools[hero.id]
    const expected = new Set([...pool.direct, ...pool.components, ...shop.common, ...pool.limitedUpgrades].map(k=>rules.aliases[k]??k))
    assert.equal(hero.items.length, expected.size)
    assert.deepEqual(new Set(hero.items), expected)
    for (const stages of [[], ['final'], ['base'], ['intermediate'], ['intermediate','base']]) {
      const result = filterCatalog(index, { hero, stages, modes:['midway'], uses:[] })
      const generated = search('equipment', hero.id, '', undefined, stages)
      const ordered = groups => groups.map(group=>[group.label,group.items.map(i=>i.name)])
      assert.deepEqual(ordered(equipmentGroups(generated)),ordered(catalogGroups(result,true)))
      for (const item of generated) assert.equal(item.details,graph.items.get(item.name).details)
      assert.deepEqual(names(result), names(generated), hero.label)
      assert.equal(result.length, names(result).size)
      if (!stages.length) assert.deepEqual(names(result), expected)
      const visible = names(result)
      assert.deepEqual(result, index.filter(entry => visible.has(entry.item.name)).map(entry => entry.item))
    }
  }
})
test('魔晶有真实图标，直接池、指定升级和其他英雄装备保持隔离', () => {
  const shard = graph.items.get('item_aghanims_shard')
  assert.equal(shard.id,609)
  assert.equal(shard.enhancementSlotCount,0)
  assert.ok(existsSync(new URL('../public/items/'+shard.icon+'.png', import.meta.url)))
  assert.ok(shop.pools.npc_dota_hero_bex.direct.includes('item_dc_vermillion_robe'))
  assert.ok(!shop.pools.npc_dota_hero_bex.direct.includes('item_radiance'))
  assert.ok(shop.pools.npc_dota_hero_mars.limitedUpgrades.includes('item_dc_telescope'))
  assert.ok(!shop.pools.npc_dota_hero_crystal_maiden.limitedUpgrades.includes('item_dc_telescope'))
  assert.ok(!names(search('equipment','npc_dota_hero_axe','')).has('item_wand_of_the_brine'))
})
