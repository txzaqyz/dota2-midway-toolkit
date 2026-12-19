import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Background, ReactFlow, ReactFlowProvider, useReactFlow, useViewportStore } from '@xyflow/react'
import { ArrowUp, Maximize, Minus, Plus, PanelRightClose, PanelRightOpen } from 'lucide-react'
import { EquipmentCard, RecipeLine } from './GraphElements'
import { itemLabel } from './graph'
import { stageOptions } from './catalog'
import type { EquipmentGraph, Item, RecipeChoices } from './graph'
import { ItemIcon } from './ItemIcon'
import { EffectText, EnhancementSlots, ItemAttributes, ItemPrices } from './ItemFacts'
import { itemDetailViews, itemModeLabel, itemModeViews } from './item-mode'
import type { ItemMode } from './item-mode'
import { fitFocusedGraph, maxZoom, minZoom } from './graph-viewport'
import type { RouteTarget } from './tabs'
import { FusionLegend, FusionRecipes, routeCounts } from './FusionDetails'
import { purchases, emptyProgress } from './purchase'
import { PurchaseBar, PurchaseButtons, PurchaseContext } from './PurchaseBar'
import { readMatch, saveMatch, type SetContext } from './purchase-session'
import { scrollFee } from './equipment'
import { focusFusion, getFusionLayout, getLayout, highlightFusionNodes, nodeHeight, nodeWidth } from './layout'
import type { EquipmentEdge, EquipmentNode, FusionLayout } from './layout'
import '@xyflow/react/dist/style.css'

const nodeTypes = { equipment: EquipmentCard }
const edgeTypes = { recipe: RecipeLine }
function RecipePicker({ graph, name, index, choose, select }: {
  graph: EquipmentGraph
  name: string
  index: number
  choose: (name: string, index: number) => void
  select: (item: Item) => void
}) {
  const variants = graph.recipes[name]
  const label = itemLabel(graph.items.get(name)!)
  return (
    <div className="recipe-variant">
      {variants.length > 1 && <label className="recipe-picker">
        <span>{label}配方</span>
        <select value={index} onChange={(event) => choose(name, Number(event.target.value))}>
          {variants.map((recipe, position) => {
            const differences = recipe.filter(({ item, count }) => !variants.every((other) =>
              other.some((ingredient) => ingredient.item === item && ingredient.count === count)))
            const labels = (differences.length ? differences : recipe).map(({ item, count }) =>
              `${itemLabel(graph.items.get(item)!)}${count > 1 ? ` ×${count}` : ''}`)
            return <option value={position} key={position}>配方 {position + 1} · {labels.join('、')}</option>
          })}
        </select>
      </label>}
      {variants[index].map(({ item: id, count }) => {
        const ingredient = graph.items.get(id)!
        return <button key={id} type="button" onClick={() => select(ingredient)}>
          <ItemIcon item={ingredient} /><span>{itemLabel(ingredient)}</span>
          {count > 1 && <b>×{count}</b>}
        </button>
      })}
    </div>
  )
}

