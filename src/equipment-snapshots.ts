import type { MidwayHero } from './catalog.ts'
import { createDisplayGraph } from './graph.ts'
import type { Item, Recipes } from './graph.ts'
import { withMidwayProfiles } from './item-mode.ts'

type Version = { build: string; patch: string; sourceRevision?: string }
type Snapshot = { meta: Version; items: Record<string, Item>; recipes: Recipes }
type ModeCatalog = Version & {
  heroes: MidwayHero[]
  details: Record<string, Item['details'] | null>
  enhancementSlotCount: Record<string, number | null>
}

function sameVersion(left: Version, right: Version) {
  return left.build === right.build && left.patch === right.patch && left.sourceRevision === right.sourceRevision
}

type Shop = {
  catalogVersion: Version
  extra: Record<string, Item>
  common: string[]
  pools: Record<string, { direct: string[]; components: string[]; limitedUpgrades: string[] }>
}

export function loadEquipmentSnapshots(ordinary: Snapshot, midway: Snapshot, catalog: ModeCatalog, shop?: Shop) {
  const mode = sameVersion(ordinary.meta, midway.meta) ? midway : undefined
  const profiles = mode && sameVersion(mode.meta, catalog) ? catalog : undefined
  const active = profiles && shop && sameVersion(profiles, shop.catalogVersion)
    && profiles.heroes.every(hero => shop.pools[hero.id]) ? shop : undefined
  const items = { ...active?.extra, ...ordinary.items, ...mode?.items }
  return {
    graph: createDisplayGraph(profiles ? withMidwayProfiles(items, profiles.details, profiles.enhancementSlotCount) : items,
      { ...ordinary.recipes, ...mode?.recipes }),
    midwayHeroes: profiles?.heroes.map((hero): MidwayHero => {
      if (!active) return hero
      const { direct, components, limitedUpgrades } = active.pools[hero.id]
      const pool = new Set([...direct, ...components, ...active.common, ...limitedUpgrades])
      return { ...hero, items: [...pool] }
    }) ?? [],
  }
}
