import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { setTimeout as pause } from 'node:timers/promises'
import { graph, midwayHeroes } from '../src/midway-view.ts'
import { statsItems as items } from '../src/hero-stats.ts'
import rules from '../src/midway-view.json' with { type: 'json' }
import abilities from './stats-abilities.json' with { type: 'json' }

const cache = '.dota-source/stats/'
const out = 'src/stats-data/'
mkdirSync(cache, { recursive: true })
const force = process.argv.includes('--force')
let requests = 0
function read(key, path, version) {
  const file = cache + key + '.json'
  if (!force && existsSync(file)) {
    const cached = JSON.parse(readFileSync(file, 'utf8'))
    if (version ? cached.updated === version : Date.now() - statSync(file).mtimeMs < 3 * 3600000) return cached
  }
  requests++
  const raw = execFileSync('curl', ['-fsS', '--retry', '2', '--retry-all-errors', '--max-time', '40',
    'https://midwaystats.com/data/' + path + '.json'], { encoding: 'utf8', maxBuffer: 8 << 20 })
  const data = JSON.parse(raw)
  assert(data.updated && (!version || data.updated === version), '来源正在切换统计周期，稍后用 --force 重试 ' + key)
  writeFileSync(file, raw)
  return data
}

const index = read('heroes', 'heroes')
const { updated, since, level, runs } = index
assert(Date.parse(updated) > Date.parse(since) && runs > 0 && level === null)
if (existsSync(out + 'index.json')) {
  assert(Date.parse(updated) >= Date.parse(JSON.parse(readFileSync(out + 'index.json')).updated), '拒绝覆盖更新的快照')
}
function section(key, path = key) {
  const d = read(key, path, updated)
  assert(d.since === since && d.level === level, '统计口径不一致 ' + key)
  return d
}
const slug = row => new URL(row.img, 'https://midwaystats.com').pathname.split('/').pop().split('.')[0]
const gear = new Map([...graph.items.values()].map(item => [item.id, item.name]))
const icons = readdirSync('public/console')
function rate(v) {
  assert(Number.isFinite(v) && v >= 0 && v <= 1, '无效比例 ' + v)
  return v
}
function metrics(r) {
  assert(Number.isInteger(r.runs) && r.runs > 0)
  return { runs: r.runs, pick: rate(r.pick_rate), win: rate(r.win_rate) }
}
function table(sample, rows, kind, later = false) {
  const seen = new Set()
  const list = rows.map(r => {
    const id = r.item_id ?? r.key
    assert(id && !seen.has(id), '重复或缺少来源键 ' + id)
    seen.add(id)
    // 限时与常规宽容之靴共用本地详情，统计仍保留两个独立 ID。
    const name = kind !== 'equipment' ? r.key : id === 931 ? rules.aliases.item_boots_of_bearing :
      id === 13165 ? 'item_dark_carnival_unwavering_condition' : gear.get(id)
    assert(id === 13165 || items.get(name)?.kind === kind, '请核对未映射物品 ' + id + ' ' + r.name)
    assert(Math.abs(r.pick_rate - r.runs / sample.runs) < 1e-6, '来源选择率口径变化 ' + id)
    return { id, name, ...metrics(r), cost: r.cost ?? undefined, level: r.level }
  })
  return { runs: sample.runs, laterRuns: later ? sample.later_runs : undefined,
    base: rate(later ? sample.later_win_rate : sample.win_rate), rows: list }
}
const souvenirs = s => ({
  starting: table(s, s.starting, 'souvenir'), later: table(s, s.later, 'souvenir', true),
})
const files = new Map()
const heroes = []
for (const row of index.heroes) {
  const id = row.hero_id
  const key = 'npc_dota_hero_' + slug(row)
  assert(Number.isInteger(id) && midwayHeroes.some(h => h.id === key) && !files.has(String(id)) &&
    !heroes.some(h => h.key === key), '核对英雄 ' + key)
  const before = requests
  const h = section(String(id), 'heroes/' + id)
  if (requests !== before) await pause(350)
  assert(h.hero_id === id && h.runs === row.runs && h.wins === row.wins && slug(h) === slug(row))
  heroes.push({ id, key, wins: row.wins, ...metrics(row) })
  const skills = h.skills.abilities.map(a => {
    const info = abilities[a.ability_id]
    assert(info && info.tex === slug(a), '请核对技能 ID 与中文词条 ' + a.ability_id)
    const icon = icons.find(f => f.startsWith(info.tex + '_png-'))
    const image = icon ? 'console/' + icon : 'stats/' + info.tex + '.png'
    assert(existsSync('public/' + image), image)
    return { id: a.ability_id, label: info.label, image }
  })
  const points = h.skills.points.map(p => {
    assert(Object.keys(p).every(id => skills.some(a => a.id === Number(id))))
    return skills.map(a => rate(p[a.id] ?? 0))
  })
  files.set(String(id), { updated, id, final: table(h.items, h.items.final, 'equipment'),
    bought: table(h.items, h.items.bought, 'equipment'), ...souvenirs(h.souvenirs),
    augments: table(h.augments, h.augments.rows, 'augment'), skills, points })
}
assert(heroes.length === midwayHeroes.length, '来源英雄名单与本地图鉴不一致')
const { teams } = section('teams')
assert(teams.length && teams.every(([ids, n, w]) => ids.every(Number.isInteger) && n > 0 && w >= 0 && w <= n))
files.set('teams', { updated, teams })
files.set('all', { updated, ...souvenirs(section('souvenirs')) })
files.set('index', { updated, since, level, runs, heroes })
mkdirSync(out, { recursive: true })
for (const [name, data] of files) {
  const file = out + name + '.json'
  writeFileSync(file + '.tmp', JSON.stringify(data) + '\n')
  renameSync(file + '.tmp', file)
}
console.log(updated, heroes.length, '位英雄', runs, '场', teams.length, '组阵容', requests, '次网络请求')