function SelectionDetail({ graph, item, modes, select, upstream, downstream, recipeItems, choices, choose, children }: {
  children?: React.ReactNode
  graph: EquipmentGraph
  item: Item
  modes: ItemMode[]
  select: (item: Item) => void
  upstream: number
  downstream: number
  recipeItems: string[]
  choices: RecipeChoices
  choose: (name: string, index: number) => void
}) {
  const recipes = graph.recipes[item.name] ?? []
  const views = itemModeViews(item, modes)
  const details = itemDetailViews(views)
  return (
    <aside className="selection" aria-label="装备详情" tabIndex={0}>
      <div className="selection-heading">
        <ItemIcon item={item} />
        <div>
          <div className="detail-mode">{views.map(({ mode }) => itemModeLabel(mode)).join(' · ')}{item.quality ? ` · ${item.quality}` : ''}</div>
          <h3>{itemLabel(item)}</h3>
          <div className="preview-metrics">
            <ItemPrices views={views} />
            {views.map(view => <EnhancementSlots key={view.mode} view={view} showMode={modes.length > 1} />)}
          </div>
        </div>
      </div>
      <div className="selection-counts"><span>上游材料 <b>{upstream}</b></span><span>下游装备 <b>{downstream}</b></span></div>
      {children ?? (recipes.length > 0 && <section className="recipe-list" aria-label="合成配方">
        <h4>直接配方</h4>
        <RecipePicker graph={graph} name={item.name} index={choices.get(item.name) ?? 0} choose={choose} select={select} />
        {recipeItems.some((name) => name !== item.name) && <section className="component-recipes">
          <h4>组件配方</h4>
          {recipeItems.filter((name) => name !== item.name).map((name) =>
            <RecipePicker key={name} graph={graph} name={name} index={choices.get(name) ?? 0} choose={choose} select={select} />)}
        </section>}
      </section>)}
      {details.map(({ mode, details: info }) => {
        const { description, effects, lore, notes } = info ?? {}
        return <div className="item-mode-content" key={mode}>
          {details.length > 1 && <h4 className="item-mode-heading">{itemModeLabel(mode)}</h4>}
          {description && <p className="item-description"><EffectText text={description} /></p>}
          {effects?.map(({ title, text }, index) => (
            <section className="item-effect" key={index} data-passive={/^(被动|升级)[：:]/.test(title) || undefined}>
              {title && <h4>{title}</h4>}
              {text && <p><EffectText text={text} /></p>}
            </section>
          ))}
          {!description && !effects?.length && !lore && <p className="detail-empty">暂无描述</p>}
          <ItemAttributes details={info} />
          {lore && <p className="item-lore">{lore}</p>}
          {notes?.length ? <ul className="item-notes">{notes.map((note, index) => <li key={index}>{note}</li>)}</ul> : null}
        </div>
      })}
      {!upstream && !downstream && <p className="detail-empty">暂无合成关系</p>}
    </aside>
  )
}

type Frame = Parameters<typeof fitFocusedGraph>[0] & {
  route?: string
  targets?: RouteTarget[]
  anchors?: Map<string, { x: number; y: number }>
}
type SavedView = { frame: Frame; width: number; height: number; viewport: ReturnType<typeof fitFocusedGraph> }

function restoreView(previous: SavedView | undefined, frame: Frame, width: number, height: number) {
  // 同一次融合内的购买操作不改变分支锚点。待购栏行高微调也不应触发重新适配。
  if (previous && frame.targets && previous.frame.targets === frame.targets &&
      previous.frame.route === frame.route && previous.width === width && Math.abs(previous.height - height) < 60) {
    return previous.viewport
  }
  const fit = fitFocusedGraph(frame, width, height)
  if (!previous || previous.width !== width || previous.height !== height) return fit
  const { frame: old, viewport } = previous
  if (old === frame) return viewport
  if (!old.anchors || !frame.anchors || old.route !== frame.route) return fit
  const before = fitFocusedGraph(old, width, height)
  // 自动适配的视野继续容纳全图。手动缩放或平移后，锚定最靠近视口中心的保留节点。
  const { x, y, zoom } = viewport
  if (Math.abs(before.zoom - zoom) < 0.001 && Math.hypot(before.x - x, before.y - y) < 1) return fit
  let best = Infinity
  let view = fit
  for (const [id, point] of old.anchors) {
    const next = frame.anchors.get(id)
    if (!next) continue
    const px = x + point.x * zoom, py = y + point.y * zoom
    const distance = Math.hypot(px - width / 2, py - height / 2)
    if (distance < best && px >= 0 && px <= width && py >= 0 && py <= height) {
      view = { x: px - next.x * zoom, y: py - next.y * zoom, zoom }
      best = distance
    }
  }
  return view
}

