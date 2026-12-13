import type { Recipes, Relation } from './graph.ts'

// A recipe can share a row only when contracting its ingredients leaves a DAG.
function orderGroups(groups: Map<string, string>, relations: Relation[]) {
  const outgoing = new Map([...new Set(groups.values())].map((id) => [id, new Set<string>()]))
  const incoming = new Map([...outgoing.keys()].map((id) => [id, new Set<string>()]))
  for (const { source, target } of relations) {
    const from = groups.get(source)!
    const to = groups.get(target)!
    if (from === to) return undefined
    outgoing.get(from)!.add(to)
    incoming.get(to)!.add(from)
  }

  const remaining = new Map([...incoming].map(([id, parents]) => [id, parents.size]))
  const order = [...incoming].filter(([, parents]) => parents.size === 0).map(([id]) => id)
  for (let index = 0; index < order.length; index++) {
    for (const next of outgoing.get(order[index])!) {
      const count = remaining.get(next)! - 1
      remaining.set(next, count)
      if (count === 0) order.push(next)
    }
  }
  return order.length === outgoing.size ? { order, incoming, outgoing } : undefined
}

export function recipeLayers(selected: string | undefined, visitOrder: string[], relations: Relation[], recipes: Recipes) {
  let groups = new Map(visitOrder.map((id) => [id, id]))
  let dag = orderGroups(groups, relations)!
  const sources = new Map<string, Set<string>>()
  for (const { source, target } of relations) {
    if (!sources.has(target)) sources.set(target, new Set())
    sources.get(target)!.add(source)
  }

  function align(siblings: Iterable<string>) {
    const members = new Set([...siblings].map((item) => groups.get(item)!))
    if (members.size < 2) return true
    const first = members.values().next().value!
    const trial = new Map([...groups].map(([item, group]) => [item, members.has(group) ? first : group]))
    const merged = orderGroups(trial, relations)
    if (!merged) return false
    groups = trial
    dag = merged
    return true
  }

  // visitOrder starts at the selection, then visits ingredients and upgrades breadth-first.
  for (const item of visitOrder) {
    const visible = sources.get(item)
    if (!visible || align(visible)) continue
    // Alternatives may use an item both directly and through an intermediate.
    for (const variant of recipes[item] ?? []) {
      const ingredients = variant.map(({ item }) => item).filter((name) => visible.has(name))
      if (align(ingredients)) continue
      // Keep compatible pairs together when a shared ingredient must stay deeper.
      ingredients.forEach((ingredient, index) => {
        for (const other of ingredients.slice(index + 1)) align([ingredient, other])
      })
    }
  }

  // 融合图可能有多个终点和互不连通的分支，从各终点起算最长依赖距离。
  if (selected === undefined) {
    const depth = new Map<string, number>()
    for (const group of [...dag.order].reverse()) {
      depth.set(group, Math.max(0, ...[...dag.outgoing.get(group)!].map((next) => depth.get(next)! + 1)))
    }
    return new Map(visitOrder.map((name) => [name, depth.get(groups.get(name)!)!]))
  }
  const origin = groups.get(selected)!
  const layers = new Map([[origin, 0]])
  // Start at the target in each direction. A shared group takes the deepest
  // required tier, so every ingredient remains below the items that use it.
  for (const group of [...dag.order].reverse()) {
    const layer = layers.get(group)
    if (layer === undefined) continue
    for (const source of dag.incoming.get(group)!) {
      layers.set(source, Math.max(layers.get(source) ?? 0, layer + 1))
    }
  }
  for (const group of dag.order) {
    const layer = layers.get(group)
    if (layer === undefined || layer > 0) continue
    for (const target of dag.outgoing.get(group)!) {
      layers.set(target, Math.min(layers.get(target) ?? 0, layer - 1))
    }
  }
  return new Map(visitOrder.map((name) => [name, layers.get(groups.get(name)!)!]))
}
