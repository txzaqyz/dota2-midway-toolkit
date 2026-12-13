import type { Item } from './graph'

export function ItemIcon({ item, lazy = false }: { item: Item; lazy?: boolean }) {
  return <img className="item-icon" src={`${import.meta.env.BASE_URL}items/${item.icon}.png`}
    loading={lazy ? 'lazy' : undefined} alt="" draggable={false} />
}
