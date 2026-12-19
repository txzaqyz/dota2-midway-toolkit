import { useEffect, useState } from 'react'
import { ArrowUpRight, ChartNoAxesCombined, ChevronDown, ChevronUp } from 'lucide-react'
import { EquipmentPreviewContent, PreviewFacts, useItemPreview } from './CatalogEquipmentGrid'
import { kinds, type ConsoleItem } from './console-items'
import { graph, midwayHeroes } from './midway-view'
import { statsItems as items, rankings, teammates, type Metrics, type Sample, type Team } from './hero-stats'
import index from './stats-data/index.json'
import './hero-stats.css'

const tabs = { final: '最终装备', bought: '购买记录', starting: '初始纪念品', later: '后续纪念品',
  augments: '镶嵌强化', skills: '技能加点', teams: '阵容搭配' }
type Tab = keyof typeof tabs
type Detail = Record<Exclude<Tab, 'teams' | 'skills'>, Sample> & {
  skills: { label: string; image: string; id: number }[]
  points: number[][]
}
type Snapshot = { updated: string } & (Detail | { teams: Team[] } | Pick<Detail, 'starting' | 'later'>)
const loaders = import.meta.glob<Snapshot>(['./stats-data/*.json', '!./stats-data/index.json'], { import: 'default' })
const base = import.meta.env.BASE_URL
const pct = (v: number) => (v * 100).toFixed(1) + '%'
const num = new Intl.NumberFormat('zh-CN').format
const date = (v: string) => new Date(v).toLocaleString('sv-SE', { timeZone: 'Asia/Shanghai' }).slice(0, 16)
const heroes = index.heroes.map(h => ({ ...h, label: midwayHeroes.find(m => m.id === h.key)!.label,
  image: base + 'heroes/' + h.key + '.png' }))
const known = new Set(heroes.map(h => h.id))
const modes: ['midway'] = ['midway']
// 7029 活动包 npc_items_custom、中文提示。仅统计有此记录，不能加入商店图。
const antique: ConsoleItem = {
  name: 'item_dark_carnival_unwavering_condition', label: '坚毅之件', image: 'stats/unwavering_condition.png',
  kind: 'equipment', heroes: [], details: {
    stats: [{ label: '魔法抗性', value: '+40%' }, { label: '状态抗性', value: '+30%' }, { label: '全属性', value: '+10' }],
    effects: [{ title: '被动：坚定不移', text: '最大生命值不能超过1800。' }],
  },
}

function Rate({ value, win = false }: { value: number; win?: boolean }) {
  return <span className="stats-bar" data-win={win || undefined}
    style={{ backgroundSize: pct(value) + ' 3px, 100% 3px' }}>{pct(value)}</span>
}

function useSort(initial: keyof Metrics) {
  const [metric, setMetric] = useState(initial)
  const [asc, setAsc] = useState(false)
  const header = (key: keyof Metrics, label: string) => {
    const Arrow = asc ? ChevronUp : ChevronDown
    return <th aria-sort={metric === key ? asc ? 'ascending' : 'descending' : undefined}>
      <button onClick={() => { setMetric(key); setAsc(key === metric && !asc) }}>
        {label}{metric === key && <Arrow size={13} />}
      </button>
    </th>
  }
  return { metric, asc, header }
}

