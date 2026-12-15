import { useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2, X } from 'lucide-react'
import { graph, midwayHeroes } from './midway-view'
import { itemLabel, type RecipeChoices } from './graph'
import { ItemIcon } from './ItemIcon'
import { MidwayHeroFilter } from './MidwayHeroFilter'
import { findEquipment } from './equipment-search'
import { captureGear, loadoutId, moveGear, restoreGear, writeStorage, type Loadout } from './loadouts'
import { GearIcon } from './HeroLoadouts'
import type { RouteTarget } from './tabs'
import './loadouts.css'

export default function LoadoutDialog({ hero, names, choices, open, close, sets, setSets }: {
  sets: Loadout[] | null
  setSets: (next: Loadout[]) => void
  hero?: string
  names: string[]
  choices?: Record<string, RecipeChoices>
  open: (targets: RouteTarget[]) => void
  close: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [draft, edit] = useState<Loadout>()
  const [query, search] = useState('')
  const [removing, remove] = useState<string>()
  const [error, setError] = useState('')
  useEffect(() => { dialog.current?.showModal() }, [])

  function persist(next: Loadout[]) {
    if (!sets) return
    const message = writeStorage(sets, next)
    setError(message)
    if (message) return
    setSets(next)
    edit(undefined)
    remove(undefined)
  }
  function begin(set?: Loadout) {
    edit(set ?? { id: '', hero: hero ?? '', title: '',
      gear: names.map(name => captureGear(graph, name, choices?.[name])) })
    search('')
    remove(undefined)
    setError('')
  }

  const selected = midwayHeroes.find(h => h.id === draft?.hero)
  const matches = draft && query.trim() ? findEquipment(query).filter(item =>
    !draft.gear.some(g => g.name === item.name)) : []
  const changeGear = (gear: Loadout['gear']) => { if (draft) edit({ ...draft, gear }) }

  return <dialog ref={dialog} className="loadouts" aria-labelledby="loadout-title" onCancel={close}>
    <header>
      <h2 id="loadout-title">{draft ? draft.id ? '编辑套装' : '新建套装' : '我的套装'}</h2>
      <button aria-label="关闭我的套装" onClick={close}><X size={18} /></button>
    </header>
    {error && <p role="alert">{error}</p>}
    {!sets ? <p role="alert">无法读取本地套装。请检查浏览器存储权限及存档格式，原数据未被覆盖。</p>
      : draft ? <>
        <input aria-label="套装名称" placeholder="套装名称" maxLength={48} value={draft.title}
          onChange={e => edit({ ...draft, title: e.target.value })} />
        <MidwayHeroFilter heroes={midwayHeroes} selected={selected}
          change={h => edit({ ...draft, hero: h?.id ?? '' })} />
        <h3>装备顺序 · {draft.gear.length} 件</h3>
        <div className="loadout-order">
          {draft.gear.map((g, i) => {
            const item = graph.items.get(g.name)
            const label = item?.id === g.id ? itemLabel(item) : g.label + '（已失效）'
            return <div key={g.name}>
              <small>{i + 1}</small><GearIcon gear={g} /><strong>{label}</strong>
              <button aria-label={'上移' + label} disabled={!i}
                onClick={() => changeGear(moveGear(draft.gear, i, i - 1))}><ArrowUp size={15} /></button>
              <button aria-label={'下移' + label} disabled={i === draft.gear.length - 1}
                onClick={() => changeGear(moveGear(draft.gear, i, i + 1))}><ArrowDown size={15} /></button>
              <button aria-label={'移除' + label}
                onClick={() => changeGear(draft.gear.filter(row => row !== g))}><X size={15} /></button>
            </div>
          })}
        </div>
        <input aria-label="添加装备" placeholder="添加装备 · 输入中文或拼音" value={query}
          onChange={e => search(e.target.value)} />
        {query.trim() && <div className="loadout-results">
          {matches.map(item => <button key={item.name} onClick={() => {
            changeGear([...draft.gear, captureGear(graph, item.name, choices?.[item.name])])
            search('')
          }}><ItemIcon item={item} lazy />{itemLabel(item)}</button>)}
          {!matches.length && <p>没有可添加的匹配装备</p>}
        </div>}
        <footer>
          <small>{!selected ? '请选择英雄' : !draft.title.trim() ? '请输入套装名称' : !draft.gear.length ? '请添加装备' : ''}</small>
          <button onClick={() => { edit(undefined); setError('') }}>取消</button>
          <button className="loadout-primary" disabled={!selected || !draft.title.trim() || !draft.gear.length}
            onClick={() => {
              const saved = { ...draft, title: draft.title.trim(), id: draft.id || loadoutId() }
              persist(draft.id ? sets.map(s => s.id === draft.id ? saved : s) : [saved, ...sets])
            }}>保存套装</button>
        </footer>
      </> : <>
        <div className="loadout-tools">
          <p>仅保存在当前浏览器。打开时按套装顺序恢复配方，保留其他标签。</p>
          <button className="loadout-primary" onClick={() => begin()}><Plus size={16} />
            {names.length ? '保存当前装备 · ' + names.length + ' 件' : '新建套装'}</button>
        </div>
        {!sets.length && <p className="loadout-empty">还没有套装。打开装备标签后可一次保存，也可新建并搜索添加。</p>}
        {sets.map(set => {
          const owner = midwayHeroes.find(h => h.id === set.hero)
          const { targets, warnings } = restoreGear(graph, set.gear)
          return <article key={set.id}>
            <div className="loadout-row">
              <button className="loadout-open" disabled={!targets.length} aria-label={'打开套装 ' + set.title}
                onClick={() => open(targets)}>
                <span className="loadout-owner">
                  {owner && <img src={import.meta.env.BASE_URL + 'heroes/' + owner.id + '.png'} alt="" />}
                  {owner?.label ?? '英雄已移除'}
                </span>
                <span><strong>{set.title}</strong><span className="loadout-icons">
                  {set.gear.map(g => <GearIcon key={g.name} gear={g} />)}
                </span></span>
              </button>
              <button aria-label={'编辑套装 ' + set.title} onClick={() => begin(set)}><Pencil size={16} /></button>
              <button aria-label={'删除套装 ' + set.title} onClick={() => remove(set.id)}><Trash2 size={16} /></button>
            </div>
            {warnings.map(w => <p role="status" key={w}>{w}</p>)}
            {removing === set.id && <footer>
              <small>删除后无法恢复</small>
              <button onClick={() => remove(undefined)}>取消</button>
              <button className="loadout-danger" onClick={() => persist(sets.filter(s => s.id !== set.id))}>确认删除</button>
            </footer>}
          </article>
        })}
      </>}
  </dialog>
}
