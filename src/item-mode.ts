import type { Item } from './graph.ts'

export const midwayLabel = '迷乱奇境'
export type ItemMode = 'original' | 'midway'
export type ItemModeView = {
  mode: ItemMode
  details?: Item['details']
  enhancementSlotCount?: number | null
}

export function withMidwayProfiles(items: Record<string, Item>,
  details: Record<string, Item['details'] | null>, capacities: Record<string, number | null>) {
  return Object.fromEntries(Object.entries(items).map(([name, item]) => {
    if (item.scroll || !Object.hasOwn(capacities, name)) return [name, item]
    const profileDetails = Object.hasOwn(details, name) ? details[name] ?? undefined : item.details
    const midway = { details: profileDetails, enhancementSlotCount: capacities[name] }
    return [name, item.mode === 'midway' ? { ...item, ...midway } : { ...item, midway }]
  }))
}

export function itemModeViews(item: Item, modes: readonly ItemMode[]): ItemModeView[] {
  const available: ItemModeView[] = [{ mode: item.mode ?? 'original', details: item.details, enhancementSlotCount: item.enhancementSlotCount }]
  if (!item.mode && item.midway) available.push({ mode: 'midway', ...item.midway })
  const selected = available.filter(({ mode }) => modes.includes(mode))
  return selected.length ? selected : available.slice(0, 1)
}

export function itemModeLabel(mode: ItemMode) {
  return mode === 'midway' ? midwayLabel : '原版'
}

export function itemDetailViews(views: ItemModeView[]) {
  if (views.length < 2) return views
  const content = ({ details }: ItemModeView) => {
    const { description, stats, effects, lore, notes } = details ?? {}
    return JSON.stringify([description, stats, effects, lore, notes])
  }
  return content(views[0]) === content(views[1]) ? views.slice(0, 1) : views
}

const goldFormat = new Intl.NumberFormat('zh-CN')
export function formatItemPrice(price: number | null | undefined) {
  return price != null && Number.isFinite(price) && price >= 0 ? goldFormat.format(price) : undefined
}

export function itemPriceRows(views: ItemModeView[]) {
  const prices = views.map(({ mode, details }) => ({ mode, price: formatItemPrice(details?.cost) }))
  if (prices.length > 1 && prices[0].price !== prices[1].price) return prices
  return [{ mode: undefined, price: prices[0]?.price }]
}
