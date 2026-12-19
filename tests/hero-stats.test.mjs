import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { rankings, teammates, statsItems } from '../src/hero-stats.ts'
import { midwayHeroes, graph } from '../src/midway-view.ts'
import { items } from '../src/console-items.ts'

test('跨版本统计可读取历史强化且不会扩充当前指令白名单', () => {
  const name = 'item_dark_carnival_affix_ursa_fury_swipes_dc_bonus_reset_time'
  assert.equal(statsItems.get(name)?.kind, 'augment')
  assert.notEqual(statsItems, items)
  for (const [key, item] of items) assert.equal(statsItems.get(key), item)
})

const read = key => JSON.parse(readFileSync('src/stats-data/' + key + '.json', 'utf8'))
const index = read('index')

test('按指标升降序，不修改快照，同胜率优先大样本', () => {
  const rows = [{ win: .7, pick: .1, runs: 10 }, { win: .7, pick: .2, runs: 20 }, { win: .5, pick: .4, runs: 40 }]
  assert.equal(rankings(rows, 'win')[0].runs, 20)
  assert.equal(rankings(rows, 'pick')[0].runs, 40)
  assert.equal(rankings(rows, 'runs', true)[0].runs, 10)
  assert.equal(rows[0].runs, 10)
})

test('阵容按共同场次加权，排除已选英雄及榜外 ID', () => {
  const rows = [[[1,2,3,99], 1, 1], [[1,2,3,4], 9, 2], [[1,3,4], 7, 7]]
  assert.deepEqual(teammates(rows, [1,2], new Set([1,2,3,4])), [
    { id: 3, runs: 10, win: .3 }, { id: 4, runs: 9, win: 2 / 9 },
  ])
  assert.equal(read('teams').updated, index.updated)
})

function checkTable(t, kind) {
  assert.ok(t.runs > 0 && t.base >= 0 && t.base <= 1)
  assert.equal(new Set(t.rows.map(r => r.id)).size, t.rows.length)
  for (const r of t.rows) {
    assert.ok(r.win >= 0 && r.win <= 1 && Math.abs(r.pick - r.runs / t.runs) < 1e-6)
    if (r.id === 13165) {
      assert.equal(r.name, 'item_dark_carnival_unwavering_condition')
      assert.ok(existsSync('public/stats/unwavering_condition.png'))
      continue
    }
    const item = statsItems.get(r.name)
    assert.equal(item?.kind, kind, r.name)
    assert.ok(existsSync('public/' + item.image), item.image)
    if (kind === 'equipment') {
      const gear = graph.items.get(r.name)
      assert.equal(gear.id, r.id === 931 ? 12854 : r.id)
    } else assert.equal(r.name, r.id)
  }
}

test('本地快照同一统计周期，英雄、技能、物品与本地图标逐一匹配', () => {
  assert.equal(new Set(index.heroes.map(h => h.key)).size, midwayHeroes.length)
  for (const h of index.heroes) {
    assert.ok(midwayHeroes.some(hero => hero.id === h.key))
    assert.ok(existsSync('public/heroes/' + h.key + '.png'))
    assert.ok(Math.abs(h.win - h.wins / h.runs) < 1e-6 && Math.abs(h.pick - h.runs / index.runs) < 1e-6)
    const d = read(h.id)
    assert.equal(d.id, h.id)
    assert.equal(d.updated, index.updated)
    for (const a of d.skills) assert.ok(a.label && existsSync('public/' + a.image))
    assert.ok(d.points.length && d.points.every(p => p.length === d.skills.length && p.every(n => n >= 0 && n <= 1)))
    for (const key of ['final','bought']) checkTable(d[key], 'equipment')
    checkTable(d.augments, 'augment')
    for (const key of ['starting','later']) checkTable(d[key], 'souvenir')
  }
  const all = read('all')
  assert.equal(all.updated, index.updated)
  for (const key of ['starting','later']) checkTable(all[key], 'souvenir')
})
