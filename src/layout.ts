import type { Edge, Node, XYPosition } from '@xyflow/react'
import type { ElkNode } from 'elkjs'
import { itemLabel, traceItem } from './graph.ts'
import type { RouteTarget } from './tabs.ts'
import type { Visibility } from './purchase.ts'
import type { EquipmentGraph, Item, RecipeChoices, Recipes, Relation } from './graph.ts'
import { balanceLayout, compactLeaves, parentStripHeight } from './balance-layout.ts'
import { craftStage, type CraftStage } from './catalog.ts'
import { recipeLayers } from './recipe-layers.ts'

export type Focus = 'selected' | 'upstream' | 'downstream'
export type Owner = { name: string; label: string; color: string; number: number }
export type RecipeUse = { owner: Owner; variant: number; count: number }
type Ownership = { owners?: Owner[]; dim?: boolean }
export type EquipmentNode = Node<Ownership & {
  item: Item; stage: CraftStage; focus: Focus; quantities?: number[]; quantityLabel?: string
  target?: Owner; variants?: Map<number, Owner[]>
  parents?: Item[]
  inspected?: boolean
}, 'equipment'>
export type EquipmentEdge = Edge<{
  uses?: RecipeUse[]
  endpoints?: string
  dim?: boolean
  relation: Relation
  points: XYPosition[]
  focus: 'upstream' | 'downstream'
}, 'recipe'>

export const nodeWidth = 146
export const nodeHeight = 52
const elk = import('elkjs/lib/elk.bundled.js').then(({ default: ELK }) => new ELK())

export async function getLayout(graph: EquipmentGraph, selected: string, choices: RecipeChoices = new Map()) {
  const { upstream, downstream, edges: paths, activeRecipes } = traceItem(graph, selected, choices)
  const names = [selected, ...upstream, ...downstream]
  const relations = graph.edges.filter(({ id }) => paths.has(id)).map((edge) => ({
    ...edge,
    counts: [activeRecipes[edge.target][0].find(({ item }) => item === edge.source)!.count],
  }))
  const drawing = await draw(graph, names, relations, activeRecipes, upstream, selected)
  const recipeItems = names.slice(0, upstream.size + 1).filter((name) => graph.recipes[name]?.length > 1)
  return { ...drawing, upstream: upstream.size, downstream: downstream.size, recipeItems, choices }
}

async function draw(graph: EquipmentGraph, names: string[], relations: Relation[], activeRecipes: Recipes,
  upstream: Set<string>, selected?: string) {
  const layers = recipeLayers(selected, names, relations, activeRecipes)
  const top = Math.min(...layers.values())
  const result: ElkNode = await (await elk).layout({
    id: 'equipment',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': 'UP',
      ...(!selected && { 'elk.separateConnectedComponents': 'false' }),
      'elk.edgeRouting': 'SPLINES',
      'elk.layered.edgeRouting.splines.mode': 'CONSERVATIVE_SOFT',
      'elk.spacing.nodeNode': '18',
      'elk.layered.spacing.nodeNodeBetweenLayers': '40',
      'elk.layered.spacing.edgeNodeBetweenLayers': '8',
      'elk.layered.spacing.edgeEdgeBetweenLayers': '8',
      'elk.layered.layering.strategy': 'INTERACTIVE',
      'elk.layered.crossingMinimization.strategy': 'LAYER_SWEEP',
      'elk.layered.nodePlacement.strategy': 'BRANDES_KOEPF',
      'elk.layered.nodePlacement.bk.fixedAlignment': 'BALANCED',
    },
    children: names.map((id) => ({
      id,
      x: 0,
      y: (layers.get(id)! - top) * (nodeHeight + 40),
      width: nodeWidth,
      height: nodeHeight,
    })),
    edges: relations.map(({ id, source, target }) => ({ id, sources: [source], targets: [target] })),
  })
  const originalRoutes = new Map(result.edges?.map(({ id, sections }) => [id, sections?.[0]]))
  const routed = relations.map((relation) => {
    const route = originalRoutes.get(relation.id)
    if (!route) throw new Error(`Missing route for ${relation.id}`)
    return { ...relation, points: [route.startPoint, ...(route.bendPoints ?? []), route.endPoint] }
  })
  const ranked = (result.children ?? []).map(({ id, x = 0, y = 0 }) => ({ id, x, y }))
  const { positions, routes, heights } = balanceLayout(ranked, routed, selected ?? names[0], nodeWidth, nodeHeight, ({ source, target }) => {
    if (activeRecipes[target].length > 1) return false
    const ingredients = activeRecipes[target][0].filter(({ item }) => !graph.items.get(item)?.scroll)
    return ingredients.length === 1 && ingredients[0].item === source
  }, !selected)
  const nodes: EquipmentNode[] = ranked.map(({ id }) => {
    const item = graph.items.get(id)!
    return {
      id,
      type: 'equipment',
      position: positions.get(id)!,
      width: nodeWidth,
      height: heights.get(id)!,
      ariaLabel: itemLabel(item),
      ariaRole: 'button',
      zIndex: id === selected ? 3 : 2,
      data: {
        item,
        stage: craftStage(graph, id, 'midway'),
        focus: id === selected ? 'selected' : upstream.has(id) ? 'upstream' : 'downstream',
      },
    }
  })
  const edges: EquipmentEdge[] = relations.map((relation) => {
    const { id, source, target } = relation
    return {
      id,
      source,
      target,
      type: 'recipe',
      data: {
        relation,
        points: routes.get(id)!,
        focus: target === selected || upstream.has(target) ? 'upstream' : 'downstream',
      },
    }
  })
  return { nodes: selected ? withQuantities(nodes, edges) : nodes, edges }
}

