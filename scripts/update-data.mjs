import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { promisify } from 'node:util'
import { createGraph } from '../src/graph.ts'
import { extractEquipment, verifyVpkFile } from './dota-data.mjs'

const run = promisify(execFile)
const trackerRepository = 'SteamTracking/GameTracking-Dota2'
const mirrorRepository = 'dotabuff/d2vpkr'
const cdn = 'https://cdn.cloudflare.steamstatic.com/apps/dota2/images/dota_react/items'
const api = 'https://www.dota2.com/datafeed'
const sourcePaths = {
  itemSource: 'scripts/npc/items.txt',
  shopSource: 'scripts/shops.txt',
  languageSource: 'resource/localization/abilities_schinese.txt',
}
const pngSignature = Buffer.from('89504e470d0a1a0a', 'hex')
const iconDir = new URL('../public/items/', import.meta.url)

async function download(url) {
  const { stdout } = await run('curl', [
    '--fail', '--silent', '--show-error', '--location', '--max-time', '75',
    '--retry', '2', '--user-agent', 'EquipmentTree data importer', url,
  ], { encoding: 'buffer', maxBuffer: 64 * 1024 * 1024, windowsHide: true })
  return stdout
}

async function json(url) {
  return JSON.parse((await download(url)).toString('utf8'))
}

function commit(repository) {
  return json(`https://api.github.com/repos/${repository}/commits/master`)
}

async function onlineSources() {
  const [tracker, mirror, itemList, patchList] = await Promise.all([
    commit(trackerRepository),
    commit(mirrorRepository),
    json(`${api}/itemlist?language=schinese`),
    json(`${api}/patchnoteslist?language=english`),
  ])
  const trackerRoot = `https://raw.githubusercontent.com/${trackerRepository}/${tracker.sha}/game/dota`
  const mirrorRoot = `https://raw.githubusercontent.com/${mirrorRepository}/${mirror.sha}/dota`
  const [info, index] = await Promise.all(['steam.inf', 'pak01_dir.txt'].map(async (file) =>
    (await download(`${trackerRoot}/${file}`)).toString('utf8')))
  return {
    ...(await readSources(sourcePaths, index, (path) => download(`${mirrorRoot}/${path}`))),
    itemList,
    meta: { ...version(info, patchList.patches.at(-1).patch_number, index, sourcePaths),
      trackerCommit: tracker.sha, mirrorCommit: mirror.sha, trackedAt: tracker.commit.committer.date },
    loadIcon: (icon) => download(`${cdn}/${icon}.png`),
  }
}

function readSources(paths, index, read) {
  return Promise.all(Object.entries(paths).map(async ([key, path]) => {
    const bytes = await read(path)
    verifyVpkFile(index, path, bytes)
    return [key, bytes.toString('utf8')]
  })).then(Object.fromEntries)
}

function version(info, patch, index, paths) {
  const build = info.match(/^ClientVersion=(\d+)/m)?.[1]
  const sourceRevision = info.match(/^SourceRevision=(\d+)/m)?.[1]
  if (!build || !sourceRevision) throw new Error('Cannot read the game build or source revision')
  return { patch, build, sourceRevision,
    sourceHashes: Object.fromEntries(Object.entries(paths).map(([key, path]) => [
      key, index.match(new RegExp(`^${path.replaceAll('.', '\\.')} CRC:([a-f0-9]+)`, 'mi'))[1],
    ])),
  }
}

async function localSources(game, cli, patch) {
  if (!game || !cli || !/^\d+\.\d+[a-z]?$/.test(patch ?? '')) {
    throw new Error('Usage: npm run data:update -- --local <game directory> <Source2Viewer-CLI> <gameplay patch>')
  }
  const readVersion = () => readFile(resolve(game, 'dota/steam.inf'), 'utf8')
  const info = await readVersion()
  const archive = resolve(game, 'dota/pak01_dir.vpk')
  const paths = { ...sourcePaths, itemIdSource: 'scripts/npc/npc_ability_ids.txt' }
  await mkdir('.dota-source', { recursive: true })
  const scratch = await mkdtemp(resolve('.dota-source', 'ordinary-'))
  const files = Object.values(paths).join(',')
  const cliRun = (args) => run(resolve(cli), ['-i', archive, ...args], { maxBuffer: 8 * 1024 * 1024, windowsHide: true })
  const { stdout: index } = await cliRun(['-l', '-f', files])
  await cliRun(['-q', '-o', scratch, '-f', files])
  return {
    ...(await readSources(paths, index, (path) => readFile(resolve(scratch, path)))),
    meta: { ...version(info, patch, index, paths), source: 'client-vpk' },
    async verifyBuild() {
      if ((await readVersion()) !== info) throw new Error('The local client changed during equipment extraction. Run the update again.')
    },
    async loadIcon(icon) {
      const existing = await readFile(new URL(`${icon}.png`, iconDir)).catch((err) => {
        if (err.code !== 'ENOENT') throw err
      })
      if (existing?.subarray(0, 8).equals(pngSignature)) return existing
      const texture = `panorama/images/items/${icon}_png`
      await cliRun(['-d', '-q', '-o', scratch, '-f', `${texture}.vtex_c`])
      return readFile(resolve(scratch, `${texture}.png`))
    },
  }
}

const [option, ...args] = process.argv.slice(2)
if (option && option !== '--local') throw new Error(`Unknown data update option: ${option}`)
const { meta, loadIcon, verifyBuild, ...sources } = option === '--local' ? await localSources(...args) : await onlineSources()
const { items, recipes } = extractEquipment(sources)
const graph = createGraph(items, recipes)
if (new Set(Object.values(items).map(({ id }) => id)).size !== graph.items.size) {
  throw new Error('Duplicate Dota item IDs')
}
const icons = [...new Set(Object.values(items).map(({ icon }) => icon))].sort()
const downloaded = new Map()
const failed = []
async function downloadIcons() {
  while (icons.length) {
    const icon = icons.shift()
    try {
      const bytes = await loadIcon(icon)
      if (!bytes.subarray(0, 8).equals(pngSignature)) throw new Error('Invalid PNG signature')
      downloaded.set(icon, bytes)
    } catch (error) {
      failed.push(`${icon}: ${error.message}`)
    }
  }
}
await Promise.all(Array.from({ length: 10 }, downloadIcons))
if (failed.length) throw new Error(`Failed to download official icons:\n${failed.sort().join('\n')}`)

const dataDir = new URL('../src/', import.meta.url)
await verifyBuild?.()
await mkdir(iconDir, { recursive: true })
await Promise.all([...downloaded].map(([icon, bytes]) => writeFile(new URL(`${icon}.png`, iconDir), bytes)))
await writeFile(new URL('equipment.json', dataDir), JSON.stringify({ meta, items, recipes }, null, 2) + '\n')
console.log(`Dota ${meta.patch} · build ${meta.build} · ${graph.items.size} nodes · ${graph.edges.length} edges · ${downloaded.size} verified PNGs`)
