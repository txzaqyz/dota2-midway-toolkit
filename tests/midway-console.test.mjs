import assert from 'node:assert/strict'
import test from 'node:test'
import * as tools from '../src/midway-console.ts'
import { loadEquipmentSnapshots } from '../src/equipment-snapshots.ts'
import ordinary from '../src/equipment.json' with { type: 'json' }
import midway from '../src/midway.json' with { type: 'json' }
import catalog from '../src/midway-catalog.json' with { type: 'json' }

const { graph, midwayHeroes } = loadEquipmentSnapshots(ordinary, midway, catalog)
const render = (id, value, enemy = false) => tools.commandPreview(id, value, graph.items, midwayHeroes, enemy)

test('用户验证范围限定到开局难度、指定物品及两条聊天指令', () => {
  assert.deepEqual(render('map', '1'), {
    text: 'map camp gamemode=19 customgamemode=dark_carnival difficulty=1 nomapvalidation=1', trust: '已验证',
  })
  assert.equal(render('map', '6').trust, '资料支持')
  assert.deepEqual(render('item', 'item_ultimate_scepter'), { text: 'dota_create_item item_ultimate_scepter', trust: '已验证' })
  assert.deepEqual(render('gold', '5000'), { text: '-gold 5000', trust: '已验证' })
  assert.deepEqual(render('wtf', ''), { text: '-wtf', trust: '已验证' })
  assert.equal(render('unwtf', '').trust, '资料支持')
})

test('装备按内部键生成，图纸不可选，模式专属不继承原版可信度', () => {
  assert.equal(render('item', 'item_blink').trust, '待验证')
  assert.equal(render('item', 'item_dc_apex').trust, '待验证')
  for (const [id, item] of graph.items) {
    const result = render('item', id)
    assert.equal(result.text, 'dota_create_item ' + id)
    assert.equal(result.trust, ['item_ultimate_scepter', 'item_wand_of_the_brine'].includes(id) ? '已验证' : '待验证')
  }
  for (const id of ['item_recipe_dc_apex', 'item_not_real', 'item_blink; quit', 'item_blink\nquit']) {
    assert.equal(render('item', id), undefined)
  }
})

test('拒绝越界难度、无效数值、未知指令和额外参数', () => {
  for (const value of ['', ' ', '1.1', '1e2', 'NaN', '5; quit', '10\n', '99999999999999999999']) {
    assert.equal(render('gold', value), undefined)
  }
  for (const value of ['0', '7', '-2', '2; quit']) assert.equal(render('map', value), undefined)
  assert.equal(render('level', '-1'), undefined)
  assert.equal(render('wtf', '1'), undefined)
  assert.equal(render('cheats', '2'), undefined)
  assert.equal(render('dota_dark_carnival_create_item', 'item_blink'), undefined)
  assert.equal(render('dota_dark_carnival_create_souvenir', 'item_test'), undefined)
})

test('只输出允许的单位与阵营，Cheat 指令和受限指令分开处理', () => {
  assert.equal(render('unit', 'npc_dota_hero_axe', true).text, 'dota_create_unit npc_dota_hero_axe enemy')
  assert.equal(render('unit', 'npc_dota_hero_axe').text, 'dota_create_unit npc_dota_hero_axe')
  assert.equal(render('unit', 'npc_dota_hero_unknown'), undefined)
  assert.equal(render('cheats', '1').text, 'sv_cheats 1')
  assert.equal(render('objective', 'escort').trust, '待验证')
  assert.equal(render('objective', 'bogus'), undefined)
})

test('全部白名单项有有效默认示例、使用位置、条件和来源', () => {
  const ids = new Set()
  for (const cmd of tools.commands) {
    assert.ok(!ids.has(cmd.id))
    ids.add(cmd.id)
    const result = render(cmd.id, cmd.initial ?? '')
    assert.ok(result?.text, cmd.id)
    assert.ok(['已验证', '资料支持', '待验证'].includes(result.trust))
    assert.ok(cmd.title && cmd.description && cmd.condition && cmd.format)
    assert.ok(['游戏聊天框', '控制台'].includes(cmd.place))
    assert.equal(cmd.place === '游戏聊天框', result.text.startsWith('-'))
    assert.ok(cmd.sources.length)
    for (const key of cmd.sources) assert.match(tools.sources[key].url, /^https:\/\//)
    assert.doesNotMatch(result.text, /[;\n\r]|dark_carnival_create_|spawn_elite_chest/)
  }
})

test('已核对的普通作弊入口保留使用条件，枚举参数仅输出一个完整指令', () => {
  assert.equal(render('vision', '0').text, 'dota_all_vision 0')
  assert.deepEqual(render('phase', ''), { text: 'dota_dark_carnival_cogliacci_next_phase', trust: '待验证' })
  assert.equal(render('cheats', '').text, 'sv_cheats')
  for (const command of tools.commands) {
    if (/^(dota_dev |dota_all_vision |host_timescale |dota_ability_debug |dota_dark_carnival_)/.test(command.format)) {
      assert.match(command.condition, /sv_cheats 1/)
    }
    for (const [option] of command.options ?? []) {
      assert.doesNotMatch(render(command.id, option).text, /[;\n<>]|\s$/)
      assert.equal(render(command.id, option + '; quit'), undefined)
    }
  }
})