function withQuantities(nodes: EquipmentNode[], edges: EquipmentEdge[]) {
  const labels = new Map(nodes.map(({ id, data }) => [id, itemLabel(data.item)]))
  const uses = new Map<string, { label: string; count: number }[]>()
  for (const { source, target, data } of edges) {
    if (!data || data.dim) continue
    const label = labels.get(target)!
    const list = uses.get(source) ?? []
    if (data.uses) {
      for (const { owner, variant, count } of data.uses) {
        list.push({ label: `${owner.label}路线 · ${label}配方 ${variant + 1}`, count })
      }
    } else list.push({ label, count: data.relation.counts[0] })
    uses.set(source, list)
  }
  return nodes.map((node) => {
    const list = uses.get(node.id) ?? []
    const repeated = [...new Set(list.map(({ count }) => count).filter((n) => n > 1))].sort((a, b) => a - b)
    const quantities = repeated.length ? repeated : undefined
    const quantityLabel = quantities ? list.map(({ label, count }) => `${label}需要 ${count} 件`).join('，') : undefined
    const { parents } = node.data
    const ariaLabel = [labels.get(node.id), quantityLabel, node.data.owners?.map((o) => o.label).join('、'),
      parents && '直接合成：' + parents.map(itemLabel).join('、')].filter(Boolean).join('，')
    return { ...node, ariaLabel, data: { ...node.data, quantities, quantityLabel } }
  })
}

// 每个目标单独遍历，保留下游自动选中的实际配方。只合并几何路径，不合计不同路线的需求。
export type FusionLayout = { nodes: EquipmentNode[]; edges: EquipmentEdge[]; owners: Owner[]; targets: RouteTarget[] }

