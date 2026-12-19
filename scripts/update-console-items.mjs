import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { basename, resolve } from 'node:path'
import { promisify } from 'node:util'
import { extractConsoleCatalog } from './console-items.mjs'

const [game, cli] = process.argv.slice(2)
if (!game || !cli) throw new Error('Usage: npm run data:console-items -- <Dota 2 game directory> <Source2Viewer-CLI executable>')

const steamInfo = await readFile(resolve(game, 'dota/steam.inf'), 'utf8')
const build = steamInfo.match(/^ClientVersion=(\d+)/m)?.[1]
const sourceRevision = steamInfo.match(/^SourceRevision=(\d+)/m)?.[1]
if (!build || !sourceRevision) throw new Error('无法从 steam.inf 读取客户端构建和源码修订号')
const executable = resolve(cli)
const archive = resolve(game, 'dota/pak01_dir.vpk')
const addon = resolve(game, 'dota_addons/dark_carnival/scripts/npc')
const run = promisify(execFile)
const execute = (args) => run(executable, ['-i', archive, ...args], { windowsHide: true, maxBuffer: 20 * 1024 * 1024 })
const readJson = async (name) => JSON.parse(await readFile(new URL(`../src/${name}.json`, import.meta.url), 'utf8'))
const [original, midway, catalog] = await Promise.all(['equipment', 'midway', 'midway-catalog'].map(readJson))
if ([original.meta, midway.meta, catalog].some(v =>
  v.build !== build || v.sourceRevision !== sourceRevision || v.patch !== original.meta.patch)) {
  throw new Error('请先用同一客户端依次更新原版、迷乱奇境和英雄池快照')
}
const oldItems = { ...original.items, ...midway.items }
const heroList = await readFile(resolve(addon, 'herolist.txt'), 'utf8')
const heroIds = [...heroList.matchAll(/"(npc_dota_hero_\w+)"\s*"(-?\d+)"/g)].filter(m => Number(m[2])).map(m => m[1])
if (heroIds.length !== catalog.heroes.length || catalog.heroes.some(h => !heroIds.includes(h.id))) throw new Error('请先同步英雄头像和名单')

await mkdir('.dota-source', { recursive: true })
const scratch = await mkdtemp(resolve('.dota-source', `console-${build}-`))
const read = (file) => readFile(resolve(scratch, file), 'utf8')
const extract = (files) => execute(['-d', '-q', '-o', scratch, '-f', files.join(',')])
const [poolPath, settingsPath, modifierPath] = ['_item_pool', '', '_modifiers']
  .map((suffix) => `scripts/dark_carnival_game_mode${suffix}.vdata`)
const itemPath = 'scripts/npc/items.txt'
const idsPath = 'scripts/npc/npc_ability_ids.txt'
const language = 'resource/localization/abilities_schinese.txt'
const modeLanguage = 'resource/localization/dark_carnival_game_mode_schinese.txt'
const heroPath = (name) => `scripts/npc/heroes/${name}.txt`
await extract([...[poolPath, settingsPath, modifierPath].map((name) => `${name}_c`),
  itemPath, idsPath, language, modeLanguage, ...heroIds.map(heroPath)])
const [pool, settings, modifiers, itemSource, standardTokens, modeTokens] =
  await Promise.all([poolPath, settingsPath, modifierPath, itemPath, language, modeLanguage].map(read))
const { stdout } = await execute(['-l', '-f', 'panorama/images/', '-e', 'vtex_c,vsvg_c'])
const texturePaths = new Set([...stdout.matchAll(/^(panorama\/images\/\S+?)\s+CRC:/gm)].map(([, path]) => path))
const readAddon = (name) => readFile(resolve(addon, `${name}.txt`), 'utf8')
const sources = ['npc_items_custom', 'npc_abilities_override', 'npc_items_levels_override', 'npc_items_relics',
  'npc_items_affixes', 'npc_items_souvenir_affixes', 'npc_items_affixes_event_npcs']
