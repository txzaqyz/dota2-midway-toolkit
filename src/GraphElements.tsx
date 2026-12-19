import { BaseEdge, getBezierPath, Handle, Position } from '@xyflow/react'
import type { EdgeProps, NodeProps } from '@xyflow/react'
import { memo } from 'react'
import { Coins } from 'lucide-react'
import { itemLabel } from './graph'
import type { EquipmentEdge, EquipmentNode } from './layout'
import { ItemIcon } from './ItemIcon'
import { toBezierPath } from './edge-path'
import { PurchaseButtons } from './PurchaseBar'

export const EquipmentCard = memo(function EquipmentCard({ data }: NodeProps<EquipmentNode>) {
  const { item, focus, quantities, quantityLabel, owners, target, variants, dim } = data
  const { parents } = data
  const parentNames = parents?.map(itemLabel).join('、')
  const title = [itemLabel(item), parentNames && '直接合成：' + parentNames,
    owners?.map((o) => `${o.number} · ${o.label}`).join('、'), quantityLabel]
    .filter(Boolean).join('\n')
  const color = target?.color ?? owners?.[0].color
  return (
    <div className={`equipment-card ${owners ? 'fusion-card' : focus}${dim ? ' is-dim' : ''}${target ? ' is-target' : ''}`}
      data-stage={data.stage} data-inspected={data.inspected || undefined} style={color ? { borderColor: color } : undefined} title={title}>
      <Handle type="target" position={Position.Bottom} isConnectable={false} />
      {owners && <>
        <PurchaseButtons name={item.name} label={itemLabel(item)} />
        <i className="route-stripe">{owners.map((owner) =>
          <i key={owner.name} style={{ background: owner.color }} />)}</i>
        <b className="route-badge" style={{ color }}>
          {target && `目标 ${target.number}`}
          {owners.length > 1 ? ` 共享 ${owners.length}` : !target && `#${owners[0].number}`}
          {variants && variants.size > 1 && owners.length > 1 && ' · 多配方'}
        </b>
      </>}
      <ItemIcon item={item} />
      <span className="node-caption">
        {itemLabel(item)}
        <small className="node-value">
          {item.details?.cost != null && <><Coins size={11} aria-hidden />{item.details.cost.toLocaleString('zh-CN')}</>}
          {quantities?.map((count) => <strong key={count} className="node-quantity">×{count}</strong>)}
        </small>
      </span>
      {parents && <div className="direct-parents" title={`直接合成：${parentNames}`}>
        <b>用于</b>
        {parents.slice(0, 3).map((parent) =>
          <i key={parent.name} title={itemLabel(parent)}><ItemIcon item={parent} /></i>)}
        {parents.length > 3 && <strong>+{parents.length - 3}</strong>}
      </div>}
      <Handle type="source" position={Position.Top} isConnectable={false} />
    </div>
  )
})

export const RecipeLine = memo(function RecipeLine(props: EdgeProps<EquipmentEdge>) {
  const { id, data } = props
  const path = (data && toBezierPath(data.points)) ?? getBezierPath(props)[0]
  if (data?.uses) {
    const uses = data.uses
    const shared = uses.length > 1
    return <g className={`fusion-edge${data.dim ? ' is-dim' : ''}`}>
      <title>{data.endpoints + '\n' + uses.map(({ owner, variant, count }) =>
        `${owner.number} · ${owner.label} · 配方 ${variant + 1} ×${count}`).join('\n')}</title>
      <path d={path} fill="none" stroke="var(--canvas)" strokeWidth={shared ? 6 : 5} pointerEvents="stroke" />
      {uses.map(({ owner }, index) => <path key={owner.name} d={path} fill="none"
        stroke={owner.color} strokeWidth={shared ? 3 : 2} pointerEvents="stroke"
        pathLength={shared ? uses.length * 3 : undefined}
        strokeDasharray={shared ? `1 ${uses.length - 1}` : undefined}
        strokeDashoffset={shared ? -index : undefined} />)}
    </g>
  }
  return <BaseEdge id={id} path={path} className={`recipe-line ${data?.focus ?? ''}`} interactionWidth={0} />
})