export async function getFusionLayout(graph: EquipmentGraph, targets: RouteTarget[], visibility?: Visibility,
  full?: FusionLayout): Promise<FusionLayout> {
  if (visibility) {
    if (full?.targets !== targets) full = await getFusionLayout(graph, targets)
    if (!visibility.hidden.length && !visibility.blocked.some(row => row.length)) return full
  }
  const hidden = new Set(visibility?.hidden)
  const owners = targets.map(({ name, colorIndex }, i) => ({
    name, label: itemLabel(graph.items.get(name)!), number: i + 1,
    color: `hsl(${(12 + (colorIndex ?? i) * 137.508) % 360} 80% var(--route-lightness, 72%))`,
  }))
  const members = new Map<string, Owner[]>()
  const uses = new Map<string, RecipeUse[]>()
  const variants = new Map<string, Map<number, Owner[]>>()
  const recipes: Recipes = {}
  const byName = new Map(owners.map((owner) => [owner.name, owner]))
  const names = new Set(targets.filter(t => !hidden.has(t.name)).map(t => t.name))
  targets.forEach(({ name, choices }, i) => {
    if (hidden.has(name)) return
    const owner = owners[i]
    const trace = traceItem(graph, name, choices ?? new Map())
    if (hidden.size || visibility?.blocked[i]?.length) {
      const blocked = new Set(visibility?.blocked[i])
      const paths = new Set<string>()
      for (const up of [true, false]) {
        const seen = up ? trace.upstream : trace.downstream
        seen.clear()
        const queue = new Set([name])
        for (const key of queue) {
          for (const edge of (up ? graph.incoming : graph.outgoing).get(key)!) {
            const next = up ? edge.source : edge.target
            if (!trace.edges.has(edge.id) || blocked.has(edge.id) || hidden.has(next)) continue
            paths.add(edge.id)
            seen.add(next)
            queue.add(next)
          }
        }
      }
      trace.edges = paths
    }
    for (const id of [name, ...trace.upstream, ...trace.downstream]) {
      names.add(id)
      const group = members.get(id) ?? []
      group.push(owner)
      members.set(id, group)
    }
    for (const [target, [recipe]] of Object.entries(trace.activeRecipes)) {
      if (target !== name && !trace.upstream.has(target) && !trace.downstream.has(target)) continue
      const variant = graph.recipes[target].indexOf(recipe)
      const groups = variants.get(target) ?? new Map<number, Owner[]>()
      if (!groups.has(variant)) {
        groups.set(variant, [])
        const alternatives = recipes[target] ??= []
        alternatives.push(recipe)
      }
      groups.get(variant)!.push(owner)
      variants.set(target, groups)
      for (const { item, count } of recipe) {
        const id = `${item}:${target}`
        if (!trace.edges.has(id)) continue
        const list = uses.get(id) ?? []
        list.push({ owner, variant, count })
        uses.set(id, list)
      }
    }
  })
  const relations = graph.edges.filter(({ id }) => uses.has(id)).map((edge) => ({
    ...edge, counts: [...new Set(uses.get(edge.id)!.map(({ count }) => count))],
  }))
  const visibleOwners = owners.filter(o => !hidden.has(o.name))
  if (!names.size) return { nodes: [] as EquipmentNode[], edges: [] as EquipmentEdge[], owners: visibleOwners, targets }
  const { nodes, edges } = full
    ? projectFusion(full, names, uses)
    : await draw(graph, [...names], relations, recipes, new Set())
  // 只统计融合图内的直接出边，按成品在画布上的左右位置排列。共享路线不重复计数。
  const positions = new Map(nodes.map(({ id, position }) => [id, position.x]))
  for (const node of nodes) {
    const target = byName.get(node.id)
    const direct = graph.outgoing.get(node.id)!.filter(({ id }) => uses.has(id))
    const parents = direct.length > 1 && (full ? node.data.parents : !graph.incoming.get(node.id)!.some(({ id }) => uses.has(id)))
      ? direct.map(({ target }) => graph.items.get(target)!).sort((a, b) => positions.get(a.name)! - positions.get(b.name)!)
      : undefined
    node.height = nodeHeight + (parents ? parentStripHeight : 0)
    // 固定尺寸来自布局。保留 React Flow 已测的连接点，避免更新数据时卸载再创建 SVG 路径。
    node.measured = { width: nodeWidth, height: node.height }
    node.data = { ...node.data, parents, target, owners: members.get(node.id), variants: variants.get(node.id) }
    if (target) node.zIndex = 3
  }
  for (const edge of edges) {
    edge.data!.uses = uses.get(edge.id)
    edge.data!.endpoints = itemLabel(graph.items.get(edge.source)!) + ' → ' + itemLabel(graph.items.get(edge.target)!)
  }
  return { nodes: withQuantities(nodes, edges), edges, owners: visibleOwners, targets }
}

