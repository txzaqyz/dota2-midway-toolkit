import type { EquipmentGraph, Item } from './graph.ts'
import type { RouteTarget } from './tabs.ts'

// 一条路径代表一件实际物品，不能以图上去重后的节点数量计价。
type Unit = {
  route: string
  key: string
  name: string
  children: Unit[]
  covered: boolean
  done: boolean
}
export type Progress = { marked: Set<string>; expanded: Set<string>; hide: boolean }
export const emptyProgress = (): Progress => ({ marked: new Set(), expanded: new Set(), hide: false })
export type Visibility = { blocked: string[][]; hidden: string[] }

export function purchases(graph: EquipmentGraph, targets: RouteTarget[], progress: Progress,
  fee: (name: string, variant: number) => number) {
  const groups = new Map<string, Unit[]>()
  const remaining = new Map<string, { item: Item; count: number }>()
  const valid = new Set<string>()
  let fees = 0, total = 0
  const roots = targets.map(({ name, choices }) => {
    function visit(id: string, key: string, covered: boolean): Unit {
      const variants = graph.recipes[id]
      const index = choices?.get(id) ?? 0
      const variant = variants?.[index] ? index : 0
      const recipe = variants?.[variant]
      const done = covered || progress.marked.has(key)
      if (progress.marked.has(key)) valid.add(key)
      const unit: Unit = { route: name, name: id, key, covered, done, children: [] }
      if (!groups.has(id)) groups.set(id, [])
      groups.get(id)!.push(unit)
      if (!recipe?.length) {
        if (!done) {
          const item = graph.items.get(id)!
          const row = remaining.get(id) ?? { item, count: 0 }
          row.count++
          remaining.set(id, row)
          total += item.details?.cost ?? NaN
        }
      } else {
        if (!done) fees += fee(id, variant)
        for (const part of recipe) {
          for (let i = 0; i < part.count; i++)
            unit.children.push(visit(part.item, key + '/' + part.item + ':' + i, done))
        }
      }
      return unit
    }
    return visit(name, name, false)
  })
  const summarize = (units: Unit[]) => ({
    total: units.length, done: units.filter(u => u.done).length,
    undo: units.some(u => u.done && !u.covered),
    branch: units.some(u => u.done && !u.covered && u.children.length),
  })
  const counts = new Map([...groups].map(([id, units]) => [id, summarize(units)]))
  function countFor(id: string, route?: string) {
    if (!route) return counts.get(id)
    const units = groups.get(id)?.filter(u => u.route === route)
    return units?.length ? summarize(units) : undefined
  }
  const hidden = progress.hide ? [...counts].filter(([, v]) => v.done === v.total).map(([id]) => id) : []
  // 同一路线的同一条边可能有多份需求。只要还有一份没有折叠就保留。
  const blocked = roots.map(root => {
    const all = new Set<string>(), visible = new Set<string>()
    function walk(unit: Unit, show: boolean) {
      const open = show && (!unit.done || unit.covered || progress.expanded.has(unit.name))
      for (const child of unit.children) {
        const edge = child.name + ':' + unit.name
        all.add(edge)
        if (open && !(progress.hide && child.done)) visible.add(edge)
        walk(child, open && !(progress.hide && child.done))
      }
    }
    walk(root, true)
    return [...all].filter(id => !visible.has(id))
  })
  const visibility = JSON.stringify({ blocked, hidden })

  function change(id: string, delta: number, route?: string): Progress {
    const marked = new Set(valid), expanded = new Set(progress.expanded)
    const units = groups.get(id)?.filter(u => !route || u.route === route) ?? []
    // 合成时先消耗已购的同种材料，转移其完整购买记录。取消合成后可恢复材料。
    function consume(unit: Unit) {
      if (marked.has(unit.key)) return
      const donor = groups.get(unit.name)?.find(other => marked.has(other.key) && !other.covered &&
        other.children.every((c,i) => c.name === unit.children[i]?.name) && other.children.length === unit.children.length &&
        ![...marked].some(key => key.startsWith(unit.key + '/')) &&
        ![...marked].some(key => other.key.startsWith(key + '/')))
      if (donor) {
        for (const key of [...marked]) {
          if (key === donor.key || key.startsWith(donor.key + '/')) {
            marked.delete(key)
            marked.add(unit.key + key.slice(donor.key.length))
          }
        }
      } else unit.children.forEach(consume)
    }
    if (delta > 0) {
      for (const unit of units.filter(u => !u.done).slice(0, delta)) {
        marked.add(unit.key)
        unit.children.forEach(consume)
      }
      expanded.delete(id)
    } else {
      for (const unit of units.filter(u => u.done && !u.covered).reverse().slice(0, -delta))
        marked.delete(unit.key)
    }
    return { ...progress, marked, expanded }
  }
  return { counts, countFor, remaining: [...remaining.values()], total: total + fees, fees, visibility, valid, change }
}
export type PurchasePlan = ReturnType<typeof purchases>
