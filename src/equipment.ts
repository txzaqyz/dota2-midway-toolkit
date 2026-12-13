import ordinary from './equipment.json' with { type: 'json' }
import midway from './midway.json' with { type: 'json' }
import midwayCatalog from './midway-catalog.json' with { type: 'json' }
import shop from './midway-shop.json' with { type: 'json' }
import type { Item } from './graph'
import { loadEquipmentSnapshots } from './equipment-snapshots.ts'

export const { graph, midwayHeroes } = loadEquipmentSnapshots(ordinary,
  { ...midway, items: midway.items as Record<string, Item> }, midwayCatalog,
  { ...shop, extra: shop.extra as Record<string, Item> })
export const meta: { patch: string; build: string; sourceRevision?: string; trackerCommit?: string } = ordinary.meta
export const equipmentSource = meta.trackerCommit
  ? `https://github.com/SteamTracking/GameTracking-Dota2/tree/${meta.trackerCommit}`
  : 'https://steamdb.info/app/570/patchnotes/'
export { midwayLabel } from './item-mode.ts'
