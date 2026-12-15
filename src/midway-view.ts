import { graph as source, midwayHeroes as heroes, meta } from './equipment.ts'
import { createGraph, itemLabel } from './graph.ts'
import type { Item, Recipes } from './graph.ts'
import { createCatalogIndex, equipmentSeries, sortBySeriesPrice } from './catalog.ts'
import shop from './midway-shop.json' with { type: 'json' }
import rules from './midway-view.json' with { type: 'json' }

const version = rules.catalogVersion
if (rules.build !== shop.build || rules.sourceRevision !== shop.sourceRevision ||
    shop.build !== meta.build || shop.sourceRevision !== meta.sourceRevision ||
    shop.catalogVersion.build !== meta.build || shop.catalogVersion.sourceRevision !== meta.sourceRevision ||
    shop.catalogVersion.patch !== meta.patch ||
    version.build !== meta.build || version.sourceRevision !== meta.sourceRevision || version.patch !== meta.patch ||
    !heroes.length || heroes.length !== Object.keys(shop.pools).length) {
  throw new Error('奇境图鉴与商店快照不匹配，请同步装备池和图鉴规则')
}

// 图鉴与物品生成共用奇境内部名，原始快照保留用于提取和校验。
const aliases: Record<string, string> = rules.aliases
export const midwayHeroes = heroes.map(hero => ({
  ...hero, items: [...new Set(hero.items.map(name => aliases[name] ?? name))],
}))
const available = new Set(midwayHeroes.flatMap(hero => hero.items))
const overrides: Recipes = rules.overrides
const recipes: Recipes = {}
const items: Record<string, Item> = {}
for (const name of available) {
  const item = source.items.get(name)
  const profile = item?.midway ?? item
  if (!item || !profile || (!item.mode && !item.midway) || item.scroll) throw new Error('缺少奇境资料 ' + name)
  items[name] = { ...item, mode: 'midway', details: profile.details, enhancementSlotCount: profile.enhancementSlotCount }
  const variants = overrides[name] ?? source.recipes[name]
  if (variants?.length) recipes[name] = variants
}
export const graph = createGraph(items, recipes)
const collator = new Intl.Collator('zh-CN', { numeric: true })
export const catalogItems = [...graph.items.values()].sort((a, b) => collator.compare(itemLabel(a), itemLabel(b)))
export const catalogIndex = createCatalogIndex(graph, catalogItems)
const antiques = new Set(rules.antiques)
const series = equipmentSeries(graph)

export function catalogGroups(matches: Item[], split: boolean) {
  const sorted = (list: Item[]) => sortBySeriesPrice(list, series)
  if (!split) return [{ label: '', items: sorted(matches) }]
  return [
    { label: '普通装备', items: sorted(matches.filter(item => !antiques.has(item.name))) },
    { label: '古董物品', items: sorted(matches.filter(item => antiques.has(item.name))) },
  ]
}
