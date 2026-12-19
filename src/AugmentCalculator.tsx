import { useState } from 'react'
import { RotateCcw } from 'lucide-react'
import { defaults, defaultCount, types, validRate, optimize } from './augment-calculator'
import type { Augment } from './augment-calculator'
import './augment-calculator.css'

const names = { B: '物品基础属性', A: '相邻增幅', G: '强化增幅' }
const images = {
  B: 'item_stat_bonus_png-9c5fd5bf',
  A: 'support_adjacent_png-55182d47',
  G: 'support_all_png-dcda21dc',
}
function badge(type: Augment) {
  return <span className="aug-badge" data-type={type}>
    <img alt="" src={import.meta.env.BASE_URL + 'console/dark_carnival_affix_' + images[type] + '.png'} />
    <b>{type}</b>
  </span>
}

type Plan = ReturnType<typeof optimize>['plans'][number]

function counts(plan: Plan) {
  return <span className="aug-counts">
    <span data-type="B">B ×{plan.b}</span><span data-type="A">A ×{plan.a}</span><span data-type="G">G ×{plan.g}</span>
  </span>
}

function Results({ plans }: { plans: Plan[] }) {
  const best = plans[0]
  return <>
    <section className="aug-panel aug-best">
      <div className="aug-summary" aria-live="polite">
        <div>最大基础属性总加成<strong key={best.total}>+{best.total}%</strong></div>
        <div>最终属性倍率<strong key={best.factor}>×{best.factor}</strong></div>
      </div>
      <div className="aug-title"><h3>最优排列</h3>{counts(best)}</div>
      <ol className="aug-sequence" aria-label="从左到右对应从上到下的槽位">
        {best.slots.map(({type},i) => <li key={type + i} data-linked={['AB','BA'].includes(best.path.slice(i,i+2)) || undefined}
          title={`第 ${i+1} 槽 · ${names[type]}`}>
          {badge(type)}<small>{i+1}</small>
        </li>)}
      </ol>
      <p><i /> 金线连接有效相邻强化，共 {best.edges} 处。从左到右对应装备从上到下的槽位。</p>
      <h3 className="aug-breakdown">逐槽计算</h3>
      <div className="aug-scroll">
        <table aria-label="最优排列计算明细">
          <thead><tr>{['槽位与强化','原始数值','相邻增幅','全局增幅','理论值','预计显示'].map(h => <th key={h}>{h}</th>)}</tr></thead>
          <tbody>{best.slots.map((slot,i) => {
            const base = slot.type === 'B'
            return <tr key={i}>
              <th scope="row"><div className="aug-slot"><small>{i+1}</small>
                <b data-type={slot.type}>{slot.type}</b>{names[slot.type]}</div></th>
              <td>{slot.original}%</td>
              <td>{base ? '+' + slot.adjacent + '%' : '—'}</td>
              <td>{base ? '+' + slot.global + '%' : '—'}</td>
              <td className={base ? 'aug-value' : undefined}>{slot.final}%</td>
              <td>{slot.display}%</td>
            </tr>
          })}</tbody>
        </table>
      </div>
      <p>仅 B 计入总加成，A 和 G 显示自身数值。预计显示按槽向上取整。</p>
    </section>
    <section className="aug-panel aug-ranks">
      <div className="aug-title"><h3>数量组合排名</h3><span>前 {plans.length} 组 · 含最优方案</span></div>
      <p>每组只列一种最优排列，从左到右对应槽位从上到下。同收益的不同组合分别保留。</p>
      <div className="aug-scroll">
        <table aria-label="数量组合排名">
          <thead><tr>{['排名','代表排列','强化数量','总加成','最终倍率','落后（百分点）'].map(h => <th key={h}>{h}</th>)}</tr></thead>
          <tbody>{plans.map((plan,i) => <tr key={plan.path}>
            <th scope="row">{i+1}{i < 2 && <small>{plan.gap === '0' ? '最优' : '次优'}</small>}</th>
            <td><div className="aug-path">{plan.slots.map(({type},j) =>
              <b data-type={type} key={j} title={names[type]}>{type}</b>)}</div></td>
            <td>{counts(plan)}</td><td className="aug-value">+{plan.total}%</td>
            <td>×{plan.factor}</td><td>{plan.gap}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </section>
  </>
}

export default function AugmentCalculator() {
  const [input, setInput] = useState(defaults)
  const [count, setCount] = useState(defaultCount)
  const valid = types.every(k => validRate(input[k]))
  return <section className="catalog aug-page" aria-labelledby="aug-heading">
    <div className="catalog-heading"><h2 id="aug-heading">强化搭配计算器</h2></div>
    <div className="aug-layout">
      <section className="aug-panel aug-settings">
        <div className="aug-title"><h3>强化参数</h3>
          <button onClick={() => { setInput(defaults); setCount(defaultCount) }}><RotateCcw size={13}/> 恢复默认值</button>
        </div>
        <p>默认使用远古品质数值，同类强化可重复。</p>
        {types.map(type => <label key={type}>
          {badge(type)}{names[type]}
          <span className="aug-input"><input inputMode="decimal" aria-label={names[type]} value={input[type]}
            aria-invalid={!validRate(input[type])} onChange={e => setInput({...input, [type]: e.target.value})} />%</span>
        </label>)}
        <h3>装备强化槽位</h3>
        <div className="catalog-filter-options" role="group" aria-label="装备强化槽位">
          {[1,2,3,4,5,6,7].map(n => <button key={n} aria-pressed={count === n} onClick={() => setCount(n)}>{n}</button>)}
        </div>
        <h3>实测机制</h3>
        <p>A 仅作用于紧邻的上、下两格 B，首尾不相邻。G 作用于所有 B。增幅相加，增幅器之间不互相强化。</p>
        <p>理论倍率仅适用于可按比例放大的装备属性。混合品质、库存限制和锁定槽位未纳入计算。</p>
      </section>
      {valid ? <Results plans={optimize(input,count).plans} /> :
        <p className="aug-panel" role="alert">请输入非负百分数，支持小数，例如 45.5。</p>}
    </div>
  </section>
}