function ViewControls({ frame, saved, locate }: { frame: Frame; saved: React.RefObject<SavedView | undefined>; locate?: { name: string } }) {
  const motion = (duration: number) => document.documentElement.dataset.motion === 'full'
    && !window.matchMedia('(prefers-reduced-motion: reduce)').matches ? duration : 0
  const { zoomIn, zoomOut, setViewport, viewportInitialized, setCenter, getNode, getZoom } = useReactFlow()
  const zoom = useViewportStore((state) => Math.round(state.transform[2] * 100))
  const width = useViewportStore((state) => state.width)
  const height = useViewportStore((state) => state.height)
  const applied = useRef(false)

  useLayoutEffect(() => {
    if (!viewportInitialized || !width || !height) return
    const viewport = restoreView(saved.current, frame, width, height)
    const unchanged = applied.current && saved.current?.viewport === viewport
    saved.current = { frame, width, height, viewport }
    applied.current = true
    if (!unchanged) void setViewport(viewport)
  }, [viewportInitialized, width, height, frame, saved, setViewport])

  const last = useRef(locate)
  useEffect(() => {
    if (!locate || last.current === locate || !viewportInitialized) return
    const node = getNode(locate.name)
    if (!node) return
    last.current = locate
    void setCenter(node.position.x + nodeWidth / 2, node.position.y + nodeHeight / 2,
      { zoom: Math.max(getZoom(), 1), duration: motion(230) })
  }, [locate, viewportInitialized, getNode, getZoom, setCenter])

  return (
    <div className="view-controls" aria-label="画布控制">
      <button type="button" onClick={() => void zoomOut({ duration: motion(180) })} title="缩小" aria-label="缩小"><Minus size={17} /></button>
      <span aria-label="缩放比例">{zoom}%</span>
      <button type="button" onClick={() => void zoomIn({ duration: motion(180) })} title="放大" aria-label="放大"><Plus size={17} /></button>
      <button type="button" onClick={() => void setViewport(fitFocusedGraph(frame, width, height), { duration: motion(300) })}
        title="适应画布" aria-label="适应画布"><Maximize size={16} /></button>
    </div>
  )
}

const defaultChoices: RecipeChoices = new Map()
type SingleLayout = Awaited<ReturnType<typeof getLayout>>

