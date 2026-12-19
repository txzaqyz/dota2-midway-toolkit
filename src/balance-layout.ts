import type { XYPosition } from '@xyflow/react'
import type { Relation } from './graph.ts'
import { fusionSlopes } from './edge-path.ts'

type RankedNode = XYPosition & { id: string }
type RoutedEdge = Relation & { points: XYPosition[] }
export const parentStripHeight = 30

// 完整图的层、锚点和通道不变。仅当邻位腾空时，允许基础材料向仍需它的成品靠拢。
export function compactLeaves(
  nodes: { id: string; position: XYPosition; height?: number; data: { stage: string; target?: unknown } }[],
  original: { source: string; target: string }[],
  edges: { source: string; target: string; data?: { points: XYPosition[] } }[],
  visible: Set<string>, width: number, height: number,
) {
  const positions = new Map(nodes.map(n => [n.id, n.position]))
  const affected = new Set(original.filter(e => !visible.has(e.source)).map(e => e.target))
  const rows = new Map<number, typeof nodes>()
  for (const node of nodes) {
    const y = node.position.y
    if (!rows.has(y)) rows.set(y, [])
    rows.get(y)!.push(node)
  }
  const shifts = new Map<string, number>()
  for (const [y, row] of rows) {
    if (row.every(n => visible.has(n.id))) continue
    row.sort((a,b) => a.position.x - b.position.x)
    for (const [i, node] of row.entries()) {
      if (!visible.has(node.id) || node.data.target || node.data.stage !== 'base') continue
      const links = edges.filter(e => e.source === node.id)
      if (!links.some(e => affected.has(e.target))) continue
      const parents = links.map(e => positions.get(e.target)!.x)
      const x = node.position.x
      const offset = (Math.min(...parents) + Math.max(...parents)) / 2 - x
      const neighbor = row[i + Math.sign(offset)]
      if (!neighbor || visible.has(neighbor.id)) continue
      // 最多移动不到半个卡宽，即使空位两边同时收拢也不会交换次序。
      const dx = Math.sign(offset) * Math.min(Math.abs(offset), width * .35)
      const left = x + Math.min(dx, 0) - 10, right = x + width + Math.max(dx, 0) + 10
      const bottom = y + (node.height ?? height)
      const obstructed = edges.some(edge => {
        const points = edge.data!.points
        for (let j = 0; j < points.length - 1; j += 3) {
          if (points[j].y <= y || points[j+3].y >= bottom) continue
          const segment = points.slice(j, j+4)
          if (segment.some(p => p.x >= left) && segment.some(p => p.x <= right)) return true
        }
        return false
      })
      if (!obstructed) shifts.set(node.id, dx)
    }
  }
  return shifts
}

function addEdge(groups: Map<string, RoutedEdge[]>, name: string, edge: RoutedEdge) {
  const group = groups.get(name)
  if (group) group.push(edge)
  else groups.set(name, [edge])
}

function upgradeSpine(selected: string, incoming: Map<string, RoutedEdge[]>,
  outgoing: Map<string, RoutedEdge[]>, isUpgrade: (edge: RoutedEdge) => boolean) {
  const nodes = new Set([selected])
  const edges = new Set<string>()
  const longest = new Map<string, RoutedEdge[]>()
  function nextUpgrades(name: string): RoutedEdge[] {
    const remembered = longest.get(name)
    if (remembered) return remembered
    let best: RoutedEdge[] = []
    for (const edge of outgoing.get(name) ?? []) {
      if (!isUpgrade(edge)) continue
      const tail = nextUpgrades(edge.target)
      if (tail.length + 1 > best.length) best = [edge, ...tail]
    }
    longest.set(name, best)
    return best
  }

  for (const edge of nextUpgrades(selected)) {
    edges.add(edge.id)
    nodes.add(edge.target)
  }
  let ingredient = incoming.get(selected)?.find(isUpgrade)
  while (ingredient) {
    edges.add(ingredient.id)
    nodes.add(ingredient.source)
    ingredient = incoming.get(ingredient.source)?.find(isUpgrade)
  }
  return { nodes, edges }
}

