import { itemLabel, traceItem, type EquipmentGraph, type RecipeChoices, type Recipes } from './graph.ts'
import type { RouteTarget } from './tabs.ts'

export const storageKey = 'midway.loadouts.v1'
export type SavedGear = { name: string; id: number; label: string; recipes: Record<string, string> }
export type Loadout = { id: string; title: string; hero: string; gear: SavedGear[] }

export function loadoutId() {
  return crypto.getRandomValues(new Uint32Array(4)).join('-')
}

// 覆盖目标由英雄和存档 ID 共同确定，同名新套装不替换旧记录。
export function saveDraft(sets: Loadout[], draft: Loadout, overwrite?: string) {
  const title = draft.title.trim()
  if (!draft.hero || !title || !draft.gear.length) throw new Error('请选择英雄、填写名称并添加装备')
  if (overwrite && !sets.some(s => s.id === overwrite && s.hero === draft.hero)) {
    throw new Error('请选择当前英雄已有的套装')
  }
  const id = overwrite || draft.id
  return id ? sets.map(s => s.id === id ? { ...draft, title, id } : s)
    : [{ ...draft, title, id: loadoutId() }, ...sets]
}

export function readStorage() {
  try {
    return decodeLoadouts(localStorage.getItem(storageKey))
  } catch {
    return null
  }
}

export function writeStorage(previous: Loadout[], next: Loadout[]) {
  if (JSON.stringify(readStorage()) !== JSON.stringify(previous)) return '本地套装已发生变化，请刷新页面后重试。'
  try {
    localStorage.setItem(storageKey, JSON.stringify(next))
    return ''
  } catch {
    return '写入失败，请检查浏览器的本地存储权限和可用空间。'
  }
}

export function selectionGear(graph: EquipmentGraph, selection: Set<string>, source?: Loadout,
  choices?: Record<string, RecipeChoices>) {
  const saved = new Map(source?.gear.map(g => [g.name, g]))
  return [...selection].map(name => {
    const gear = saved.get(name)
    return gear && gear.id === graph.items.get(name)?.id ? gear : captureGear(graph, name, choices?.[name])
  })
}

export function decodeLoadouts(raw: string | null): Loadout[] {
  if (raw === null) return []
  const data = JSON.parse(raw)
  const text = (v: unknown) => typeof v === 'string' && !!v.trim()
  if (!Array.isArray(data) || !data.every(s => text(s?.id) && text(s.title) && text(s.hero) &&
    Array.isArray(s.gear) && s.gear.every((g: SavedGear) => text(g?.name) && Number.isInteger(g.id) &&
      text(g.label) && g.recipes && typeof g.recipes === 'object' && !Array.isArray(g.recipes) &&
      Object.values(g.recipes).every(text))) || new Set(data.map(s => s.id)).size !== data.length) {
    throw new Error('套装格式异常')
  }
  return data
}

function signature(recipe: Recipes[string][number]) {
  return recipe.map(({ item, count }) => item + ':' + count).sort().join('|')
}

export function captureGear(graph: EquipmentGraph, name: string, choices: RecipeChoices = new Map()): SavedGear {
  const item = graph.items.get(name)!
  const recipes: Record<string, string> = {}
  // 保留切换分支前选择过的配方，并记录当前多配方节点的实际默认方案。
  for (const [key, index] of choices) {
    const recipe = graph.recipes[key]?.[index]
    if (recipe) recipes[key] = signature(recipe)
  }
  const { activeRecipes } = traceItem(graph, name, choices)
  for (const [key, [recipe]] of Object.entries(activeRecipes)) {
    if (graph.recipes[key].length > 1) recipes[key] = signature(recipe)
  }
  return { name, id: item.id, label: itemLabel(item), recipes }
}

export function restoreGear(graph: EquipmentGraph, gear: SavedGear[]) {
  const targets: RouteTarget[] = []
  const warnings: string[] = []
  const seen = new Set<string>()
  for (const saved of gear) {
    if (seen.has(saved.name)) continue
    seen.add(saved.name)
    if (graph.items.get(saved.name)?.id !== saved.id) {
      warnings.push(saved.label + ' 已移除或 ID 已变，打开时跳过')
      continue
    }
    const choices = new Map<string, number>()
    for (const [key, value] of Object.entries(saved.recipes)) {
      const variants = graph.recipes[key]
      const index = Array.isArray(variants) ? variants.findIndex(r => signature(r) === value) : -1
      if (index >= 0) choices.set(key, index)
      else warnings.push(saved.label + ' 的配方已变，失效选项使用默认方案')
    }
    targets.push({ name: saved.name, choices })
  }
  return { targets, warnings: [...new Set(warnings)] }
}

export function moveGear(gear: SavedGear[], from: number, to: number) {
  const next = [...gear]
  next.splice(to, 0, ...next.splice(from, 1))
  return next
}