export default function GraphView({ active, graph, item, modes, select, targets, context, choices = defaultChoices, setChoices }: {
  context?: SetContext
  active: boolean
  targets?: RouteTarget[]
  choices?: RecipeChoices
  setChoices: (choices: RecipeChoices) => void
  graph: EquipmentGraph
  item: Item
  modes: ItemMode[]
  select: (item: Item) => void
}) {
  const [focus, setFocus] = useState<string>()
  const [inspected, setInspected] = useState<Set<string>>(() => new Set())
  const [detail, setDetail] = useState(item)
  const [collapsed, collapse] = useState(false)
  const [locate, setLocate] = useState<{ name: string }>()
  const [progress, update] = useState(() => (targets && readMatch(graph)?.progress) || emptyProgress())
  const [storageError, setStorageError] = useState(false)
  const plan = useMemo(() => targets && purchases(graph, targets, progress, scrollFee), [graph, targets, progress])
  const visibility = plan?.visibility
  useEffect(() => {
    if (!targets || !plan) return
    if (plan.valid.size !== progress.marked.size) {
      update({ ...progress, marked: plan.valid })
      return
    }
    setStorageError(!saveMatch(graph, targets, progress, context))
  }, [graph, targets, plan, progress, context])
  const [result, setLayout] = useState<SingleLayout | FusionLayout>()
  const baseline = useRef<{ graph: EquipmentGraph; targets: RouteTarget[]; layout: Promise<FusionLayout> }>(undefined)
  const layout = useMemo(() => {
    if (!result || !('owners' in result)) return result
    return result.targets === targets ? focusFusion(result, result.owners.some(o => o.name === focus) ? focus : undefined) : undefined
  }, [result, focus, targets])
  // 节点高亮只改变绘制样式，保留原视野、详情计数和布局。
  const drawing = useMemo(() => layout && 'owners' in layout
    ? highlightFusionNodes(layout, inspected) : layout, [layout, inspected])
  const [failedChoices, setFailedChoices] = useState<RecipeChoices | RouteTarget[]>()
  const saved = useRef<SavedView>(undefined)
  const content = useRef<HTMLDivElement>(null)
  const scroll = useRef({ detail, top: 0, left: 0 })
  const failed = failedChoices === (targets ?? choices)
  const pending = !failed && (!layout || ('choices' in layout && layout.choices !== choices))

  useEffect(() => {
    let current = true
    // 避免在失活的 effect 内发起大图排布。
    void Promise.resolve().then<SingleLayout | FusionLayout | undefined>(async () => {
      if (!current) return
      if (!targets) return getLayout(graph, item.name, choices)
      if (baseline.current?.targets !== targets || baseline.current.graph !== graph) {
        baseline.current = { graph, targets, layout: getFusionLayout(graph, targets) }
      }
      const full = await baseline.current.layout
      if (current) return getFusionLayout(graph, targets, visibility && JSON.parse(visibility), full)
    }).then((result) => {
      if (!current || !result) return
      if ('owners' in result) {
        const ids = new Set(result.nodes.map(node => node.id))
        setInspected(previous => new Set([...previous].filter(id => ids.has(id))))
        setFocus(previous => result.owners.some(o => o.name === previous) ? previous : undefined)
        setDetail(previous => ids.has(previous.name) ? previous : result.nodes[0]?.data.item ?? item)
      }
      setFailedChoices(undefined)
      setLayout(result)
    }).catch((error: unknown) => {
      if (current) {
        baseline.current = undefined
        console.error(error)
        setFailedChoices(targets ?? choices)
      }
    })
    return () => { current = false }
  }, [graph, item, choices, targets, visibility])

  const frame = useMemo(() => {
    if (!layout?.nodes.length) return undefined
    const points = layout.edges.flatMap(({ data }) => data?.dim ? [] : data?.points ?? [])
    for (const { position, height, data } of layout.nodes) {
      if (data.dim) continue
      points.push(position, { x: position.x + nodeWidth, y: position.y + (height ?? nodeHeight) })
    }
    const bounds = {
      minX: Math.min(...points.map(({ x }) => x)),
      minY: Math.min(...points.map(({ y }) => y)),
      maxX: Math.max(...points.map(({ x }) => x)),
      maxY: Math.max(...points.map(({ y }) => y)),
    }
    const selected = (layout.nodes.find(({ id }) => id === item.name) ?? layout.nodes[0]).position
    const anchors = targets ? new Map(layout.nodes.filter(node => !node.data.dim).map(({ id, position }) =>
      [id, { x: position.x + nodeWidth / 2, y: position.y + nodeHeight / 2 }])) : undefined
    return { ...bounds, anchors, targets, route: focus, minZoom: targets ? 0.008 : minZoom, focus: targets
      ? { x: (bounds.minX + bounds.maxX) / 2, y: (bounds.minY + bounds.maxY) / 2 }
      : { x: selected.x + nodeWidth / 2, y: selected.y + nodeHeight / 2 } }
  }, [layout, item.name, targets, focus])

  // 后台标签不保留 DOM。详情换装备时从顶部读，切回同一标签时接续原位置。
  const visible = active && !!layout
  useLayoutEffect(() => {
    if (!visible) return
    const panel = content.current?.querySelector<HTMLElement>('.selection')
    const routes = content.current?.querySelector<HTMLElement>('.route-list')
    if (scroll.current.detail !== detail) {
      scroll.current.detail = detail
      scroll.current.top = 0
    }
    if (panel) panel.scrollTop = scroll.current.top
    if (routes && !focus) routes.scrollLeft = scroll.current.left
  }, [visible, detail, focus])

  if (!active) return null
  const bar = plan && <PurchaseBar plan={plan} progress={progress} update={update} storageError={storageError}
    locate={name => {
      setFocus(undefined)
      setInspected(new Set([name]))
      setDetail(graph.items.get(name)!)
      setLocate({ name })
    }} />
  if (layout && !layout.nodes.length) return <div className="graph-area">
    <div className="canvas buy-empty">已隐藏全部已完成装备</div>{bar}
  </div>
  if (!layout || !drawing || !frame) return <p className="view-status" role="status">{failed ? '无法显示此装备的合成图。' : '正在排布合成关系…'}</p>

  const fusion = 'owners' in layout ? layout : undefined
  const single = 'choices' in layout ? layout : undefined
  function inspect(node: Item) {
    if (!fusion) return select(node)
    setFocus(undefined)
    setInspected(current => {
      const next = new Set(current)
      if (!next.delete(node.name)) next.add(node.name)
      return next
    })
    setDetail(node)
  }
  const currentChoices = failed && single ? single.choices : choices
  const counts = single ?? routeCounts(fusion!, detail.name)
  function highlight(name?: string) {
    setInspected(new Set())
    setFocus(name)
    if (name) setDetail(graph.items.get(name)!)
  }

  return (
    <PurchaseContext.Provider value={plan ? { plan, progress, update, focus } : null}>
    <div ref={content} className="detail-content" data-collapsed={collapsed || undefined} onScrollCapture={(event) => {
      const target = event.target as HTMLElement
      if (target.classList.contains('selection')) scroll.current.top = target.scrollTop
      if (target.classList.contains('route-list')) scroll.current.left = target.scrollLeft
    }}>
      <div className={focus || inspected.size ? 'graph-area route-focused' : 'graph-area'}>
        {fusion && <FusionLegend graph={graph} owners={fusion.owners} focus={focus} inspecting={inspected.size > 0} highlight={highlight} />}
        <div className="canvas" aria-label="装备合成拓扑图" aria-busy={pending} onKeyDown={(event) => {
          if ((event.target as Element).closest('button')) return
          if (event.key === 'Escape' && fusion) highlight()
          if (event.key !== 'Enter' && event.key !== ' ') return
          const id = (event.target as HTMLElement).closest<HTMLElement>('.react-flow__node-equipment')?.dataset.id
          const related = id ? graph.items.get(id) : undefined
          if (related && (fusion || related.name !== item.name)) {
            event.preventDefault()
            inspect(related)
          }
        }}>
          <ReactFlowProvider>
            <ReactFlow<EquipmentNode, EquipmentEdge>
              nodes={drawing.nodes}
              edges={drawing.edges}
              nodeTypes={nodeTypes}
              edgeTypes={edgeTypes}
              nodesDraggable={false}
              nodesConnectable={false}
              elementsSelectable={false}
              edgesFocusable={false}
              onNodeClick={(_, node) => inspect(node.data.item)}
              onPaneClick={fusion ? () => highlight() : undefined}
              onMove={(_, viewport) => {
                if (saved.current?.frame === frame) saved.current.viewport = viewport
              }}
              minZoom={frame.minZoom}
              maxZoom={maxZoom}
              panOnDrag
              zoomOnDoubleClick={false}
              proOptions={{ hideAttribution: true }}
              ariaLabelConfig={{ 'node.a11yDescription.default': '按回车查看装备合成路径' }}
            >
              <Background color="var(--line-strong)" gap={22} size={1} />
            </ReactFlow>
            <ViewControls frame={frame} saved={saved} locate={locate} />
          </ReactFlowProvider>
          {pending && <p className="recipe-status" role="status">正在排布所选配方…</p>}
          {failed && <p className="recipe-status" role="status">无法显示所选配方，请重试。</p>}
          <div className="direction"><ArrowUp size={15} aria-hidden /> 合成方向</div>
          <div className="stage-legend" aria-label="装备合成阶段">
            {stageOptions.map(([stage, label]) => <span key={stage} data-stage={stage}>{label}</span>)}
          </div>
          <button className="toggle-detail" aria-expanded={!collapsed} onClick={() => collapse(!collapsed)}>
            {collapsed ? <PanelRightOpen size={16} /> : <PanelRightClose size={16} />}
            {collapsed ? '展开详情' : '收起详情'}
          </button>
        </div>
        {bar}
      </div>
      <SelectionDetail key={detail.name} graph={graph} item={detail} modes={modes} select={select}
        upstream={counts.upstream} downstream={counts.downstream}
        recipeItems={single?.recipeItems ?? []} choices={currentChoices}
        choose={(name, index) => setChoices(new Map(currentChoices).set(name, index))}>
        {fusion && <>
          <PurchaseButtons name={detail.name} label={itemLabel(detail)} detail />
          <FusionRecipes graph={graph} layout={fusion} item={detail} focus={focus} select={select} />
        </>}
      </SelectionDetail>
    </div>
    </PurchaseContext.Provider>
  )
}