// Find the ELK curve's horizontal position at the middle of a traversed row.
function xAtHeight(points: XYPosition[], height: number) {
  for (let index = 0; index + 3 < points.length; index += 3) {
    const [a, b, c, d] = points.slice(index, index + 4)
    if (height > a.y || height < d.y) continue
    const cubic = (t: number, first: number, second: number, third: number, fourth: number) =>
      (1 - t) ** 3 * first + 3 * (1 - t) ** 2 * t * second + 3 * (1 - t) * t ** 2 * third + t ** 3 * fourth
    let low = 0
    let high = 1
    for (let step = 0; step < 14; step++) {
      const mid = (low + high) / 2
      if (cubic(mid, a.y, b.y, c.y, d.y) > height) low = mid
      else high = mid
    }
    return cubic((low + high) / 2, a.x, b.x, c.x, d.x)
  }
  return points[0].x
}

export function balanceLayout(nodes: RankedNode[], edges: RoutedEdge[], selected: string,
  nodeWidth: number, nodeHeight: number, isUpgrade: (edge: RoutedEdge) => boolean, fusion = false) {
  const incoming = new Map<string, RoutedEdge[]>()
  const outgoing = new Map<string, RoutedEdge[]>()
  for (const edge of edges) {
    addEdge(incoming, edge.target, edge)
    addEdge(outgoing, edge.source, edge)
  }
  const spine = fusion ? { nodes: new Set<string>(), edges: new Set<string>() }
    : upgradeSpine(selected, incoming, outgoing, isUpgrade)
  const rowGap = 40
  const nodeGap = 20
  const laneGap = fusion ? 36 : 9
  const levels = [...new Set(nodes.map(({ y }) => y))].sort((a, b) => a - b)
  const levelIndex = new Map(levels.map((y, index) => [y, index]))
  const rowOf = new Map(nodes.map(({ id, y }) => [id, levelIndex.get(y)!]))
  const focusRow = rowOf.get(selected)!
  const rows = levels.map(() => ({
    slots: [] as { id: string; order: number; width: number; laneSource?: string }[],
    centers: new Map<string, number>(),
    anchor: undefined as string | undefined,
    parent: undefined as string | undefined,
    offset: 0,
  }))

  function branchAllowance(id: string, row: number) {
    const above = row < focusRow
    const outward = above ? outgoing : incoming
    const inward = above ? incoming : outgoing
    const seen = new Set([id])
    const pending = [id]
    const demandByRow = new Map<number, number>()
    for (let index = 0; index < pending.length; index++) {
      for (const edge of outward.get(pending[index]) ?? []) {
        const next = above ? edge.target : edge.source
        if (seen.has(next)) continue
        seen.add(next)
        pending.push(next)
        const tier = rowOf.get(next)!
        // Split the width of a shared node between the branches that reach it.
        demandByRow.set(tier, (demandByRow.get(tier) ?? 0) + 1 / inward.get(next)!.length)
      }
    }
    const widest = Math.max(1, ...demandByRow.values())
    const weight = [...demandByRow.values()].reduce((total, value) => total + value, 0)
    return Math.min(nodeWidth * 0.6, (widest - 1) * (nodeWidth + nodeGap) / 8 + Math.sqrt(weight) * 9)
  }

  for (const { id, x } of nodes) {
    const tier = rowOf.get(id)!
    const row = rows[tier]
    row.slots.push({ id, order: x + nodeWidth / 2, width: nodeWidth + nodeGap + branchAllowance(id, tier) })
    if (spine.nodes.has(id)) row.anchor = id
  }
  for (const edge of edges) {
    const sourceRow = rowOf.get(edge.source)!
    const targetRow = rowOf.get(edge.target)!
    for (let index = targetRow + 1; index < sourceRow; index++) {
      rows[index].slots.push({ id: edge.id, order: xAtHeight(edge.points, levels[index] + nodeHeight / 2),
        width: laneGap, laneSource: edge.source })
    }
  }

  for (const row of rows) {
    row.slots.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id))
  }
  if (fusion) {
    // 将跨层通道视为虚拟节点。只有上下两侧的交叉总数严格下降时才交换相邻槽位。
    const lanes = new Map(edges.map(edge => [edge.id, [edge]]))
    for (let pass = 0; pass < 4; pass++) {
      let changed = false
      for (const [index, { slots }] of rows.entries()) {
        const neighbors = (step: number, links: typeof incoming, key: 'source' | 'target') => {
          const ranks = new Map(rows[index + step]?.slots.map(({ id }, i) => [id, i]))
          return new Map(slots.map(({ id, laneSource }) => [id,
            ((laneSource ? lanes : links).get(id) ?? []).map(edge => ranks.get(edge[key]) ?? ranks.get(edge.id)!)]))
        }
        const sides = [neighbors(-1, outgoing, 'target'), neighbors(1, incoming, 'source')]
        for (let i = 1; i < slots.length; i++) {
          const left = slots[i - 1], right = slots[i]
          let gain = 0
          for (const side of sides) {
            for (const a of side.get(left.id)!) for (const b of side.get(right.id)!) gain += Math.sign(a - b)
          }
          if (gain > 0) {
            slots[i - 1] = right
            slots[i] = left
            changed = true
          }
        }
      }
      if (!changed) break
    }
  }
  // 只有互相独立、逐层升级的分支才能整体移动。共享或跨层时保留 ELK 的避让顺序。
  const upgrades = rows.slice(0, focusRow).reverse()
  if (!fusion && upgrades[0]?.anchor && upgrades[0].slots.length >= 3 &&
    upgrades.every(({ slots }) => slots.every(({ id, laneSource }) => !laneSource && incoming.get(id)?.length === 1))) {
    const first = upgrades[0]
    const spineIndex = first.slots.findIndex(({ id }) => id === first.anchor)
    const [main] = first.slots.splice(spineIndex, 1)
    first.slots.splice(Math.floor((first.slots.length + 1) / 2), 0, main)
    for (let i = 1; i < upgrades.length; i++) {
      const order = new Map(upgrades[i - 1].slots.map(({ id }, index) => [id, index]))
      const branch = (id: string) => order.get(incoming.get(id)![0].source)!
      upgrades[i].slots.sort((a, b) => branch(a.id) - branch(b.id))
    }
  }

  for (const [index, row] of rows.entries()) {
    let x = 0
    const cards = row.slots.filter(({ laneSource }) => !laneSource)
    const above = index < focusRow
    const nearer = above ? incoming : outgoing
    const farther = above ? outgoing : incoming
    const parentId = (edge: RoutedEdge) => above ? edge.source : edge.target
    const firstLink = nearer.get(cards[0].id)?.[0]
    const parent = firstLink && parentId(firstLink)
    if (!row.anchor && parent && rowOf.get(parent) === index + (above ? 1 : -1) && cards.length === row.slots.length
      && cards.every(({ id }) => nearer.get(id)?.length === 1 && parentId(nearer.get(id)![0]) === parent)) {
      row.parent = parent
      // A lone deeper branch can take the middle of an otherwise independent fan.
      const branches = cards.filter(({ id }) => farther.has(id))
      if (branches.length === 1) {
        row.slots.splice(row.slots.indexOf(branches[0]), 1)
        row.slots.splice(Math.floor((cards.length - 1) / 2), 0, branches[0])
      }
    }
    let previousLane: string | undefined
    let center = 0
    for (const slot of row.slots) {
      // Consecutive lanes from the same material share a single trunk.
      if (fusion || !slot.laneSource || slot.laneSource !== previousLane) {
        center = x + slot.width / 2
        x += slot.width
      }
      row.centers.set(slot.id, center)
      previousLane = slot.laneSource
    }
    row.offset = row.anchor ? -row.centers.get(row.anchor)!
      : -(Math.min(...cards.map(({ id }) => row.centers.get(id)!)) + Math.max(...cards.map(({ id }) => row.centers.get(id)!))) / 2
  }

  const rowOrder = rows.map((_, index) => index).sort((a, b) => Math.abs(a - focusRow) - Math.abs(b - focusRow))
  for (const index of rowOrder) {
    const row = rows[index]
    const nearer = index < focusRow ? index + 1 : index - 1
    if (row.anchor || !rows[nearer]) continue
    const adjacent = rows[nearer]
    if (row.parent) {
      row.offset += adjacent.centers.get(row.parent)! + adjacent.offset
      continue
    }
    // Pull a row gently toward its adjacent relatives while keeping the silhouette centered.
    const pulls = row.slots.filter(({ laneSource }) => !laneSource).flatMap((slot) => {
      const { id } = slot
      const connected = index < focusRow ? incoming.get(id) ?? [] : outgoing.get(id) ?? []
      const neighbors = connected.map((edge) => index < focusRow ? edge.source : edge.target)
        .filter((name) => rowOf.get(name) === nearer)
      if (!neighbors.length) return []
      const centers = neighbors.map((name) => adjacent.centers.get(name)! + adjacent.offset)
      const midpoint = (Math.min(...centers) + Math.max(...centers)) / 2
      return [{ slot, delta: midpoint - row.centers.get(id)! - row.offset }]
    })
    if (pulls.length) {
      const mean = pulls.reduce((sum, { delta }) => sum + delta, 0) / (pulls.length * 2)
      const correction = Math.max(-nodeWidth / 3, Math.min(nodeWidth / 3, mean))
      row.offset += correction
      for (const { slot, delta } of pulls) {
        // Use only the extra space reserved by this card so lanes and neighbors stay clear.
        const allowance = (slot.width - nodeWidth - nodeGap) / 2
        const shift = Math.max(-allowance, Math.min(allowance, (delta - correction) / 2))
        row.centers.set(slot.id, row.centers.get(slot.id)! + shift)
      }
    }
  }

  if (fusion) {
    const byEdge = new Map(edges.map((edge) => [edge.id, edge]))
    // 跨层通道随两端横坐标移动，下面的有序压缩同时约束卡片和通道的最小间隔。
    function laneCenter(id: string, index: number) {
      const { source, target } = byEdge.get(id)!
      const bottom = rowOf.get(source)!
      const top = rowOf.get(target)!
      const from = rows[bottom].centers.get(source)! + rows[bottom].offset
      const to = rows[top].centers.get(target)! + rows[top].offset
      return from + (to - from) * (bottom - index) / (bottom - top) - rows[index].offset
    }
    // 融合没有唯一主轴。按相邻层的实际分支中心双向校正，保持 ELK 排序和预留的跨层通道。
    function alignRow(index: number, below: boolean) {
      const row = rows[index]
      const next = rows[index + (below ? 1 : -1)]
      if (!next) return
      const blocks: { start: number; size: number; shift: number }[] = []
      let packed = 0
      const base = row.slots.map((slot, start) => {
        const links = (below ? incoming : outgoing).get(slot.id) ?? []
        const neighbors = links.map((edge) => {
          const other = below ? edge.source : edge.target
          return next.centers.get(other) ?? next.centers.get(edge.id)!
        })
        const desired = slot.laneSource ? laneCenter(slot.id, index) : neighbors.length
          ? (Math.min(...neighbors) + Math.max(...neighbors)) / 2 + next.offset - row.offset
          : row.centers.get(slot.id)!
        const center = packed + slot.width / 2
        packed += slot.width
        // 扣除各槽的最小宽度后，合并位移逆序的相邻块，均摊冲突。
        let shift = desired - center
        let size = 1
        while (blocks.length && blocks.at(-1)!.shift > shift) {
          const previous = blocks.pop()!
          shift = (previous.shift * previous.size + shift * size) / (previous.size + size)
          size += previous.size
        }
        blocks.push({ start: start + 1 - size, size, shift })
        return center
      })
      for (const { start, size, shift } of blocks) {
        for (let i = start; i < start + size; i++) row.centers.set(row.slots[i].id, base[i] + shift)
      }
    }
    for (let i = rows.length - 2; i >= 0; i--) alignRow(i, true)
    for (let i = 1; i < rows.length; i++) alignRow(i, false)
    for (let i = rows.length - 2; i >= 0; i--) alignRow(i, true)
  }

  const heights = new Map(nodes.map(({ id }) => [id, nodeHeight +
    (fusion && !incoming.has(id) && (outgoing.get(id)?.length ?? 0) > 1 ? parentStripHeight : 0)]))
  let y = 0
  const traffic = rows.map(({ slots }) => slots.filter(({ laneSource }) => laneSource).length)
  const rowHeights = rows.map(({ slots }) => Math.max(nodeHeight, ...slots.map(({ id }) => heights.get(id) ?? 0)))
  const tops = rows.map((_, index) => {
    const top = y
    const lanes = Math.max(traffic[index], traffic[index + 1] ?? 0)
    y += rowHeights[index] + (fusion ? 62 + Math.min(44, lanes * 4) : rowGap)
    return top
  })
  const rowY = (index: number) => tops[index]
  const positions = new Map(nodes.map(({ id }) => {
    const index = rowOf.get(id)!
    const row = rows[index]
    return [id, { x: row.centers.get(id)! + row.offset - nodeWidth / 2, y: rowY(index) }]
  }))

  function ports(groups: Map<string, RoutedEdge[]>, end: 'source' | 'target') {
    const result = new Map<string, XYPosition>()
    for (const [id, links] of groups) {
      const nearRow = rowOf.get(id)! + (end === 'source' ? -1 : 1)
      const row = rows[nearRow]
      const ordered = links.map((edge) => {
        const other = end === 'source' ? edge.target : edge.source
        const lane = rowOf.get(other) !== nearRow
        return { edge, lane, x: row.centers.get(lane ? edge.id : other)! }
      }).sort((a, b) => a.x - b.x)
      const slots: { laneX?: number; edges: RoutedEdge[] }[] = []
      for (const { edge, lane, x } of ordered) {
        const previous = slots.at(-1)
        if (end === 'source' && lane && previous?.laneX === x) previous.edges.push(edge)
        else slots.push({ laneX: lane ? x : undefined, edges: [edge] })
      }
      const spinePort = slots.findIndex((slot) => slot.edges.some((edge) => spine.edges.has(edge.id)))
      const center = spinePort < 0 ? (slots.length - 1) / 2 : spinePort
      const pitch = Math.min(fusion ? 38 : 18, (nodeWidth / 2 - 10) / Math.max(1, center, slots.length - 1 - center))
      const position = positions.get(id)!
      slots.forEach(({ edges }, index) => {
        for (const edge of edges) result.set(edge.id, {
          x: position.x + nodeWidth / 2 + (index - center) * pitch,
          y: position.y + (end === 'target' ? nodeHeight : 0),
        })
      })
    }
    return result
  }
  const starts = ports(outgoing, 'source')
  const ends = ports(incoming, 'target')
  // 相邻通道各用一半空隙，靠近节点时留出边框和徽标的安全距离。
  const corridors = rows.map(({ slots, centers, offset }) => {
    const bounds = new Map<string, [number, number]>()
    if (!fusion) return bounds
    slots.forEach(({ id, laneSource }, i) => {
      if (!laneSource) return
      const x = centers.get(id)! + offset
      const limit = (step: number) => {
        const neighbor = slots[i + step]
        if (!neighbor) return x + step * nodeWidth
        const other = centers.get(neighbor.id)! + offset
        return neighbor.laneSource ? (x + other) / 2 - step * 10 : other - step * (nodeWidth / 2 + 10)
      }
      bounds.set(id, [limit(-1), limit(1)])
    })
    return bounds
  })
  const routes = new Map(edges.map((edge) => {
    const stops = [starts.get(edge.id)!]
    const passages: [number, number][] = []
    for (let index = rowOf.get(edge.source)! - 1; index > rowOf.get(edge.target)!; index--) {
      const row = rows[index]
      const x = row.centers.get(edge.id)! + row.offset
      if (fusion) passages.push(corridors[index].get(edge.id)!)
      stops.push({ x, y: rowY(index) + rowHeights[index] }, { x, y: rowY(index) })
    }
    const port = ends.get(edge.id)!
    const extra = rowHeights[rowOf.get(edge.target)!] - nodeHeight
    if (extra) {
      stops.push({ x: port.x, y: port.y + extra })
      passages.push([port.x - 7, port.x + 7])
    }
    stops.push(port)
    const slopes = passages.length ? fusionSlopes(stops, passages) : []
    const points = [stops[0]]
    for (let index = 1; index < stops.length; index++) {
      const start = stops[index - 1]
      const end = stops[index]
      const handle = (start.y - end.y) / 3
      points.push({ x: start.x + handle * (slopes[index - 1] ?? 0), y: start.y - handle },
        { x: end.x - handle * (slopes[index] ?? 0), y: end.y + handle }, end)
    }
    return [edge.id, points]
  }))
  return { positions, routes, heights }
}
