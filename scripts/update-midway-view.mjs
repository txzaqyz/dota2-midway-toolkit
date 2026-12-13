import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { readItemDefinitions } from './dota-data.mjs'
import { applyDefinitions, poolItems } from './midway-data.mjs'
import { graph, midwayHeroes } from '../src/equipment.ts'
import shop from '../src/midway-shop.json' with { type: 'json' }

const [game, cli] = process.argv.slice(2)
if (!game || !cli) throw new Error('请提供游戏 game 目录和 Source2Viewer-CLI 路径')
const info = resolve(game, 'dota/steam.inf')
const version = await readFile(info, 'utf8')
if (version.match(/^ClientVersion=(\d+)/m)?.[1] !== shop.build ||
    version.match(/^SourceRevision=(\d+)/m)?.[1] !== shop.sourceRevision) throw new Error('请先同步英雄商店池')

await mkdir('.dota-source', { recursive: true })
const scratch = await mkdtemp(resolve('.dota-source', 'midway-view-'))
const poolFile = 'scripts/dark_carnival_game_mode_item_pool.vdata'
const itemsFile = 'scripts/npc/items.txt'
await promisify(execFile)(resolve(cli), ['-i', resolve(game, 'dota/pak01_dir.vpk'), '-d', '-q', '-o', scratch,
  '-f', itemsFile + ',' + poolFile + '_c'], { windowsHide: true })
const pool = await readFile(resolve(scratch, poolFile), 'utf8')
const definitions = readItemDefinitions(await readFile(resolve(scratch, itemsFile), 'utf8'))
for (const file of ['npc_items_custom', 'npc_abilities_override', 'npc_items_levels_override']) {
  applyDefinitions(definitions, await readFile(resolve(game, 'dota_addons/dark_carnival/scripts/npc', file + '.txt'), 'utf8'))
}

// 限时特卖使用原版内部名，英雄池另有明确的奇境版及其独立配方。
const aliases = { item_boots_of_bearing: 'item_dc_boots_of_bearing' }
const available = new Set(midwayHeroes.flatMap(hero => hero.items))
for (const [base, mode] of Object.entries(aliases)) {
  if (!available.has(mode) || !shop.common.includes(base) || !poolItems(pool, 'Items').includes(mode)) {
    throw new Error('请重新核对装备映射 ' + base)
  }
  available.delete(base)
}
const antiques = new Set(poolItems(pool, 'Antiques').filter(name => available.has(name)))
const recipes = {}
for (const def of definitions.values()) {
  const target = def.ItemResult
  if (def.ItemRecipe !== '1' || def.IsObsolete === '1' || !available.has(target)) continue
  for (const [, row] of def.ItemRequirements ?? []) {
    const counts = new Map()
    for (const part of row.split(';')) {
      const name = part.trim().replace(/\*$/, '')
      if (!name || definitions.get(name)?.ItemRecipe === '1') continue
      const item = aliases[name] ?? name
      if (!available.has(item)) throw new Error('缺少奇境材料 ' + item)
      counts.set(item, (counts.get(item) ?? 0) + 1)
    }
    if (counts.size) (recipes[target] ??= []).push([...counts].map(([item,count]) => ({ item, count })))
  }
}
const overrides = {}
for (const name of available) {
  const definition = definitions.get(name)
  const item = graph.items.get(name)
  if (!definition || definition.IsObsolete === '1' || !item || (!item.mode && !item.midway)) throw new Error('请核对物品 ' + name)
  if (definition.IsAntique === '1') antiques.add(name)
  if (JSON.stringify(graph.recipes[name]) !== JSON.stringify(recipes[name])) overrides[name] = recipes[name] ?? []
}
if (!antiques.size || await readFile(info, 'utf8') !== version) throw new Error('提取失败或构建已变更')
const { build, sourceRevision, catalogVersion } = shop
await writeFile(new URL('../src/midway-view.json', import.meta.url),
  JSON.stringify({ build, sourceRevision, catalogVersion, aliases, antiques: [...antiques].sort(), overrides }, null, 2) + '\n')
console.log(available.size, '件装备，', antiques.size, '件古董，', Object.keys(overrides).length, '个配方差异')
