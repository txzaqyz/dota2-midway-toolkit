import { useMemo, useState } from 'react'
import { Check, Copy, Search, Terminal, X } from 'lucide-react'
import { MidwayHeroFilter } from './MidwayHeroFilter'
import { graph, midwayHeroes } from './midway-view'
import { EnhancementSlots, ItemPrices } from './ItemFacts'
import { stageOptions } from './catalog'
import type { CraftStage } from './catalog'
import { PreviewFacts, useItemPreview } from './CatalogEquipmentGrid'
import { categories, equipmentGroups, groupSouvenirs, itemBuild, itemCommands, itemSearch, kinds } from './console-items'
import type { Category, Kind, ConsoleItem } from './console-items'
import { sources } from './midway-console'
import type { Command } from './midway-console'
import type { ItemMode } from './item-mode'

declare const __CONSOLE_KEYS__: Record<string, string[]>
const search = itemSearch(__CONSOLE_KEYS__)
const modes: ItemMode[] = ['midway']
const tooltipId = 'command-item-preview'

function icon(item: ConsoleItem) {
  return <img className="item-icon" src={import.meta.env.BASE_URL + item.image} loading="lazy" alt="" />
}

function facts(item: ConsoleItem) {
  const equipment = graph.items.get(item.name)
  return <>
    <div className="preview-heading">
      {icon(item)}
      <div><h3>{item.label}</h3><p>{kinds[item.kind]} · {item.heroes === null ? '通用' :
        item.heroes.length ? '适用 ' + item.heroes.length + ' 位英雄' : '未列入英雄池'}</p></div>
    </div>
    {equipment && <div className="preview-metrics">
      <ItemPrices views={[{ mode: 'midway', details: item.details }]} />
      <EnhancementSlots view={{ mode: 'midway', enhancementSlotCount: equipment.enhancementSlotCount }} showMode={false} />
    </div>}
    {equipment && <p className="preview-note">槽位为商店装备容量，指令直接生成无槽位。</p>}
    <PreviewFacts view={{ mode: 'midway', details: item.details }} compare={false} />
    {item.details.notes?.map((note, i) => <p className="item-description" key={i}>{note}</p>)}
    {item.kind === 'augment' && !item.categories?.includes('tool') && <p className="item-description">多档数值仅供对照，直接生成仅为普通品质。</p>}
    <code className="preview-key">{item.name}</code>
  </>
}

function ItemGrid({ results, selection, toggle }: {
  results: ConsoleItem[]
  selection: Set<string>
  toggle: (name: string) => void
}) {
  const { preview, dismiss, openSoon, leave, tooltip } = useItemPreview(results, modes, facts, tooltipId)
  return <div className="command-item-grid">
    {results.map(item => {
      const active = preview?.item === item
      const selected = selection.has(item.name)
      return <button key={item.name} aria-pressed={selected} aria-describedby={active ? tooltipId : undefined}
        onPointerEnter={e => { if (e.pointerType === 'mouse') openSoon(item, e.currentTarget, active) }}
        onPointerLeave={e => { if (e.pointerType === 'mouse') leave() }}
        onFocus={e => { if (e.currentTarget.matches(':focus-visible')) openSoon(item, e.currentTarget, active) }}
        onBlur={leave} onClick={() => { dismiss(); toggle(item.name) }}>
        {icon(item)}<span>{item.label}</span>
        {item.kind === 'equipment' && <ItemPrices compact views={[{ mode: 'midway', details: item.details }]} />}
        {item.variant && <small>{item.variant}</small>}
        {selected && <Check className="command-check" size={16} aria-hidden />}
      </button>
    })}
    {!results.length && <p>没有匹配的物品</p>}
    {tooltip}
  </div>
}

