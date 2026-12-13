export type Item = {
  id: number
  name: string
  label: string
  level?: number
  icon: string
  scroll: boolean
  mode?: 'midway'
  quality?: string
  enhancementSlotCount?: number | null
  details?: ItemDetails
  midway?: { details?: ItemDetails; enhancementSlotCount: number | null }
}

type ItemDetails = {
  cost?: number
  description?: string
  lore?: string
  effects?: { title: string; text: string }[]
  stats?: { label: string; value: string }[]
  notes?: string[]
}

type Ingredient = { item: string; count: number }
export type Recipes = Record<string, Ingredient[][]>
export type RecipeChoices = ReadonlyMap<string, number>
export type Relation = { id: string; source: string; target: string; counts: number[] }

export function itemLabel(item: Pick<Item, 'label' | 'level'>) {
  return item.level ? `${item.label}（${item.level}级）` : item.label
}

export function enhancementSlotLabel(item: { mode?: 'original' | 'midway'; enhancementSlotCount?: number | null }, showZero = false) {
  const count = item.enhancementSlotCount
  if (item.mode !== 'midway' || (count === 0 && !showZero)) return undefined
  return count == null ? '未确认' : `×${count}`
}

export function createDisplayGraph(items: Record<string, Item>, recipes: Recipes) {
  const equipment = Object.fromEntries(Object.entries(items).filter(([, item]) => !item.scroll))
  const visibleRecipes: Recipes = {}
  for (const [target, variants] of Object.entries(recipes)) {
    if (items[target]?.scroll) continue
    visibleRecipes[target] = variants.map((ingredients) => {
      const totals = new Map<string, number>()
      for (const { item, count } of ingredients) {
        if (items[item]?.scroll) continue
        totals.set(item, (totals.get(item) ?? 0) + count)
      }
      return [...totals].map(([item, count]) => ({ item, count }))
    })
  }
  return createGraph(equipment, visibleRecipes)
}

export function createGraph(items: Record<string, Item>, recipes: Recipes) {
  const byName = new Map(Object.entries(items))
  const edges = new Map<string, Relation>()
  const incoming = new Map<string, Relation[]>()
  const outgoing = new Map<string, Relation[]>()
  for (const name of byName.keys()) {
    incoming.set(name, [])
    outgoing.set(name, [])
  }

  for (const [target, variants] of Object.entries(recipes)) {
    if (!byName.has(target)) throw new Error(`Unknown recipe result: ${target}`)
    for (const ingredients of variants) {
      for (const { item: source, count } of ingredients) {
        if (!byName.has(source)) throw new Error(`Unknown recipe component: ${source}`)
        const id = `${source}:${target}`
        const existing = edges.get(id)
        if (existing) {
          if (!existing.counts.includes(count)) existing.counts.push(count)
        } else {
          const edge = { id, source, target, counts: [count] }
          edges.set(id, edge)
          incoming.get(target)!.push(edge)
          outgoing.get(source)!.push(edge)
        }
      }
    }
  }

  const remaining = new Map([...incoming].map(([name, links]) => [name, links.length]))
  const ready = [...remaining].filter(([, count]) => count === 0).map(([name]) => name)
  for (let index = 0; index < ready.length; index++) {
    for (const { target } of outgoing.get(ready[index])!) {
      const count = remaining.get(target)! - 1
      remaining.set(target, count)
      if (count === 0) ready.push(target)
    }
  }
  if (ready.length !== byName.size) throw new Error('Equipment recipes contain a cycle')

  return { items: byName, recipes, edges: [...edges.values()], incoming, outgoing }
}

export type EquipmentGraph = ReturnType<typeof createGraph>

export function traceItem(graph: EquipmentGraph, id: string, choices?: RecipeChoices) {
  const edges = new Set<string>()
  const activeRecipes: Recipes = {}

  function visit(adjacency: Map<string, Relation[]>, key: 'source' | 'target') {
    const visited = new Set<string>()
    const pending = [id]
    for (let index = 0; index < pending.length; index++) {
      for (const edge of adjacency.get(pending[index]) ?? []) {
        if (choices) {
          const variants = graph.recipes[edge.target]
          const preferred = choices.get(edge.target) ?? 0
          // On the upgrade side, pick a recipe that connects to an already visible material.
          const variant = activeRecipes[edge.target]?.[0] ?? (key === 'source'
            ? variants[preferred] ?? variants[0]
            : [variants[preferred], ...variants].find((recipe) => recipe?.some(({ item }) => item === edge.source)))
          if (!variant?.some(({ item }) => item === edge.source)) continue
          activeRecipes[edge.target] = [variant]
        }
        edges.add(edge.id)
        if (visited.has(edge[key])) continue
        visited.add(edge[key])
        pending.push(edge[key])
      }
    }
    return visited
  }

  return { upstream: visit(graph.incoming, 'source'), downstream: visit(graph.outgoing, 'target'), edges, activeRecipes }
}
