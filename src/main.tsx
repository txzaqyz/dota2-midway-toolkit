import { lazy, memo, StrictMode, Suspense, useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { createRoot } from 'react-dom/client'
import Appearance from './Appearance'
import { ArrowUpRight, Bookmark, BookmarkPlus, ListChecks, Combine, Plus, Search, X, LayoutGrid, Terminal, Calculator, ChartColumn } from 'lucide-react'
import { equipmentSource, meta } from './equipment'
import { catalogGroups, catalogIndex, graph, midwayHeroes } from './midway-view'
import { CatalogEquipmentGrid } from './CatalogEquipmentGrid'
import { filterCatalog, stageOptions, useOptions } from './catalog'
import type { CatalogFilters } from './catalog'
import { MidwayHeroFilter } from './MidwayHeroFilter'
import { itemLabel } from './graph'
import type { Item } from './graph'
import { ItemIcon } from './ItemIcon'
import { ImageRecognition } from './ImageRecognition'
import { findEquipment } from './equipment-search'
import { normalizeQuery } from './search-index'
import { fusionId, updateTabs } from './tabs'
import { readMatch, saveMatch, type SetContext } from './purchase-session'
import { HeroLoadouts } from './HeroLoadouts'
import { readStorage, restoreGear, selectionGear, type Loadout } from './loadouts'
import './styles.css'
import './appearance.css'

const GraphView = lazy(() => import('./GraphView'))
const MidwayConsole = memo(lazy(() => import('./MidwayConsole')))
const AugmentCalculator = memo(lazy(() => import('./AugmentCalculator')))
const HeroStats = memo(lazy(() => import('./HeroStats')))
const LoadoutDialog = lazy(() => import('./LoadoutDialog'))

function EquipmentSearch({ query, matches, setQuery, select }: {
  query: string
  matches: Item[]
  setQuery: (query: string) => void
  select: (item: Item) => void
}) {
  const [open, setOpen] = useState(false)
  const [index, setIndex] = useState(0)
  const options = matches.slice(0, 10)
  const hasQuery = Boolean(normalizeQuery(query))
  const showOptions = open && hasQuery

  function choose(item: Item) {
    setOpen(false)
    select(item)
  }

  function keyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'Escape') {
      event.preventDefault()
      if (showOptions) setOpen(false)
      else setQuery('')
      return
    }
    if (!hasQuery || !options.length) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      setOpen(true)
      const next = showOptions
        ? (index + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length
        : 0
      setIndex(next)
      requestAnimationFrame(() => document.getElementById(`search-item-${next}`)?.scrollIntoView({ block: 'nearest' }))
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      choose(options[showOptions ? index : 0])
    }
  }

  return (
    <div className="search">
      <Search size={18} aria-hidden />
      <input
        aria-label="搜索装备"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={showOptions}
        aria-controls={showOptions ? 'equipment-matches' : undefined}
        aria-activedescendant={showOptions && options.length ? `search-item-${index}` : undefined}
        placeholder="搜索装备名称或拼音"
        autoComplete="off"
        value={query}
        onFocus={() => { setOpen(true); setIndex(0) }}
        onBlur={() => setOpen(false)}
        onKeyDown={keyDown}
        onChange={(event) => {
          setQuery(event.target.value)
          setIndex(0)
          setOpen(true)
        }}
      />
      {query ? <button type="button" className="clear-search" aria-label="清空搜索" onClick={() => {
        setOpen(false)
        setQuery('')
      }}><X size={16} /></button> : <kbd>↵</kbd>}
      {hasQuery && (
        <div hidden={!showOptions} inert={!showOptions} className="search-results" id="equipment-matches" role="listbox" aria-label="匹配装备">
          {options.length === 0 && <p>没有找到匹配的装备</p>}
          {options.map((item, position) => (
            <div key={item.id} id={`search-item-${position}`} role="option" aria-selected={position === index}
              onMouseDown={(event) => event.preventDefault()}
              onMouseEnter={() => setIndex(position)}
              onClick={() => choose(item)}>
              <ItemIcon item={item} />
              <span>{itemLabel(item)}</span>
              <ArrowUpRight size={15} aria-hidden />
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function CatalogFilterGroup<Value extends string>({ label, options, selected, change }: {
  label: string
  options: readonly (readonly [Value, string])[]
  selected: Value[]
  change: (selection: Value[]) => void
}) {
  return (
    <div className="catalog-filter-row" role="group" aria-label={label}>
      <span aria-hidden>{label}</span>
      <div className="catalog-filter-options">
        <button type="button" aria-pressed={!selected.length} onClick={() => change([])}>全部</button>
        {options.map(([value, text]) => <button key={value} type="button"
          aria-pressed={selected.includes(value)} onClick={() => change(selected.includes(value)
            ? selected.filter((choice) => choice !== value) : [...selected, value])}>{text}</button>)}
      </div>
    </div>
  )
}

const EquipmentCatalog = memo(function EquipmentCatalog({ filters, change, select, selection, setSelection, search, batch, children }: {
  children?: React.ReactNode
  selection?: Set<string>
  setSelection: (next?: Set<string>) => void
  search?: Item[]
  batch: (names: string[]) => void
  filters: CatalogFilters
  change: (filters: CatalogFilters) => void
  select: (item: Item) => void
}) {
  const content = useRef<HTMLDivElement>(null)
  const groups = useMemo(() => search ? [{ label: '', items: search }]
    : catalogGroups(filterCatalog(catalogIndex, filters), !!filters.hero), [search, filters])
  const matches = useMemo(() => groups.flatMap(group => group.items), [groups])
  const allSelected = matches.length > 0 && matches.every(({ name }) => selection?.has(name))
  function toggleResults() {
    const next = new Set(selection)
    for (const { name } of matches) {
      if (allSelected) next.delete(name)
      else next.add(name)
    }
    setSelection(next)
  }
  return (
    <section className="catalog library" aria-labelledby="catalog-title">
      <MidwayHeroFilter heroes={midwayHeroes} selected={filters.hero} change={hero => {
        content.current?.scrollTo(0, 0)
        change({ ...filters, hero })
      }} />
      <div className="library-content" ref={content}>
      <div className="catalog-heading">
        <h2 id="catalog-title" tabIndex={-1}>{search ? '搜索结果' : filters.hero?.label ?? '装备图鉴'}</h2>
        <span aria-live="polite">{matches.length} 件装备</span>
        <div className="catalog-actions">
          <button aria-pressed={!!selection} onClick={() => setSelection(selection ? undefined : new Set())}>
            <ListChecks size={16} aria-hidden />多选模式
          </button>
          {selection && <>
            <strong aria-live="polite">已选 {selection.size} 件</strong>
            <button disabled={!matches.length} onClick={toggleResults}>{allSelected ? '取消全选' : '全选当前结果'}</button>
            <button disabled={!selection.size} onClick={() => setSelection(new Set())}>清空选择</button>
            <button disabled={!selection.size} className="batch-open" onClick={() => {
              batch([...selection])
              setSelection(undefined)
            }}>批量打开</button>
          </>}
        </div>
      </div>
      <div className="catalog-filters">
        <CatalogFilterGroup label="装备用途" options={useOptions} selected={filters.uses}
          change={(uses) => change({ ...filters, uses })} />
        <CatalogFilterGroup label="合成阶段" options={stageOptions} selected={filters.stages}
          change={(stages) => change({ ...filters, stages })} />
      </div>
      {children}
      {groups.map(({ label, items }) => {
        const grid = items.length
          ? <CatalogEquipmentGrid items={items} modes={filters.modes} select={select} selection={selection} />
          : <p className="catalog-empty">没有符合当前筛选条件的装备</p>
        return label ? <section className="catalog-section" key={label}>
          <h3>{label}<span>{items.length} 件</span></h3>{grid}
        </section> : <div key="all">{grid}</div>
      })}
      </div>
    </section>
  )
})

type Tab = { name: string; label: string; item?: Item }

function EquipmentTabs({ opened, active, select, close, catalog, merge, save, closeAll }: {
  opened: Tab[]
  active?: string
  select: (name: string) => void
  close: (name: string) => void
  catalog: () => void
  merge: () => void
  save: () => void
  closeAll: () => void
}) {
  useEffect(() => {
    document.querySelector('.equipment-tab-frame.is-active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [active, opened])

  function navigate(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next: number
    switch (event.key) {
      case 'ArrowLeft': next = (index - 1 + opened.length) % opened.length; break
      case 'ArrowRight': next = (index + 1) % opened.length; break
      case 'Home': next = 0; break
      case 'End': next = opened.length - 1; break
      default: return
    }
    event.preventDefault()
    select(opened[next].name)
    document.getElementById(`equipment-tab-${opened[next].name}`)?.focus()
  }

  return (
    <div className="equipment-tab-bar">
      <div className="equipment-tab-list" role="tablist" aria-label="已打开的装备"
        onWheel={event => {
          const list = event.currentTarget
          if (!event.ctrlKey && !event.deltaX && list.scrollWidth > list.clientWidth) {
            list.scrollLeft += event.deltaY * (event.deltaMode === 1 ? 16 : 1)
          }
        }}>
        {opened.map(({ name, label, item }, index) => (
          <div className={`equipment-tab-frame${name === active ? ' is-active' : ''}`} key={name}>
            <button type="button" className="equipment-tab" role="tab" id={`equipment-tab-${name}`}
              aria-controls={`equipment-panel-${name}`} aria-selected={name === active}
              tabIndex={name === active || (!active && index === 0) ? 0 : -1}
              onClick={() => select(name)} onKeyDown={(event) => navigate(event, index)}>
              {item ? <ItemIcon item={item} /> : <Combine size={17} aria-hidden />}
              <span>{label}</span>
            </button>
            <button type="button" className="equipment-tab-close" onClick={() => close(name)}
              aria-label={`关闭${label}标签`} title={`关闭${label}标签`}>
              <X size={15} aria-hidden />
            </button>
          </div>
        ))}
      </div>
      <button type="button" className="equipment-tab-add" onClick={catalog} aria-label="打开装备图鉴" title="打开装备图鉴">
        <Plus size={19} aria-hidden />
      </button>
      <button className="tab-action save-tabs" aria-haspopup="dialog" onClick={save} disabled={!opened.some(t => t.item)}>
        <BookmarkPlus size={15} aria-hidden />保存套装
      </button>
      <button className="tab-action merge-tabs" disabled={opened.length < 2}
        title={opened.some(tab => !tab.item) ? '按当前装备和配方更新融合图' : '融合已打开的独立装备'}
        onClick={merge}><Combine size={15} aria-hidden />融合拓扑图</button>
      <button className="tab-action" onClick={closeAll}><X size={15} aria-hidden />关闭全部</button>
    </div>
  )
}

// 未访问的标签不计算布局，已访问的标签保留布局和视口。
function VisitedPanel({ active, children }: { active: boolean; children: React.ReactNode }) {
  const [visited, setVisited] = useState(active)
  useEffect(() => { if (active) setVisited(true) }, [active])
  return active || visited ? children : null
}

function App() {
  const [page, setPage] = useState<'catalog' | 'console' | 'calculator' | 'stats'>('catalog')
  const inCatalog = page === 'catalog'
  const [consoleOpened, setConsoleOpened] = useState(false)
  const [query, setQuery] = useState('')
  const [match] = useState(() => readMatch(graph))
  const [tabs, dispatch] = useReducer(updateTabs, match?.tabs ?? { open: [] })
  const [context, setContext] = useState<SetContext | undefined>(match?.context)
  const [fusionContext, setFusionContext] = useState<SetContext | undefined>(match?.context)
  useEffect(() => {
    if (!tabs.fusion) { saveMatch(graph); setFusionContext(undefined) }
    if (!tabs.open.length) setContext(undefined)
  }, [tabs.fusion, tabs.open.length])
  const dialogSequence = useRef(0)
  const [showSets, setShowSets] = useState<{ id: number; save: boolean }>()
  const [filters, setFilters] = useState<CatalogFilters>({ modes: ['midway'], stages: ['final'], uses: [] })
  const [selection, setSelection] = useState<Set<string>>()
  const [sets, setSets] = useState(readStorage)
  const [receipt, setReceipt] = useState<{ message: string }>()
  useEffect(() => {
    if (!receipt) return
    const timer = window.setTimeout(() => setReceipt(undefined), 2000)
    return () => window.clearTimeout(timer)
  }, [receipt])
  const [editing, setEditing] = useState<string>()
  const current = selection ? sets?.find(s => s.id === editing && s.hero === filters.hero?.id) : undefined
  function selectSet(set?: Loadout) {
    setEditing(set?.id)
    setSelection(set && new Set(restoreGear(graph, set.gear).targets.map(t => t.name)))
  }
  const opened = useMemo(() => tabs.open.map((name) => {
    const item = graph.items.get(name)
    return { name, item, label: item ? itemLabel(item) : `融合图 · ${tabs.fusion!.length} 件` }
  }), [tabs.open, tabs.fusion])
  const matches = useMemo(() => findEquipment(query), [query])

  const select = useCallback((item: Item) => {
    dispatch({ type: 'select', name: item.name })
  }, [])
  const openStatsItem = useCallback((name: string) => {
    const item = graph.items.get(name)
    if (item) { select(item); setPage('catalog') }
  }, [select])

  const multi = !!selection && !tabs.active
  const pick = useCallback((item: Item) => {
    if (!multi) return select(item)
    setSelection((current) => {
      const next = new Set(current)
      if (next.has(item.name)) next.delete(item.name)
      else next.add(item.name)
      return next
    })
  }, [multi, select])

  const panels = useMemo(() => opened.map(({ name, item }) => {
    const inactive = name !== tabs.active
    const targets = name === fusionId ? tabs.fusion : undefined
    return (
      <section key={name} className="equipment-panel" role="tabpanel" id={`equipment-panel-${name}`}
        aria-labelledby={`equipment-tab-${name}`} aria-hidden={inactive} inert={inactive}>
        <VisitedPanel active={!inactive && inCatalog}>
          <Suspense fallback={<p className="view-status" role="status">正在排布合成关系…</p>}>
            <GraphView active={!inactive && inCatalog} graph={graph} item={item ?? graph.items.get(targets![0].name)!} modes={filters.modes}
              targets={targets} context={targets ? fusionContext : undefined} choices={tabs.choices?.[name]} select={select}
              setChoices={(choices) => dispatch({ type: 'recipe', name, choices })} />
          </Suspense>
        </VisitedPanel>
      </section>
    )
  }), [opened, tabs, filters.modes, select, inCatalog, fusionContext])

  const batch = useCallback((names: string[]) => {
    if (!current) return dispatch({ type: 'batch', names })
    setContext({ id: current.id, hero: current.hero })
    const gear = selectionGear(graph, new Set(names), current, tabs.choices)
    dispatch({ type: 'restore', targets: restoreGear(graph, gear).targets })
  }, [current, tabs.choices])

  function catalog(all = false) {
    dispatch({ type: all ? 'closeAll' : 'catalog' })
    requestAnimationFrame(() => document.getElementById('catalog-title')?.focus())
  }

  function close(name: string) {
    dispatch({ type: 'close', name })
    requestAnimationFrame(() => {
      const destination = document.querySelector<HTMLElement>('.equipment-tab[aria-selected="true"]')
        ?? document.getElementById('catalog-title')
      destination?.focus()
    })
  }

  const activeContext = tabs.active === fusionId ? fusionContext : context
  const hero = midwayHeroes.find(h => h.id === activeContext?.hero)
  const sourceSet = sets?.find(s => s.id === activeContext?.id && s.hero === hero?.id)
  const group = tabs.active === fusionId ? tabs.fusion!.map(t => t.name) : tabs.open.filter(n => n !== fusionId)
  const associated = sourceSet?.gear.some(g => group.includes(g.name)) ? sourceSet : undefined
  const adjusted = associated && (associated.gear.length !== group.length || associated.gear.some((g,i) => g.name !== group[i]))
  const tabBar = useMemo(() => opened.length > 0 && <EquipmentTabs opened={opened} active={tabs.active} select={(name) => dispatch({ type: 'select', name })}
    close={close} catalog={() => catalog()} closeAll={() => catalog(true)} save={() => setShowSets({ id: ++dialogSequence.current, save: true })}
    merge={() => { setFusionContext(context); dispatch({ type: 'merge' }) }} />, [opened, tabs.active, context])

  return (
    <main className="app">
      <header className="topbar">
        <div className="brand">
          <div className="brand-lockup">
            <svg viewBox="0 0 40 44" className="brand-mark" fill="currentColor" aria-hidden="true">
              <path d="M20 0 39 11 31 14 20 8 9 14 1 11Z M1 14 8 17 8 29 17 35 17 43 1 33Z M39 14 32 17 32 29 23 35 23 43 39 33Z"/>
              <path d="M20 12 29 21 20 32 11 21Z" fill="none" stroke="currentColor" strokeWidth="2"/>
              <path d="M20 16 23 21 20 28 17 21Z"/>
            </svg>
            <h1><span className="brand-kicker">DOTA 2</span>迷乱奇境</h1>
          </div>
            <nav className="app-navigation" aria-label="网站功能">
              <button type="button" aria-current={inCatalog ? 'page' : undefined}
                onClick={() => setPage('catalog')}><LayoutGrid />装备图鉴</button>
              <button type="button" aria-current={page === 'console' ? 'page' : undefined}
                onClick={() => { setConsoleOpened(true); setPage('console') }}><Terminal />实用指令</button>
              <button type="button" aria-current={page === 'calculator' ? 'page' : undefined}
                onClick={() => setPage('calculator')}><Calculator />强化计算器</button>
              <button type="button" aria-current={page === 'stats' ? 'page' : undefined}
                onClick={() => setPage('stats')}><ChartColumn />英雄数据排行</button>
            </nav>
        </div>
        {inCatalog && <div className="search-tools">
          <EquipmentSearch query={query} matches={matches} setQuery={setQuery} select={pick} />
          <ImageRecognition items={graph.items} find={findEquipment} open={(names) => {
            setQuery('')
            dispatch({ type: 'batch', names })
          }} />
          <button className="loadout-trigger" aria-label="我的套装" title="我的套装" aria-haspopup="dialog"
            onClick={() => setShowSets({ id: ++dialogSequence.current, save: false })}><Bookmark size={17} /><span>我的套装</span></button>
        </div>}
        <a className="version" href={`https://www.dota2.com/patches/${meta.patch}`} target="_blank" rel="noreferrer">
          <i aria-hidden /><div><strong>{meta.patch}</strong><span>构建 {meta.build}</span></div>
          <ArrowUpRight size={15} aria-hidden />
        </a>
        <Appearance />
      </header>
      {showSets && <Suspense fallback={null}>
        <LoadoutDialog key={showSets.id} saveTabs={showSets.save} hero={filters.hero?.id} choices={tabs.choices}
          close={() => setShowSets(active => active === showSets ? undefined : active)}
          sets={sets} setSets={next => {
            if (current && !next.includes(current)) selectSet()
            setSets(next)
          }}
          names={tabs.open.filter(name => graph.items.has(name))} open={(targets, set) => {
            setContext({ id: set.id, hero: set.hero })
            dispatch({ type: 'restore', targets })
            setShowSets(undefined)
            setPage('catalog')
          }} />
      </Suspense>}
      <div className="equipment-workspace" hidden={!inCatalog}>
        {tabBar && <div className="tab-header">
          {tabs.active && hero && <div className="set-context">
            <img src={import.meta.env.BASE_URL + 'heroes/' + hero.id + '.png'} alt="" />
            <b>{hero.label}</b>{associated && <span title={associated.title}>{associated.title}</span>}
            {adjusted && <small>已调整</small>}
          </div>}
          {tabBar}
        </div>}
        <div className="equipment-workspace-content">
          {panels}
          {!tabs.active && <EquipmentCatalog filters={filters} change={next => {
            if (next.hero !== filters.hero) setEditing(undefined)
            setFilters(next)
          }} select={pick} selection={selection} setSelection={next => {
            if (!next) setEditing(undefined)
            setSelection(next)
          }} search={selection && normalizeQuery(query) ? matches : undefined} batch={batch}>
            {filters.hero && <HeroLoadouts key={filters.hero.id + (current?.id ?? (selection ? 'new' : ''))}
              hero={filters.hero.id} sets={sets} setSets={next => {
                setReceipt({ message: next.length < (sets?.length ?? 0) ? '套装已删除' : '套装已保存' })
                setSets(next)
              }} selection={selection}
              current={current} select={selectSet} choices={tabs.choices} />}
          </EquipmentCatalog>}
        </div>
      </div>
      {consoleOpened && <div className="console-workspace" hidden={page !== 'console'}>
        <Suspense fallback={<p className="view-status" role="status">正在加载指令资料…</p>}>
          <MidwayConsole />
        </Suspense>
      </div>}
      <div hidden={page !== 'calculator'} style={{ minHeight: 0 }}>
        <VisitedPanel active={page === 'calculator'}>
          <Suspense fallback={<p className="view-status">加载计算器…</p>}>
            <AugmentCalculator />
          </Suspense>
        </VisitedPanel>
      </div>
      <div hidden={page !== 'stats'} style={{ minHeight: 0, minWidth: 0 }}>
        <VisitedPanel active={page === 'stats'}>
          <Suspense fallback={<p className="view-status" role="status">正在加载英雄统计…</p>}>
            <HeroStats active={page === 'stats'} open={openStatsItem} />
          </Suspense>
        </VisitedPanel>
      </div>
      {receipt && inCatalog && !tabs.active && <output className="loadout-receipt">{receipt.message}</output>}
      <footer className="footer">
        {page === 'stats' ? <span>迷乱奇境 · 本地统计快照</span> : page === 'calculator' ? <span>迷乱奇境 · 本地理论计算</span> : !inCatalog ? <span>迷乱奇境 · 本地单人测试</span> : tabs.active ? (
          <>
            {tabs.active === fusionId ? <span>点击节点多选 · 点击空白清除 · 图例聚焦路线</span> :
              <div className="legend" aria-label="装备拓扑图例"><span className="legend-selected">目标装备</span><span className="legend-upstream">上游材料</span><span className="legend-downstream">下游装备</span></div>}
            <div className="gestures">拖动平移 <i /> 滚轮缩放</div>
          </>
        ) : <span>{selection ? '点击物品选择或取消 · 可跨筛选保留选择' : '点击物品查看合成路径'}</span>}
        <a className="source" href={equipmentSource} target="_blank" rel="noreferrer">游戏数据 <ArrowUpRight size={13} aria-hidden /></a>
      </footer>
    </main>
  )
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
