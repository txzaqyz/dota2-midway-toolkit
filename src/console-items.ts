import catalog from './console-items.json' with { type: 'json' }
import { meta } from './equipment.ts'
import type { Item } from './graph.ts'
import { commandPreview } from './midway-console.ts'
import { createIndexedSearch } from './search-index.ts'
import { catalogGroups, catalogIndex, catalogItems, graph, midwayHeroes } from './midway-view.ts'
import { filterCatalog } from './catalog.ts'
import { itemLabel } from './graph.ts'
import type { CraftStage } from './catalog.ts'

if (catalog.build !== meta.build || catalog.sourceRevision !== meta.sourceRevision) {
  throw new Error('指令物品与图鉴构建不一致，请同步指令物品快照')
}
export const itemBuild = catalog.build
export const kinds = { equipment: '装备', souvenir: '纪念品', augment: '镶嵌强化' }
export type Kind = keyof typeof kinds
export const categories = {
  skill: '技能强化', souvenir: '纪念品强化', eldritch: '邪异', event: '奇遇',
  item: '物品镶嵌', tarot: '塔罗', tool: '强化工具',
}
export type Category = keyof typeof categories
export type ConsoleItem = {
  name: string
  label: string
  variant?: string
  kind: Kind
  image: string
  heroes: string[] | null
  primaryHeroes?: string[]
  categories?: Category[]
  details: NonNullable<Item['details']>
}

const equipment = catalogItems.map((gear): ConsoleItem => {
  const owners = midwayHeroes.filter(hero => hero.items.includes(gear.name)).map(hero => hero.id)
  return {
    name: gear.name, label: itemLabel(gear), kind: 'equipment', image: 'items/' + gear.icon + '.png',
    heroes: owners.length === midwayHeroes.length ? null : owners, details: gear.details ?? {},
  }
})
const others = (catalog.entries as ConsoleItem[]).filter(item => item.kind !== 'equipment')
export const items = new Map([...equipment, ...others].map(item => [item.name, item]))

export function itemSearch(keys: Record<string, string[]>) {
  const search = createIndexedSearch([...items.values()], keys)
  return (kind: Kind, hero: string, query: string, category?: Category, stages: CraftStage[] = []) => {
    const matches = search(query)
    if (kind === 'equipment') {
      const selected = midwayHeroes.find(row => row.id === hero)
      if (hero && !selected) return []
      const names = new Set(matches.map(item => item.name))
      return filterCatalog(catalogIndex, { modes: ['midway'], hero: selected, stages, uses: [] })
        .filter(item => names.has(item.name)).map(item => items.get(item.name)!)
    }
    return matches.filter(item => item.kind === kind &&
      (!hero || item.heroes === null || item.heroes.includes(hero)) &&
      (kind !== 'augment' || !category || item.categories?.includes(category)))
  }
}

export function equipmentGroups(results: ConsoleItem[]) {
  return catalogGroups(results.map(item => graph.items.get(item.name)!), true)
    .map(group => ({ label: group.label, items: group.items.map(item => items.get(item.name)!) }))
}

export function groupSouvenirs(results: ConsoleItem[], hero: string) {
  const primary: ConsoleItem[] = []
  const common: ConsoleItem[] = []
  for (const item of results) {
    // 主池也包含通用纪念品。以全量名单判定唯一归属，不能按当前搜索结果计数。
    const owner = item.heroes?.length === 1 ? item.heroes[0] : undefined
    const exclusive = owner && (!hero || owner === hero) && item.primaryHeroes?.includes(owner)
    if (exclusive) primary.push(item)
    else common.push(item)
  }
  return { primary, common }
}

export function itemCommands(names: Iterable<string>) {
  return [...new Set(names)].flatMap(name => {
    const item = items.get(name)
    const preview = commandPreview('item', name, items, [])
    return item && preview ? [{ item, ...preview }] : []
  })
}
