import { captureGear, restoreGear } from './loadouts.ts'
import type { EquipmentGraph } from './graph.ts'
import { fusionId, type RouteTarget } from './tabs.ts'
import { emptyProgress, type Progress } from './purchase.ts'

export type SetContext = { hero: string; id?: string }
const key = 'midway.purchase.v1'

export function readMatch(graph: EquipmentGraph) {
  try {
    const data = JSON.parse(sessionStorage.getItem(key) ?? 'null')
    if (!data?.gear?.length || !Array.isArray(data.marked) || !data.marked.length) return
    const { targets, warnings } = restoreGear(graph, data.gear)
    if (!targets.length || warnings.length) return
    const fusion = targets.map((t, i) => ({ ...t, colorIndex: data.gear[i].colorIndex }))
    const tabs = { fusion, open: [...targets.map(t => t.name), fusionId], active: fusionId,
      choices: Object.fromEntries(targets.filter(t => t.choices).map(t => [t.name, t.choices!])) }
    return { tabs, context: data.context as SetContext | undefined, progress: {
      ...emptyProgress(), marked: new Set<string>(data.marked.filter((k: unknown) => typeof k === 'string')),
    } }
  } catch { return }
}

export function saveMatch(graph: EquipmentGraph, targets?: RouteTarget[], progress?: Progress, context?: SetContext) {
  try {
    if (!targets || !progress?.marked.size) sessionStorage.removeItem(key)
    else {
      const gear = targets.map(t => ({ ...captureGear(graph, t.name, t.choices), colorIndex: t.colorIndex }))
      sessionStorage.setItem(key, JSON.stringify({ gear, context, marked: [...progress.marked] }))
    }
    return true
  } catch { return false }
}
