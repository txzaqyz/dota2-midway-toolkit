import type { Item } from './graph.ts'

type Effect = NonNullable<NonNullable<Item['details']>['effects']>[number]
type Bounds = { left: number; top: number; right: number; bottom: number }
type Size = { width: number; height: number }

export function previewEffects(effects: readonly Effect[] = []) {
  const groups = { active: [] as Effect[], passive: [] as Effect[], other: [] as Effect[] }
  for (const effect of effects) {
    const { title, text } = effect
    if (!title && !text) continue
    if (/^(?:主动|开关|切换|使用|战士|射手)[：:]/.test(title)) groups.active.push(effect)
    else if (/^(?:被动|升级)[：:]/.test(title)) groups.passive.push(effect)
    else groups.other.push(effect)
  }
  return groups
}

export const previewGap = 8
const margin = 10

export function previewPlacement(anchor: Bounds, card: Size, viewport: Size) {
  const { width, height } = viewport
  const maxHeight = Math.max(0, height - 2 * margin)
  const clamp = (value: number, max: number) => Math.max(margin, Math.min(value, max))
  const right = anchor.right + previewGap
  const left = anchor.left - previewGap - card.width
  if (right + card.width <= width - margin || left >= margin) {
    return {
      left: right + card.width <= width - margin ? right : left,
      top: clamp(anchor.top, height - margin - Math.min(card.height, maxHeight)),
      maxHeight,
    }
  }

  const above = anchor.top - previewGap - margin
  const below = height - margin - anchor.bottom - previewGap
  const placeBelow = below >= card.height || (above < card.height && below >= above)
  const available = Math.min(maxHeight, Math.max(0, placeBelow ? below : above))
  const visibleHeight = Math.min(card.height, available)
  return {
    left: clamp((anchor.left + anchor.right - card.width) / 2, width - margin - card.width),
    top: clamp(placeBelow ? anchor.bottom + previewGap : anchor.top - previewGap - visibleHeight, height - margin - visibleHeight),
    maxHeight: available,
  }
}