export default function ItemGenerator({ command, tryCopy }: {
  command: Command
  tryCopy: (text: string) => Promise<boolean>
}) {
  const [kind, setKind] = useState<Kind>('equipment')
  const [category, setCategory] = useState<Category>()
  const [stages, setStages] = useState<CraftStage[]>([])
  const [hero, setHero] = useState<typeof midwayHeroes[number]>()
  const [query, setQuery] = useState('')
  const [selection, setSelection] = useState(new Set<string>())
  const [notice, setNotice] = useState('')
  const [manual, setManual] = useState('')
  const heroId = hero?.id ?? ''
  const results = useMemo(() => search(kind, heroId, query, category, stages), [kind, heroId, query, category, stages])
  const groups = useMemo(() => {
    if (kind === 'equipment') return equipmentGroups(results)
    if (kind === 'augment') return null
    const { primary, common } = groupSouvenirs(results, heroId)
    return [
      { label: (hero?.label ?? '英雄') + '专属纪念品', items: primary },
      { label: '通用纪念品', items: common },
    ]
  }, [kind, results, heroId, hero])
  const lines = useMemo(() => itemCommands(selection), [selection])

  function update(name?: string) {
    const next = new Set(selection)
    if (!name) next.clear()
    else if (!next.delete(name)) next.add(name)
    setSelection(next)
    setNotice('')
    setManual('')
  }

  async function copy(text: string, label: string) {
    const ok = await tryCopy(text)
    setNotice(ok ? '已复制' + label : '请手动复制下方文本')
    setManual(ok ? '' : text)
  }

  return <article className="command-card has-items" aria-label={command.title}>
    <header><h3>{command.title}</h3>
      <div className="command-condition"><strong><Terminal size={15} />{command.place}</strong>{command.condition}</div>
    </header>
    <p className="command-warning">直接生成的装备没有强化槽位，无法镶嵌强化。纪念品和镶嵌强化均为最低的普通品质。尚未确认可控制品质、等级或槽位的参数。</p>
    <div className="command-item-tools">
      <div className="catalog-modes" role="group" aria-label="物品类型">
        {(Object.keys(kinds) as Kind[]).map(key => <button key={key} aria-pressed={key === kind}
          onClick={() => { if (key !== kind) { setKind(key); setQuery('') } }}>{kinds[key]}</button>)}
      </div>
      <label className="search"><Search size={16} aria-hidden />
        <input aria-label="搜索生成物品" placeholder="中文名称、拼音或首字母" value={query} onChange={e => setQuery(e.target.value)} />
        {query && <button className="clear-search" aria-label="清空物品搜索" onClick={() => setQuery('')}><X size={15}/></button>}
      </label>
      <small>{results.length} 件</small>
    </div>
    <MidwayHeroFilter heroes={midwayHeroes} selected={hero} change={setHero} showAll />
    {kind === 'equipment' && <div className="catalog-filter-options craft-filters" role="group" aria-label="合成阶段">
      <button aria-pressed={!stages.length} onClick={() => setStages([])}>全部装备</button>
      {stageOptions.map(([key, label]) => <button key={key} aria-pressed={stages.includes(key)}
        onClick={() => setStages(prev => prev.includes(key) ? prev.filter(value => value !== key) : [...prev, key])}>
        {label}
      </button>)}
    </div>}
    {kind === 'augment' && <div className="catalog-filter-options augment-filters" role="group" aria-label="强化分类">
      <button aria-pressed={!category} onClick={() => setCategory(undefined)}>所有强化</button>
      {(Object.keys(categories) as Category[]).map(key =>
        <button key={key} aria-pressed={category === key} onClick={() => setCategory(key)}>{categories[key]}</button>)}
    </div>}
    <div className="generator-body">
      <div className="item-results" key={JSON.stringify([heroId, kind, query, category, stages])}>
        {groups ? groups.map(group => <section className="command-item-group" key={group.label}>
          <h4>{group.label} · {group.items.length}</h4>
          <ItemGrid results={group.items} selection={selection} toggle={update} />
        </section>) : <ItemGrid results={results} selection={selection} toggle={update} />}
      </div>
      <section className="item-batch" aria-label="已选物品">
        <div className="command-output">
          <strong>已选 {lines.length} 件</strong>
          <button disabled={!lines.length} onClick={() => update()}>清空</button>
          <button disabled={!lines.length} onClick={() => copy(lines.map(line => line.text).join('\n'), lines.length + ' 条指令')}><Copy size={14} />全部复制</button>
        </div>
        <p role="status" data-copied={notice.startsWith('已复制') || undefined}>{notice || command.description}</p>
        {manual && <textarea readOnly aria-label="手动复制指令" value={manual} onFocus={e => e.target.select()} autoFocus />}
        {!lines.length && <><code className="command-format">{command.format}</code><p>点击图标添加或移除物品。切换类型和英雄会保留已选物品。</p></>}
        <div className="batch-lines">
          {lines.map(({ item, trust, text }) => <div className="batch-line" key={item.name}>
            <header>{icon(item)}<strong>{item.label}{item.variant && ' · ' + item.variant}</strong><span className="command-trust" data-trust={trust}>{trust}</span>
              <button aria-label={'复制' + item.label} onClick={() => copy(text, ' · ' + item.label)}><Copy size={15}/></button>
              <button aria-label={'移除' + item.label} onClick={() => update(item.name)}><X size={16}/></button>
            </header>
            <code>{text}</code>
          </div>)}
        </div>
      </section>
    </div>
    <footer>来源 · 本地游戏文件 {itemBuild}、用户实测
      {command.sources.map(key => <a key={key} href={sources[key].url} target="_blank" rel="noreferrer">{sources[key].label}</a>)}
    </footer>
  </article>
}
