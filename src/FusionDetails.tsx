import { useLayoutEffect, useRef } from 'react'
import { itemLabel } from './graph'
import type { EquipmentGraph, Item } from './graph'
import type { FusionLayout, Owner } from './layout'
import { ItemIcon } from './ItemIcon'

export function FusionLegend({ graph, owners, focus, inspecting, highlight }: {
  inspecting: boolean
  graph: EquipmentGraph
  owners: Owner[]
  focus?: string
  highlight: (name?: string) => void
}) {
  const selected = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    selected.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [focus])
  return (
    <div className="fusion-legend" role="group" aria-label="融合路线">
      <button aria-pressed={!focus && !inspecting} onClick={() => highlight()}>全部路线</button>
      <div className="route-list">
        {owners.map(({ name, number, color, label }) =>
          <button key={name} ref={focus === name ? selected : undefined} aria-pressed={focus === name} style={{ color }}
            onClick={() => highlight(focus === name ? undefined : name)}>
            <b>{number}</b><ItemIcon item={graph.items.get(name)!} />{label}
          </button>)}
      </div>
    </div>
  )
}

// 沿同一归属的边遍历，避免把不同配方在共享节点处串成虚假的路径。
export function routeCounts(layout: FusionLayout, name: string) {
  const owners = layout.nodes.find(({ id }) => id === name)!.data.owners!
  function count(reverse: boolean) {
    const related = new Set<string>()
    for (const owner of owners) {
      const links = new Map<string, string[]>()
      for (const { data, source, target } of layout.edges) {
        if (!data!.uses!.some((use) => use.owner === owner)) continue
        const [from, to] = reverse ? [target, source] : [source, target]
        const group = links.get(from) ?? []
        group.push(to)
        links.set(from, group)
      }
      const pending = new Set([name])
      for (const current of pending) {
        for (const next of links.get(current) ?? []) {
          pending.add(next)
          related.add(next)
        }
      }
    }
    return related.size
  }
  return { upstream: count(true), downstream: count(false) }
}

function OwnerNames({ owners }: { owners: Owner[] }) {
  return <div className="route-names">{owners.map(({ name, number, color, label }) =>
    <span key={name} style={{ color }}>{number} · {label}</span>)}</div>
}

export function FusionRecipes({ graph, layout, item, focus, select }: {
  graph: EquipmentGraph
  layout: FusionLayout
  item: Item
  focus?: string
  select: (item: Item) => void
}) {
  const { owners, variants, dim } = layout.nodes.find(({ id }) => id === item.name)!.data
  return (
    <section className="recipe-list" aria-label="融合配方">
      <h4>{dim ? '其他路线' : '所属路线'}</h4>
      <OwnerNames owners={owners!} />
      {variants && [...variants].map(([index, group]) => {
        const visible = group.filter(({ name }) => !focus || dim || name === focus)
        if (!visible.length) return null
        return <div key={index} className="recipe-variant">
          <h4>配方 {index + 1}</h4>
          {variants.size > 1 && <OwnerNames owners={visible} />}
          {graph.recipes[item.name][index].map(({ item: id, count }) => {
            const material = graph.items.get(id)!
            return <button key={id} onClick={() => select(material)}>
              <ItemIcon item={material} /><span>{itemLabel(material)}</span>
              {count > 1 && <b>×{count}</b>}
            </button>
          })}
        </div>
      })}
    </section>
  )
}
