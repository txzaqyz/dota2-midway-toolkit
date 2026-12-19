import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { promisify } from 'node:util'
import { extractMidwayCatalog } from './midway-data.mjs'

const [game, cli] = process.argv.slice(2)
if (!game || !cli) {
  throw new Error('Usage: npm run data:midway-catalog -- <Dota 2 game directory> <Source2Viewer-CLI executable>')
}

const catalogPath = new URL('../src/midway-catalog.json', import.meta.url)
const snapshot = JSON.parse(await readFile(new URL('../src/midway.json', import.meta.url), 'utf8'))
const ordinary = JSON.parse(await readFile(new URL('../src/equipment.json', import.meta.url), 'utf8'))
const readVersion = () => readFile(resolve(game, 'dota/steam.inf'), 'utf8')
const info = await readVersion()
const build = info.match(/^ClientVersion=(\d+)/m)?.[1]
const sourceRevision = info.match(/^SourceRevision=(\d+)/m)?.[1]
if (!build || !sourceRevision || ordinary.meta.patch !== snapshot.meta.patch
  || [ordinary.meta, snapshot.meta].some((meta) => meta.build !== build || (meta.sourceRevision && meta.sourceRevision !== sourceRevision))) {
  throw new Error(`Local build ${build} / ${sourceRevision} does not match the two equipment snapshots`)
}
await mkdir('.dota-source', { recursive: true })
const scratch = await mkdtemp(resolve('.dota-source', `catalog-${build}-`))
const vpk = resolve(game, 'dota/pak01_dir.vpk')
const addon = resolve(game, 'dota_addons/dark_carnival/scripts/npc')
const run = promisify(execFile)

async function extract(paths, decompile = false) {
  await run(resolve(cli), ['-i', vpk, '-f', paths.join(','), '-o', scratch, '-q', ...(decompile ? ['-d'] : [])],
    { windowsHide: true, maxBuffer: 8 * 1024 * 1024 })
}

const poolPath = 'scripts/dark_carnival_game_mode_item_pool.vdata'
const itemPath = 'scripts/npc/items.txt'
const languagePath = 'resource/localization/abilities_schinese.txt'
const modeLanguagePath = 'resource/localization/dark_carnival_game_mode_schinese.txt'
const modeSettingsPath = 'scripts/dark_carnival_game_mode.vdata'
await extract([itemPath, languagePath, modeLanguagePath, `${poolPath}_c`, `${modeSettingsPath}_c`], true)
const read = (path) => readFile(resolve(scratch, path), 'utf8')
const locale = (language) => readFile(resolve(addon, `../../resource/addon_${language}.txt`), 'utf8')
const [pool, itemSource, languageSource, modeLanguage, addonLanguage, addonEnglish, modeSettings, heroList, modeSources] = await Promise.all([
  read(poolPath), read(itemPath), read(languagePath), read(modeLanguagePath),
  locale('schinese'), locale('english'),
  read(modeSettingsPath), readFile(resolve(addon, 'herolist.txt'), 'utf8'),
  Promise.all(['npc_items_custom.txt', 'npc_abilities_override.txt', 'npc_items_levels_override.txt']
    .map((path) => readFile(resolve(addon, path), 'utf8'))),
])
const items = { ...ordinary.items, ...snapshot.items }
const { heroes, enhancementSlotCount, details } = extractMidwayCatalog({
  items, pool, heroList, itemSource, modeSources, languageSource, modeLanguage, addonLanguage, addonEnglish, modeSettings,
})
// These Windows server revisions initialize purchase_extra_data.socket_count
// with the verified recursive material counter.
const verifiedSocketRevisions = { '7023': '11328685', '7026': '11333096', '7033': '11340912', '7035': '11345861', '7041': '11354427', '7044': '11357690' }
if (!['7014', '7016'].includes(build) && verifiedSocketRevisions[build] !== sourceRevision) {
  for (const name of Object.keys(enhancementSlotCount)) enhancementSlotCount[name] = null
  console.log(`Equipment socket capacity is unverified for client build ${build}.`)
}

const portraitPath = (id) => `panorama/images/heroes/${id}_png`
await extract(heroes.map(({ id }) => `${portraitPath(id)}.vtex_c`), true)
const destination = new URL('../public/heroes/', import.meta.url)
const portraits = await Promise.all(heroes.map(async ({ id }) => {
  const image = await readFile(resolve(scratch, `${portraitPath(id)}.png`))
  if (image.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') throw new Error(`Invalid hero portrait for ${id}`)
  return { id, image }
}))
if ((await readVersion()) !== info) throw new Error('The local client changed during Midway catalog extraction. Run the update again.')
await mkdir(destination, { recursive: true })
for (const { id, image } of portraits) {
  await writeFile(new URL(`${id}.png`, destination), image)
}
const overrides = Object.fromEntries(Object.entries(details).filter(([name, info]) =>
  info === null || JSON.stringify(info) !== JSON.stringify(items[name].details)))
await writeFile(catalogPath, JSON.stringify({ build, sourceRevision, patch: ordinary.meta.patch, heroes, enhancementSlotCount, details: overrides }, null, 2) + '\n')
const confirmed = Object.values(enhancementSlotCount).filter((count) => count !== null).length
console.log(`Build ${build} · ${heroes.length} hero pools and portraits · ${confirmed}/${Object.keys(enhancementSlotCount).length} confirmed socket capacities`)
