import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { promisify } from 'node:util'
import { createGraph } from '../src/graph.ts'
import { readItemDefinitions, readLocalization } from './dota-data.mjs'
import { itemDetails } from './item-details.mjs'
import { extractMidway } from './midway-data.mjs'

const [game, cli] = process.argv.slice(2)
if (!game || !cli) {
  throw new Error('Usage: npm run data:midway -- <Dota 2 game directory> <Source2Viewer-CLI executable>')
}
const ordinaryPath = new URL('../src/equipment.json', import.meta.url)
const ordinary = JSON.parse(await readFile(ordinaryPath, 'utf8'))
const readVersion = () => readFile(resolve(game, 'dota/steam.inf'), 'utf8')
const info = await readVersion()
const build = info.match(/^ClientVersion=(\d+)/m)?.[1]
const sourceRevision = info.match(/^SourceRevision=(\d+)/m)?.[1]
if (!build || !sourceRevision || build !== ordinary.meta.build
  || (ordinary.meta.sourceRevision && sourceRevision !== ordinary.meta.sourceRevision)) {
  throw new Error(`Local build ${build} / ${sourceRevision} does not match the ordinary snapshot`)
}

const run = promisify(execFile)
await mkdir('.dota-source', { recursive: true })
const scratch = await mkdtemp(resolve('.dota-source', `build-${build}-`))
const vpk = resolve(game, 'dota/pak01_dir.vpk')
const addon = resolve(game, 'dota_addons/dark_carnival/scripts/npc')
const baseItems = 'scripts/npc/items.txt'
const baseLang = 'resource/localization/abilities_schinese.txt'
const modeLang = 'resource/localization/dark_carnival_game_mode_schinese.txt'
const baseIds = 'scripts/npc/npc_ability_ids.txt'
const modePool = 'scripts/dark_carnival_game_mode_item_pool'

async function extract(paths, decompile = false) {
  await run(resolve(cli), ['-i', vpk, '-f', paths.join(','), '-o', scratch, '-q', ...(decompile ? ['-d'] : [])],
    { windowsHide: true, maxBuffer: 8 * 1024 * 1024 })
}
const read = (path) => readFile(resolve(scratch, path), 'utf8')
await extract([baseItems, baseLang, modeLang, baseIds])
await extract([`${modePool}.vdata_c`], true)
const locale = (language) => readFile(resolve(addon, `../../resource/addon_${language}.txt`), 'utf8')
const [itemSource, languageSource, modeLanguage, addonLanguage, addonEnglish, pool, ids, modeSources] = await Promise.all([
  read(baseItems), read(baseLang), read(modeLang), locale('schinese'), locale('english'),
  read(`${modePool}.vdata`),
  Promise.all([read(baseIds), readFile(resolve(addon, 'npc_ability_ids_custom.txt'), 'utf8')]),
  Promise.all(['npc_items_custom.txt', 'npc_abilities_override.txt', 'npc_items_levels_override.txt'].map((file) => readFile(resolve(addon, file), 'utf8'))),
])
const mode = extractMidway({ ordinary: ordinary.items, itemSource, languageSource, modeLanguage, addonLanguage, addonEnglish, pool, ids, modeSources })
const graph = createGraph({ ...ordinary.items, ...mode.items }, { ...ordinary.recipes, ...mode.recipes })
if (new Set([...graph.items.values()].map(({ id }) => id)).size !== graph.items.size) throw new Error('Duplicate item IDs')

const definitions = readItemDefinitions(itemSource)
const tokens = readLocalization(languageSource)
for (const item of Object.values(ordinary.items)) {
  item.details = itemDetails(item.name, definitions.get(item.name), tokens, item)
}

const prefix = 'panorama/images/items/'
const imageDir = new URL('../public/items/midway/', import.meta.url)
const knownTextures = new Map(Object.entries(mode.textures))
const decompiled = [...new Set([...knownTextures.values()].map((texture) => `${prefix}${texture}_png.vtex_c`))]
await extract(decompiled, true)
const pngs = await Promise.all([...knownTextures].map(async ([icon, texture]) => {
  const file = await readFile(resolve(scratch, `${prefix}${texture}_png.png`))
  if (file.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') throw new Error(`Invalid game icon: ${texture}`)
  return [icon.replace('midway/', ''), file]
}))

if ((await readVersion()) !== info) throw new Error('The local client changed during Midway extraction. Run the update again.')
await mkdir(imageDir, { recursive: true })
await Promise.all(pngs.map(([icon, bytes]) => writeFile(new URL(`${icon}.png`, imageDir), bytes)))
const json = (value) => JSON.stringify(value, null, 2) + '\n'
await writeFile(new URL('../src/midway.json', import.meta.url), json({
  meta: { build, sourceRevision, patch: ordinary.meta.patch }, items: mode.items, recipes: mode.recipes,
}))
await writeFile(ordinaryPath, json(ordinary))
console.log(`Midway ${ordinary.meta.patch} · build ${build} · ${Object.keys(mode.items).length} added nodes · ${pngs.length} game textures`)
