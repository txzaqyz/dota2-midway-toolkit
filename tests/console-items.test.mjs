import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import test from 'node:test'
import data from '../src/console-items.json' with { type: 'json' }
import catalog from '../src/midway-catalog.json' with { type: 'json' }
import { meta } from '../src/equipment.ts'
import { buildSearchKeys } from '../src/search.ts'
import { categories, groupSouvenirs, itemCommands, itemSearch, items } from '../src/console-items.ts'

const mars = 'npc_dota_hero_mars'
const spear = 'item_dark_carnival_affix_mars_arena_of_blood_dc_spear_damage'
const tested = ['item_wand_of_the_brine', spear, 'item_ultimate_scepter']
test('强化分类单选，塔罗保留两个入口，工具只生成单参数待验证指令', () => {
  const search = itemSearch(buildSearchKeys([...items.values()]))
  const byCategory = category => search('augment', '', '', category)
  for (const key of Object.keys(categories)) {
    assert.deepEqual(byCategory(key), byCategory().filter(row => row.categories.includes(key)))
  }
  assert.ok(byCategory('skill').includes(byCategory('tarot')[0]))
  assert.equal(byCategory('tarot')[0].name, 'item_dark_carnival_affix_oracle_diviners_deck_dc_cards_pulled')
  assert.equal(search('augment', mars, '', 'tarot').length, 0)
  assert.equal(byCategory('event').length, 20)
  assert.equal(byCategory('eldritch').length, 11)
  assert.equal(byCategory('item').length, 5)
  const tools = byCategory('tool')
  assert.equal(tools.length, 4)
  assert.equal(search('augment', mars, 'shengjigongju', 'tool')[0].label, '强化升级工具')
  for (const tool of tools) {
    assert.equal(tool.heroes, null)
    assert.match(tool.name, /^item_dark_carnival_socket_tool_(upgrade|duplicate|cleanse|extract)$/)
    assert.ok(tool.details.effects[0].text)
    const [line] = itemCommands([tool.name])
    assert.equal(line.text, 'dota_create_item ' + tool.name)
    assert.equal(line.trust, '待验证')
  }
})
test('纪念品按真实英雄归属分组，共享主池物品归通用，专属不串英雄', () => {
  const search = itemSearch(buildSearchKeys([...items.values()]))
  const groups = hero => groupSouvenirs(search('souvenir', hero, '', 'tool'), hero)
  const tibia = items.get('item_dark_carnival_relic_aggrons_lucky_tibia')
  assert.ok(groups('npc_dota_hero_invoker').common.includes(tibia))
  assert.ok(groups('npc_dota_hero_axe').common.includes(tibia))
  assert.deepEqual([groups(mars).primary.length, groups(mars).common.length], [4, 30])
  assert.deepEqual(groups(mars).primary.map(i=>i.label).sort(), ['大角斗场','全面谴戒','军团战旗','猎枪'].sort())
  assert.equal(groups('').common.length,59)
  for (const hero of ['', ...catalog.heroes.map(h => h.id)]) {
    const { primary, common } = groups(hero)
    assert.equal(primary.length, !hero ? 125 : hero === 'npc_dota_hero_invoker' ? 5 : 4)
    if (hero) for (const item of primary) assert.deepEqual(item.heroes,[hero])
    assert.ok(common.every(item=>!item.heroes || item.heroes.length > 1))
    assert.equal(new Set([...primary, ...common]).size, primary.length + common.length)
    assert.equal(primary.length + common.length, search('souvenir', hero, '').length)
  }
})
test('7033 移出英雄池的纪念品及其强化仍在全库，按英雄筛选时隐藏', () => {
  const search = itemSearch({})
  for (const [hero, key] of [[mars, 'froglings'], ['npc_dota_hero_largo', 'death_ward']]) {
    const relic = 'item_dark_carnival_relic_' + key
    const affixes = [...items.values()].filter(i => i.name.startsWith('item_dark_carnival_affix_relic_' + key + '_'))
    assert.equal(affixes.length, 2)
    for (const item of [items.get(relic), ...affixes]) {
      assert.ok(search(item.kind, '', '').includes(item))
      assert.ok(!search(item.kind, hero, '').includes(item))
    }
  }
})
test('快照中内部名唯一，英雄、简中提示与本地图标完整', () => {
  assert.equal(data.build, meta.build)
  assert.equal(data.sourceRevision, meta.sourceRevision)
  assert.deepEqual(data.missing, [])
  assert.equal(new Set(data.entries.map(i=>i.name)).size,data.entries.length)
  assert.equal(items.size, 183 + 184 + 834)
  assert.equal(itemCommands(['item_travel_boots','item_boots_of_bearing']).length,0)
  for (const row of items.values()) {
    assert.match(row.name, /^item_[a-z0-9_]+$/i)
    assert.doesNotMatch(row.name, /^item_recipe_/)
    assert.match(row.label, /[\u4e00-\u9fff]/)
    assert.doesNotMatch(row.label, /[<>]/)
    assert.doesNotMatch(JSON.stringify(row.details), /〔数值未公开〕|\{[sd]:|%\w+%/)
    assert.ok(row.details.description || row.details.stats?.length || row.details.effects?.length, row.name)
    assert.ok(existsSync(new URL('../public/' + row.image, import.meta.url)), row.image)
    for (const id of row.heroes ?? []) assert.ok(catalog.heroes.some(h => h.id === id))
  }
  assert.match(items.get('item_dark_carnival_relic_lightning_hands').details.description, /50%自身智力/)
  assert.equal(items.get('item_dark_carnival_affix_shredder_twisted_chakram_range').details.stats.length, 3)
  assert.equal(new Set([...items.values()].map(row => [row.kind, row.label, row.variant].join('/'))).size, items.size)
})
test('限定种类与英雄，包含通用池，保留完整拼音、首字母和中文', () => {
  const search = itemSearch(buildSearchKeys([...items.values()]))
  for (const q of ['战矛伤害','Zhan Mao','zmsh']) {
    assert.ok(search('augment', mars, q).some(i => i.name === spear))
    assert.ok(!search('augment', 'npc_dota_hero_axe', q).some(i => i.name === spear))
  }
  for (const kind of ['equipment', 'souvenir', 'augment']) {
    const common = search(kind, '', '').filter(i => i.heroes === null)
    assert.ok(common.length)
    for (const hero of catalog.heroes) {
      const result = search(kind, hero.id, '')
      assert.ok(common.every(i => result.includes(i)))
      assert.ok(result.every(i => i.kind === kind && (!i.heroes || i.heroes.includes(hero.id))))
    }
  }
  assert.equal(search('equipment', mars, '苍洋魔杖').length, 0)
  assert.equal(search('equipment', 'npc_dota_hero_lina', '苍洋魔杖')[0].name, tested[0])
})
test('批量生成严格按内部名去重，拒绝额外参数和未知项，仅三件已验证', () => {
  const all = itemCommands(items.keys())
  assert.equal(all.length, items.size)
  assert.deepEqual(all.filter(r => r.trust === '已验证').map(r => r.item.name).sort(), [...tested].sort())
  assert.ok(all.every(r => r.trust !== '资料支持' && r.text === 'dota_create_item ' + r.item.name))
  assert.deepEqual(itemCommands([...tested, spear, spear + ' 3', 'item_foo', 'item_blink; quit']).map(r => r.text),
    tested.map(name => 'dota_create_item ' + name))
})
