import { useState } from 'react'
import { Bookmark, Check } from 'lucide-react'
import { graph } from './midway-view'
import { itemLabel, type RecipeChoices } from './graph'
import { ItemIcon } from './ItemIcon'
import { loadoutId, restoreGear, selectionGear, writeStorage, type Loadout, type SavedGear } from './loadouts'
import './loadouts.css'

export function GearIcon({ gear }: { gear: SavedGear }) {
  const item = graph.items.get(gear.name)
  return item?.id === gear.id
    ? <span title={itemLabel(item)}><ItemIcon item={item} /></span>
    : <span className="missing-gear" title={gear.label + ' 已失效'}>?</span>
}

type Operation = 'copy' | 'rename' | 'delete'

export function HeroLoadouts({ hero, sets, setSets, selection, current, select, choices }: {
  hero: string
  sets: Loadout[] | null
  setSets: (next: Loadout[]) => void
  selection?: Set<string>
  current?: Loadout
  select: (set?: Loadout) => void
  choices?: Record<string, RecipeChoices>
}) {
  const [action, setAction] = useState<Operation>()
  const [title, setTitle] = useState('')
  const [message, setMessage] = useState('')
  if (!sets) return <p role="alert">无法读取本地套装，请检查存储权限和存档格式。</p>
  const visible = sets.filter(s => s.hero === hero)
  const warnings = current ? restoreGear(graph, current.gear).warnings : []
  const names = [...(selection ?? [])]
  const dirty = current && (current.gear.length !== names.length || current.gear.some((g, i) => g.name !== names[i]))

  function start(operation?: Operation) {
    setAction(operation)
    setTitle(operation === 'rename' ? current?.title ?? '' : '')
    setMessage('')
  }

  function commit(operation: Operation | 'save') {
    if (!sets || (operation !== 'copy' && !current)) return
    if ((operation === 'copy' || operation === 'rename') && !title.trim()) return
    let next: Loadout[]
    let saved: Loadout | undefined
    if (operation === 'delete') {
      next = sets.filter(s => s !== current)
    } else {
      if (operation === 'rename') {
        saved = { ...current!, title: title.trim() }
      } else {
        if (!selection?.size) return
        saved = {
          id: operation === 'copy' ? loadoutId() : current!.id,
          title: operation === 'copy' ? title.trim() : current!.title,
          hero, gear: selectionGear(graph, selection, current, choices),
        }
      }
      const replacement = saved
      next = operation === 'copy' ? [saved, ...sets] : sets.map(s => s === current ? replacement : s)
    }
    const error = writeStorage(sets, next)
    if (error) { setMessage(error); return }
    setSets(next)
    if (operation !== 'rename') select(saved)
    start()
    setMessage(operation === 'delete' ? '套装已删除' : '已保存')
  }

  return <section className="hero-sets" aria-label="已保存套装">
    <div className="hero-sets-bar">
      <h3><Bookmark size={15} />已保存套装 · {visible.length}</h3>
      {dirty && <small>修改未保存</small>}
      {current && <button disabled={!selection?.size} onClick={() => commit('save')}>保存修改</button>}
      {selection && <button disabled={!selection.size} onClick={() => start('copy')}>
        {current ? '另存为新套装' : '保存为新套装'}
      </button>}
      {current && <>
        <button onClick={() => start('rename')}>重命名</button>
        <button className="danger-action" onClick={() => start('delete')}>删除</button>
      </>}
      {message && !(dirty && message === '已保存') && <small role="status">{message}</small>}
    </div>
    {action && <form onSubmit={e => { e.preventDefault(); commit(action) }}>
      {action === 'delete' ? <span>确定删除「{current?.title}」？</span> :
        <input autoFocus aria-label="套装名称" maxLength={48} placeholder="输入套装名称"
          value={title} onChange={e => setTitle(e.target.value)} />}
      <button className={action === 'delete' ? 'danger-action' : undefined}
        disabled={action !== 'delete' && !title.trim() || action === 'copy' && !selection?.size}>
        {action === 'delete' ? '确认删除' : '确认保存'}
      </button>
      <button type="button" onClick={() => start()}>取消</button>
    </form>}
    <div className="hero-set-list">
      {visible.map(set => <button key={set.id} aria-pressed={current === set}
        onClick={() => { start(); select(set) }}>
        <strong>{current === set && <Check size={14} />}{set.title}</strong>
        <span className="loadout-icons">{set.gear.map(g => <GearIcon key={g.name} gear={g} />)}</span>
      </button>)}
      {!visible.length && <small>暂无套装，开启多选后可保存当前搭配。</small>}
    </div>
    {warnings.map(w => <small key={w}>{w}</small>)}
  </section>
}
