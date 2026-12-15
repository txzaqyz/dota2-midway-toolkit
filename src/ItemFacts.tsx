import { Coins, Diamond, Gem } from 'lucide-react'
import { enhancementSlotLabel } from './graph'
import { itemModeLabel, itemPriceRows, midwayLabel } from './item-mode'
import type { ItemModeView } from './item-mode'

export function EffectText({ text }: { text: string }) {
  return <>{text.split(/([+−-]?\d+(?:\.\d+)?(?:[%％]|秒|点|次|层|倍|码)?)/g)
    .map((part, i) => {
      if (!(i % 2)) return part
      const kind = part.endsWith('秒') ? 'time' : /[%％]$/.test(part) ? 'percent' : 'amount'
      return <b className="effect-value" data-value={kind} key={i}>{part}</b>
    })}</>
}

export function ItemPrices({ views, compact = false }: { views: ItemModeView[]; compact?: boolean }) {
  return <span className={`item-prices${compact ? ' item-prices-compact' : ''}`}>
    {itemPriceRows(views).map(({ mode, price }) => {
      const label = mode ? itemModeLabel(mode) : ''
      return <span className="item-price" key={mode ?? 'shared'} aria-label={`${label}${price === undefined ? '价格未确认' : `标价 ${price} 金币`}`}>
        <Coins size={compact ? 12 : 15} aria-hidden />
        {label && <span className="item-price-mode">{compact && mode === 'midway' ? '奇境' : label}</span>}
        <b>{price ?? (compact ? '—' : '未确认')}</b>
      </span>
    })}
  </span>
}

export function EnhancementSlots({ view, showMode, compact = false }: { view: ItemModeView; showMode: boolean; compact?: boolean }) {
  const slots = enhancementSlotLabel(view, compact)
  if (!slots) return null
  if (compact) {
    const label = `${midwayLabel}强化槽位 ${slots}`
    return <span className="catalog-item-slots" aria-label={label}>
      <Diamond size={11} aria-hidden />
      <strong>{slots}</strong>
      {showMode && <small>奇境</small>}
    </span>
  }
  return (
    <div className="enhancement-slots">
      <Gem size={16} aria-hidden />
      <span>{showMode ? `${midwayLabel}强化槽位` : '可镶嵌强化槽位'}</span>
      <strong>{slots}</strong>
    </div>
  )
}

export function ItemAttributes({ details }: Pick<ItemModeView, 'details'>) {
  const stats = details?.stats
  return (
    <section className="attribute-panel" aria-label="属性加成">
      <h4>属性加成</h4>
      {stats?.length ? (
        <dl>{stats.map(({ label, value }, index) => (
          <div key={index}><dt>{label}</dt><dd>{value}</dd></div>
        ))}</dl>
      ) : <p className="detail-empty">暂无属性数据</p>}
    </section>
  )
}
