import { createContext, useContext, useState } from 'react'
import { Check, ChevronDown, ChevronUp, Minus, Plus, ShoppingCart, RotateCcw } from 'lucide-react'
import { itemLabel } from './graph'
import { ItemIcon } from './ItemIcon'
import { emptyProgress, type Progress, type PurchasePlan } from './purchase'
import './purchase.css'

type Controls = { plan: PurchasePlan; progress: Progress; update: (next: Progress) => void; focus?: string }
export const PurchaseContext = createContext<Controls | null>(null)
const price = (n: number | undefined) => n == null || !Number.isFinite(n) ? '未确认' : n.toLocaleString('zh-CN')

export function PurchaseButtons({ name, label, detail }: { name: string; label: string; detail?: boolean }) {
  const controls = useContext(PurchaseContext)
  const count = controls?.plan.countFor(name, controls.focus)
  if (!count || !controls) return null
  const { progress, plan, update } = controls
  const { done, total, undo, branch } = count
  const complete = done === total
  const open = progress.expanded.has(name)
  const change = (delta: number) => update(plan.change(name, delta, controls.focus))
  const toggle = () => {
    const expanded = new Set(progress.expanded)
    if (open) expanded.delete(name)
    else expanded.add(name)
    update({ ...progress, expanded })
  }
  return <div className={detail ? 'buy-detail' : 'purchase-controls nodrag nopan'} data-done={complete || undefined}
    onClick={event => event.stopPropagation()} onKeyDown={event => event.stopPropagation()}>
    {detail && <span>{controls.focus ? '本路线' : '全部路线'} · 已满足 {done}/{total}</span>}
    <button title={complete ? undo ? '取消完成' : '上层装备已合成' : '标记完成'}
      aria-label={(complete ? '取消完成 ' : '标记完成 ') + label} disabled={complete && !undo}
      aria-pressed={complete} onClick={() => change(complete ? -total : total)}>
      {detail ? complete ? undo ? '取消完成' : '已用于合成' : '全部完成' :
        complete ? <Check size={15} /> : <span className="buy-box" />}
    </button>
    {total > 1 && <>
      <button aria-label={'减少 ' + label} disabled={!undo} onClick={() => change(-1)}><Minus size={12} /></button>
      {!detail && <b>{done}/{total}</b>}
      <button aria-label={'增加 ' + label} disabled={complete} onClick={() => change(1)}><Plus size={12} /></button>
    </>}
    {branch && <button onClick={toggle} title={open ? '折叠材料' : '展开材料'} aria-expanded={open}
      aria-label={(open ? '折叠材料 ' : '展开材料 ') + label}>{open ? <ChevronUp size={15}/> : <ChevronDown size={15}/>}</button>}
  </div>
}

export function PurchaseBar({ plan, progress, update, locate, storageError }: Controls & {
  locate: (name: string) => void; storageError: boolean
}) {
  const [open, setOpen] = useState(true)
  const { total, remaining, fees, counts } = plan
  return <section className="buy-panel" aria-label="待购基础组件">
    <div className="buy-tools">
      <button className="buy-heading" aria-expanded={open} onClick={() => setOpen(!open)}>
        <ShoppingCart size={15}/>待购基础组件 {remaining.length}
        {open ? <ChevronDown size={14}/> : <ChevronUp size={14}/>}
      </button>
      <strong aria-live="polite">剩余 {price(total)} 金</strong>
      {fees !== 0 && <span>含图纸 {price(fees)} 金</span>}
      <button aria-pressed={progress.hide} onClick={() => update({ ...progress, hide: !progress.hide })}>
        {progress.hide ? '显示已完成' : '隐藏已完成'}</button>
      <button onClick={() => update({ ...progress, hide: false, expanded: new Set([...counts].filter(([,c]) => c.branch).map(([id]) => id)) })}>展开全部</button>
      <button disabled={!progress.marked.size} onClick={() => update(emptyProgress())}><RotateCcw size={13}/>重置购买进度</button>
    </div>
    {storageError && <span role="alert">无法保存本局进度，刷新后可能丢失。</span>}
    {open && <div className="buy-list">
      {!remaining.length && <span>{fees !== 0 ? '基础组件已购齐，合成后请勾选成品' : '基础组件已购齐'}</span>}
      {remaining.map(({ item, count }) => <button key={item.name} title={'定位 ' + itemLabel(item)} onClick={() => locate(item.name)}>
        <ItemIcon item={item}/><span>{itemLabel(item)} <b>×{count}</b>
          <small>单价 {price(item.details?.cost)} 金</small></span>
      </button>)}
    </div>}
  </section>
}
