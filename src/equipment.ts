import ordinary from './equipment.json' with { type: 'json' }
import midway from './midway.json' with { type: 'json' }
import midwayCatalog from './midway-catalog.json' with { type: 'json' }
import shop from './midway-shop.json' with { type: 'json' }
import type { Item, Recipes } from './graph'
import { loadEquipmentSnapshots } from './equipment-snapshots.ts'

export const { graph, midwayHeroes } = loadEquipmentSnapshots(ordinary,
  { ...midway, items: midway.items as Record<string, Item> }, midwayCatalog,
  { ...shop, extra: shop.extra as Record<string, Item> })
export const meta: { patch: string; build: string; sourceRevision?: string; trackerCommit?: string } = ordinary.meta
export const equipmentSource = meta.trackerCommit
  ? `https://github.com/SteamTracking/GameTracking-Dota2/tree/${meta.trackerCommit}`
  : 'https://steamdb.info/app/570/patchnotes/'
export { midwayLabel } from './item-mode.ts'

// 图纸在显示图里已过滤，直接按原始配方同序号计费。
export function scrollFee(name: string, variant: number) {
  const recipe = ((midway.recipes as Recipes)[name] ?? (ordinary.recipes as Recipes)[name])?.[variant]
  if (!recipe) return NaN
  return recipe.reduce((sum, part) => {
    const item = (midway.items as Record<string, Item>)[part.item] ?? (ordinary.items as Record<string, Item>)[part.item]
    return item?.scroll ? sum + (item.details?.cost ?? NaN) * part.count : sum
  }, 0)
}