// 每次都从未裁剪的几何快照投影，不把上一次的收缩量累加到下一次。
function projectFusion(full: FusionLayout, names: Set<string>, uses: Map<string, RecipeUse[]>) {
  const retained = full.edges.filter(edge => uses.has(edge.id))
  const shifts = compactLeaves(full.nodes, full.edges, retained, names, nodeWidth, nodeHeight)
  const nodes = full.nodes.filter(node => names.has(node.id)).map(node => ({
    ...node, position: { ...node.position, x: node.position.x + (shifts.get(node.id) ?? 0) },
  }))
  const edges = retained.map(edge => {
    const dx = shifts.get(edge.source)
    const data = edge.data!
    // 移动材料端点及其第一控制点，保留跨层曲线的避障通道和接缝切线。
    const points = dx ? data.points.map((p, i) => i < 2 ? { x: p.x + dx, y: p.y } : p) : data.points
    const counts = [...new Set(uses.get(edge.id)!.map(use => use.count))]
    return { ...edge, data: { ...data, points, relation: { ...data.relation, counts } } }
  })
  return { nodes, edges }
}

// 每个目标只沿自己的配方继续追踪，防止在共享材料处切换路线。
export function highlightFusionNodes(layout: FusionLayout, selected: ReadonlySet<string>): FusionLayout {
  if (!selected.size) return layout
  const incoming = new Map<string, EquipmentEdge[]>()
  const outgoing = new Map<string, EquipmentEdge[]>()
  for (const edge of layout.edges) {
    if (!incoming.has(edge.target)) incoming.set(edge.target, [])
    if (!outgoing.has(edge.source)) outgoing.set(edge.source, [])
    incoming.get(edge.target)!.push(edge)
    outgoing.get(edge.source)!.push(edge)
  }
  const nodes = new Set(selected)
  const edges = new Set<string>()
  // 同方向、同路线共享一次遍历。每次从当前选择重算并集，取消不误删共享路径。
  for (const links of [incoming, outgoing]) {
    const roots = new Map<Owner, Set<string>>()
    for (const node of layout.nodes) {
      if (!selected.has(node.id) || incoming.has(node.id) !== (links === incoming)) continue
      for (const owner of node.data.owners!) {
        if (!roots.has(owner)) roots.set(owner, new Set())
        roots.get(owner)!.add(node.id)
      }
    }
    for (const [owner, pending] of roots) {
      for (const id of pending) {
        for (const edge of links.get(id) ?? []) {
          if (!edge.data!.uses!.some(use => use.owner === owner)) continue
          const next = links === incoming ? edge.source : edge.target
          pending.add(next)
          nodes.add(next)
          edges.add(edge.id)
        }
      }
    }
  }
  return {
    ...layout,
    nodes: layout.nodes.map(node => ({ ...node, data: { ...node.data,
      inspected: selected.has(node.id), dim: !nodes.has(node.id) } })),
    edges: layout.edges.map(edge => ({ ...edge, data: { ...edge.data!, dim: !edges.has(edge.id) } })),
  }
}

export function focusFusion(layout: FusionLayout, focus?: string) {
  if (!focus) return layout
  const visible = new Set<string>()
  const edges = layout.edges.map((edge) => {
    const uses = edge.data!.uses!.filter(({ owner }) => owner.name === focus)
    if (uses.length) visible.add(edge.id)
    return { ...edge, data: { ...edge.data!, dim: !uses.length, uses: uses.length ? uses : edge.data!.uses } }
  })
  const nodes = layout.nodes.map((node) => {
    const active = node.data.owners!.filter(({ name }) => name === focus)
    const target = active.length && node.id !== focus ? undefined : node.data.target
    const parents = active.length
      ? node.data.parents?.filter(({ name }) => visible.has(`${node.id}:${name}`)) : node.data.parents
    return { ...node, data: { ...node.data, parents: parents?.length ? parents : undefined,
      target, dim: !active.length, owners: active.length ? active : node.data.owners } }
  })
  return { ...layout, nodes: withQuantities(nodes, edges), edges }
}