function RankTable({ sample, tab, open }: { sample: Sample; tab: Tab; open: (name: string) => void }) {
  const { metric, asc, header } = useSort('pick')
  const [minPick, setMin] = useState(0)
  const gear = tab === 'final' || tab === 'bought'
  const rows = rankings(sample.rows.filter(r => r.pick * 100 >= minPick), metric, asc)
    .map(r => ({ ...r, item: r.id === 13165 ? antique : items.get(r.name)! }))
  const { openSoon, leave, dismiss, tooltip, preview } = useItemPreview(rows.map(r => r.item), modes, item =>
    graph.items.has(item.name) ? <EquipmentPreviewContent item={graph.items.get(item.name)!} modes={modes} /> : <>
    <div className="preview-heading"><img className="item-icon" src={base + item.image} alt="" />
      <div><h3>{item.label}</h3><p>{kinds[item.kind]} · 迷乱奇境</p></div></div>
    <PreviewFacts view={{ mode: 'midway', details: item.details }} compare={false} />
    {item.details.notes?.map((note, i) => <p className="item-description" key={i}>{note}</p>)}
  </>, 'stats-preview')
  return <>
    <div className="stats-note">
      <span>{gear ? '≥30 分钟且有购买日志 · ' : ''}样本 <b>{num(sample.runs)}</b> 场
        {sample.laterRuns != null && ' · 其中后续 ' + num(sample.laterRuns) + ' 场（选择率沿用总样本）'}
        {' · '}{tab === 'later' && '后续'}基准胜率 <b>{pct(sample.base)}</b></span>
      <label>选择率 <select value={minPick} onChange={e => setMin(Number(e.target.value))}>
        {[0, 1, 5, 10, 20].map(n => <option key={n} value={n}>{n ? '≥ ' + n + '%' : '全部'}</option>)}
      </select></label>
    </div>
    <div className="stats-scroll">
      <table><thead><tr><th>{tabs[tab]} · {rows.length}</th>
        {header('pick', '选择率')}{header('win', '胜率')}<th title="该行胜率减去当前样本基准胜率，单位为百分点">胜率差</th>
        {gear && <th title="来源价格除以正胜率差（百分点），非因果收益">金币/点</th>}
        {tab === 'augments' && <th>平均等级</th>}{header('runs', '场次')}</tr></thead>
        <tbody>{rows.map(({ item, id, win, pick, runs, cost, level }) => {
          const delta = win - sample.base
          const link = graph.items.has(item.name)
          return <tr key={id}>
            <td><button className="stats-object" aria-describedby={preview?.item === item ? 'stats-preview' : undefined}
              onPointerEnter={e => { if (e.pointerType === 'mouse') openSoon(item, e.currentTarget, false) }}
              onPointerLeave={leave} onFocus={e => { if (e.currentTarget.matches(':focus-visible')) openSoon(item, e.currentTarget, false) }}
              onBlur={leave} onClick={e => {
                if (link) { dismiss(); open(item.name) }
                else if (preview?.item === item) dismiss()
                else openSoon(item, e.currentTarget, false)
              }}>
              <img src={base + item.image} loading="lazy" alt="" />
              <span>{item.label}{item.variant && ' · ' + item.variant}
                {(id === 931 || id === 12854) && ' #' + id}{item === antique && '（无图鉴）'}</span>
              {link && <ArrowUpRight size={13} />}</button></td>
            <td><Rate value={pick} /></td><td><Rate value={win} win /></td>
            <td className={delta >= 0 ? 'stats-green' : 'stats-red'}>{delta > 0 && '+'}{(delta * 100).toFixed(1)}</td>
            {gear && <td>{cost && delta > 0 ? num(Math.round(cost / (100 * delta))) : '—'}</td>}
            {tab === 'augments' && <td>{level?.toFixed(2) ?? '—'}</td>}
            <td>{num(runs)}</td></tr>
        })}</tbody>
      </table>
      {!rows.length && <p>没有符合条件的记录</p>}
      <p>胜率差单位为百分点。{gear && '金币/点按来源价格除以正胜率差计算。点击带箭头的装备查看合成图。'}</p>
    </div>{tooltip}
  </>
}

function Skills({ data }: { data: Detail }) {
  const { skills, points } = data
  return <>
    <p>≥30 分钟的抽样对局 · 每列为一次加点，金色标出当次最高占比。来源未单列技能样本数，逐列最高项不一定组成实际对局的完整路线。</p>
    <div className="stats-scroll">
      <table className="stats-skills"><thead><tr><th>技能</th>{points.map((_, i) => <th key={i}>{i + 1}</th>)}</tr></thead>
        <tbody>{skills.map((a, i) => <tr key={a.id}><td><span className="stats-object"><img src={base + a.image} alt="" />{a.label}</span></td>
          {points.map((p, j) => <td key={j} title={a.label + ' · ' + pct(p[i])} className={p[i] && p[i] === Math.max(...p) ? 'stats-best' : ''}>
            {p[i] ? Math.round(p[i] * 100) + '%' : '—'}</td>)}</tr>)}</tbody>
      </table>
    </div>
  </>
}

function Teams({ teams, id }: { teams: Team[]; id: number }) {
  const [extra, setExtra] = useState<number[]>([])
  const results = teammates(teams, [id, ...extra], known)
  return <>
    <p>固定当前英雄，最多再选两位队友。按包含所选英雄的阵容统计其余英雄的共同胜率，列出前十名。</p>
    <div className="stats-picks">{heroes.filter(h => h.id !== id).map(h =>
      <button key={h.id} title={h.label} aria-pressed={extra.includes(h.id)}
        disabled={extra.length === 2 && !extra.includes(h.id)}
        onClick={() => setExtra(extra.includes(h.id) ? extra.filter(x => x !== h.id) : [...extra, h.id])}>
        <img src={h.image} alt={h.label} /></button>)}</div>
    <div className="stats-scroll"><table><thead><tr><th>可搭配英雄</th><th>共同胜率</th><th>共同场次</th></tr></thead>
      <tbody>{results.map(r => {
        const h = heroes.find(h => h.id === r.id)!
        return <tr key={r.id}><td><span className="stats-object"><img src={h.image} alt="" />{h.label}</span></td>
          <td className="stats-green">{pct(r.win)}</td><td>{num(r.runs)}</td></tr>
      })}</tbody></table>{!results.length && <p>暂无该阵容记录</p>}</div>
  </>
}

