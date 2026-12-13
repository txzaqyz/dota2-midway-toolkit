import type { RecipeChoices } from './graph.ts'

export type RouteTarget = { name: string; choices?: RecipeChoices }
type TabState = {
  open: string[]
  active?: string
  choices?: Record<string, RecipeChoices>
  fusions?: Record<string, RouteTarget[]>
}
type TabAction =
  | { type: 'select' | 'close'; name: string }
  | { type: 'catalog' }
  | { type: 'closeAll' }
  | { type: 'merge'; name: string }
  | { type: 'recipe'; name: string; choices: RecipeChoices }
  | { type: 'batch'; names: string[] }

export function updateTabs(state: TabState, action: TabAction): TabState {
  const { active: previous, ...rest } = state
  if (action.type === 'closeAll') return { open: [] }
  if (action.type === 'catalog') return rest
  if (action.type === 'merge') {
    const targets = state.open.filter((id) => !state.fusions?.[id])
      .map((name) => ({ name, choices: state.choices?.[name] }))
    if (targets.length < 2 || state.open.includes(action.name)) return state
    return { ...state, open: [...state.open, action.name], active: action.name,
      fusions: { ...state.fusions, [action.name]: targets } }
  }
  if (action.type === 'recipe') {
    return { ...state, choices: { ...state.choices, [action.name]: action.choices } }
  }
  if (action.type === 'batch') {
    if (!action.names.length) return state
    return { ...state, open: [...new Set([...state.open, ...action.names])], active: action.names[0] }
  }

  const index = state.open.indexOf(action.name)
  if (action.type === 'select') {
    const open = index < 0 ? [...state.open, action.name] : state.open
    return { ...state, open, active: action.name }
  }
  if (index < 0) return state

  const open = state.open.filter((name) => name !== action.name)
  if (!open.length) return { open }
  const active = previous === action.name ? open[index] ?? open[index - 1] : previous
  if (rest.choices?.[action.name]) {
    rest.choices = { ...rest.choices }
    delete rest.choices[action.name]
  }
  if (rest.fusions?.[action.name]) {
    rest.fusions = { ...rest.fusions }
    delete rest.fusions[action.name]
  }
  return active ? { ...rest, open, active } : { ...rest, open }
}
