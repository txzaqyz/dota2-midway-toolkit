import { pinyin } from 'pinyin-pro'
import { itemLabel } from './graph.ts'
import type { Item } from './graph.ts'
import { createIndexedSearch, normalizeQuery } from './search-index.ts'

export function buildSearchKeys(items: Pick<Item, 'name' | 'label' | 'level'>[]) {
  return Object.fromEntries<string[]>(items.map((item) => {
    const label = itemLabel(item)
    const syllables = pinyin(label, { toneType: 'none', type: 'array', nonZh: 'consecutive', v: true })
      .map((part) => part.replace(/[^\p{L}\p{N}]/gu, ''))
    return [item.name, [normalizeQuery(label), normalizeQuery(syllables.join('')),
      normalizeQuery(syllables.map((part) => part.slice(0, 1)).join(''))]]
  }))
}

export function createEquipmentSearch(items: Item[]) {
  return createIndexedSearch(items, buildSearchKeys(items))
}