function Breakdown({ file, tab, id, open }: { file: string; tab: Tab; id: number; open: (name: string) => void }) {
  const [data, setData] = useState<Snapshot>()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let stale = false
    async function load() {
      const d = await loaders['./stats-data/' + file + '.json']()
      if (stale) return
      if (d.updated !== index.updated) throw Error('统计时间不一致')
      setData(d)
    }
    load().catch(() => { if (!stale) setFailed(true) })
    return () => { stale = true }
  }, [file])
  if (failed) return <p role="alert">统计快照加载失败或版本不一致，请刷新后重试。</p>
  if (!data) return <p role="status">正在读取统计…</p>
  if ('teams' in data) return <Teams key={id} teams={data.teams} id={id} />
  if (tab === 'starting' || tab === 'later') return <RankTable key={tab} sample={data[tab]} tab={tab} open={open} />
  if (!('skills' in data) || tab === 'teams') return null
  if (tab === 'skills') return <Skills data={data} />
  return <RankTable key={tab} sample={data[tab]} tab={tab} open={open} />
}

export default function HeroStats({ active, open }: { active: boolean; open: (name: string) => void }) {
  const { metric, asc, header } = useSort('win')
  const [hero, select] = useState(() => rankings(heroes, 'win')[0])
  const [tab, change] = useState<Tab>('final')
  const [all, setAll] = useState(false)
  const souvenir = tab === 'starting' || tab === 'later'
  const file = tab === 'teams' ? 'teams' : souvenir && all ? 'all' : String(hero.id)
  return <section className="stats-page">
    <header className="stats-source">
      <h2><ChartNoAxesCombined size={20} />英雄数据排行</h2>
      <span>总计 <b>{num(index.runs)}</b> 场 · {date(index.since)} 至 {date(index.updated)} 更新（北京时间）</span>
      <a href="https://midwaystats.com/" target="_blank" rel="noreferrer">MidwayStats · OpenDota ↗</a>
    </header>
    <div className="stats-board">
      <section className="stats-panel stats-list">
        <div className="stats-scroll"><table>
          <thead><tr><th>英雄 · {heroes.length}</th>{header('win', '胜率')}{header('pick', '选择率')}{header('runs', '场次')}</tr></thead>
          <tbody>{rankings(heroes, metric, asc).map((h, i) => <tr key={h.id} className={h === hero ? 'is-current' : ''}
            onClick={() => { select(h); setAll(false) }}>
            <td><button className="stats-object" aria-pressed={h === hero}><small>{i + 1}</small><img src={h.image} alt="" />{h.label}</button></td>
            <td><Rate value={h.win} win /></td><td><Rate value={h.pick} /></td><td>{num(h.runs)}</td>
          </tr>)}</tbody>
        </table></div>
      </section>
      <section className="stats-panel stats-detail">
        <div className="stats-hero"><img src={hero.image} alt="" /><div><h2>{hero.label}</h2>
          <p>{num(hero.wins)} 胜</p></div>
          <div className="stats-runs">总场次<b>{num(hero.runs)}</b></div>
          <div>胜率<b>{pct(hero.win)}</b></div><div>选择率<b>{pct(hero.pick)}</b></div>
        </div>
        <div className="stats-tabs">{(Object.keys(tabs) as Tab[]).map(t =>
          <button key={t} aria-pressed={tab === t} onClick={() => change(t)}>{tabs[t]}</button>)}</div>
        {souvenir && <div className="stats-tabs"><button aria-pressed={!all} onClick={() => setAll(false)}>{hero.label}</button>
          <button aria-pressed={all} onClick={() => setAll(true)}>全英雄汇总</button></div>}
        {active && <Breakdown key={file} file={file} tab={tab} id={hero.id} open={open} />}
      </section>
    </div>
    <p>英雄选择率按总场次计算，同场可计入多位英雄。各榜样本不同，胜率受进度、阵容及样本量影响，高胜率不代表最优选择。</p>
  </section>
}