const { entries, missing, shop } = extractConsoleCatalog({
  pool, settings, modifiers, itemSource, language: standardTokens, modeLanguage: modeTokens,
  addonLanguage: await readFile(resolve(addon, '../../resource/addon_schinese.txt'), 'utf8'),
  addonEnglish: await readFile(resolve(addon, '../../resource/addon_english.txt'), 'utf8'),
  abilities: await readAddon('npc_abilities_custom'),
  oldItems, heroIds, texturePaths,
  heroFiles: await Promise.all(heroIds.map(async (name) => [name, await read(heroPath(name))])),
  heroOverrides: await readAddon('npc_heroes_custom'),
  modeSources: await Promise.all(sources.map(readAddon)),
})
if (!entries.length || !entries.some((entry) => entry.kind === 'souvenir') || !entries.some((entry) => entry.kind === 'augment')) {
  throw new Error('客户端提取结果缺少物品分类')
}

const textures = [...new Set(entries.flatMap(({ texture, image }) => texture && !image ? [texture] : []))]
for (let i = 0; i < textures.length; i += 80) await extract(textures.slice(i, i + 80).map((file) => `*${file}`))
const assets = new URL('../public/console/', import.meta.url)
await mkdir(assets, { recursive: true })
const published = new Map()
for (const texture of textures) {
  const path = texture.replace(/\.vtex_c$/, '.png').replace(/\.vsvg_c$/, '.svg')
  const bytes = await readFile(resolve(scratch, path)).catch((error) => {
    if (error.code !== 'ENOENT') throw error
  })
  if (!bytes) continue
  const suffix = createHash('sha256').update(texture).digest('hex').slice(0, 8)
  const asset = basename(path).replace(/\.(png|svg)$/, `-${suffix}.$1`)
  await writeFile(new URL(asset, assets), bytes)
  published.set(texture, `console/${asset}`)
}
const output = entries.map(({ texture, image, ...entry }) => {
  const asset = image ?? published.get(texture)
  return { ...entry, ...(asset ? { image: asset } : {}) }
})
if (missing.length || output.some(row => !row.image) || new Set(output.map(row => row.name)).size !== output.length) {
  throw new Error('检测到未解析条目、缺失图标或重复内部名，停止更新 ' + JSON.stringify([...missing, ...output.filter(row => !row.image).map(row => row.name)]).slice(0, 800))
}
const ids = new Map([...(await read(idsPath)).matchAll(/"(item_\w+)"\s+"(\d+)"/g)].map(([, name, id]) => [name, Number(id)]))
const extra = {}
for (const { kind, name, label, details, image } of output) {
  if (kind !== 'equipment' || oldItems[name]) continue
  if (!ids.has(name) || name !== 'item_aghanims_shard') throw new Error('请先核对图鉴缺少的商店物品 ' + name)
  const icon = 'midway/' + name.slice(5)
  await writeFile(new URL('../public/items/' + icon + '.png', import.meta.url),
    await readFile(new URL('../public/' + image, import.meta.url)))
  extra[name] = { id: ids.get(name), name, label, details, icon, scroll: false, mode: 'midway' }
  // 此构建的购买槽位计数器显式排除 ID 609。其他构建重新核验。
  if (ids.get(name) === 609 && ((build === '7033' && sourceRevision === '11340912') ||
      (build === '7035' && sourceRevision === '11345861') ||
      (build === '7041' && sourceRevision === '11354427') ||
      (build === '7044' && sourceRevision === '11357690'))) {
    extra[name].enhancementSlotCount = 0
  }
}
const catalogVersion = { build: catalog.build, sourceRevision: catalog.sourceRevision, patch: catalog.patch }
if (await readFile(resolve(game, 'dota/steam.inf'), 'utf8') !== steamInfo) throw new Error('提取期间客户端已更新')
await writeFile(new URL('../src/midway-shop.json', import.meta.url),
  JSON.stringify({ build, sourceRevision, catalogVersion, extra, ...shop }, null, 2) + '\n')
await writeFile(new URL('../src/console-items.json', import.meta.url),
  JSON.stringify({ build, sourceRevision, entries: output, missing }, null, 2) + '\n')
console.log(`Client ${build} / ${sourceRevision}. ${output.length} entries, ${output.filter((row) => !row.image).length} missing icons and ${missing.length} unresolved entries.`)
