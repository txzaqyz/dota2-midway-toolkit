import type { RecipeChoices } from './graph.ts'

export const fusionId = 'fusion-1'
export type RouteTarget = { name: string; choices?: RecipeChoices; colorIndex?: number }
type TabState = {
  open: string[]
  active?: string
  choices?: Record<string, RecipeChoices>
  fusion?: RouteTarget[]
}
type TabAction =
  | { type: 'select' | 'close'; name: string }
  | { type: 'catalog' }
  | { type: 'closeAll' }
  | { type: 'merge' }
  | { type: 'recipe'; name: string; choices: RecipeChoices }
  | { type: 'batch'; names: string[] }
  | { type: 'restore'; targets: RouteTarget[] }

export function updateTabs(state: TabState, action: TabAction): TabState {
  const { active: previous, ...rest } = state
  if (action.type === 'closeAll') return { open: [] }
  if (action.type === 'catalog') return rest
  if (action.type === 'merge') {
    const names = state.open.filter(id => id !== fusionId)
    if (names.length < (state.fusion ? 1 : 2)) return state
    const old = state.fusion ?? []
    if (old.length === names.length && old.every((t, i) => t.name === names[i] && t.choices === state.choices?.[t.name])) {
      return { ...state, active: fusionId }
    }
    const colors = new Map(old.map(t => [t.name, t.colorIndex]))
    const reserved = new Set(names.map(name => colors.get(name)))
    let free = 0
    const fusion = names.map(name => {
      while (reserved.has(free)) free++
      return { name, choices: state.choices?.[name], colorIndex: colors.get(name) ?? free++ }
    })
    return { ...state, open: [...names, fusionId], active: fusionId, fusion }
  }
  if (action.type === 'recipe') {
    return { ...state, choices: { ...state.choices, [action.name]: action.choices } }
  }
  if (action.type === 'restore') {
    if (!action.targets.length) return state
    const names = action.targets.map(target => target.name)
    const restored = new Set(names)
    const choices = { ...state.choices }
    for (const target of action.targets) {
      if (target.choices?.size) choices[target.name] = target.choices
      else delete choices[target.name]
    }
    return updateTabs({ ...state, choices, open: state.open.filter(id => !restored.has(id)) }, { type: 'batch', names })
  }
  if (action.type === 'batch') {
    if (!action.names.length) return state
    const open = new Set([...state.open, ...action.names])
    if (open.delete(fusionId)) open.add(fusionId)
    return { ...state, open: [...open], active: action.names[0] }
  }

  const index = state.open.indexOf(action.name)
  if (action.type === 'select') {
    return index < 0 ? updateTabs(state, { type: 'batch', names: [action.name] }) : { ...state, active: action.name }
  }
  if (index < 0) return state

  const open = state.open.filter((name) => name !== action.name)
  if (!open.length) return { open }
  const active = previous === action.name ? open[index] ?? open[index - 1] : previous
  if (rest.choices?.[action.name]) {
    rest.choices = { ...rest.choices }
    delete rest.choices[action.name]
  }
  if (action.name === fusionId) delete rest.fusion
  return active ? { ...rest, open, active } : { ...rest, open }
}
