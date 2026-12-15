import { lazy, Suspense, useRef, useState } from 'react'
import { Check, Copy, Terminal, MessageSquare } from 'lucide-react'
import { graph, midwayHeroes } from './equipment'
import { commandPreview, commands, consoleBuild, sources } from './midway-console'
import type { Command } from './midway-console'
import './midway-console.css'

const ItemGenerator = lazy(() => import('./ItemGenerator'))
const groups = [...new Set(commands.map(({ group }) => group))]

// navigator.clipboard requires a secure context. Manual selection also works over LAN HTTP.
async function tryCopy(text: string) {
  if (navigator.clipboard?.writeText) {
    try { await navigator.clipboard.writeText(text); return true } catch { /* Try the browser fallback. */ }
  }
  const el = document.createElement('textarea')
  el.value = text
  el.className = 'console-copy-helper'
  el.setAttribute('readonly', '')
  const focus = document.activeElement as HTMLElement | null
  document.body.append(el)
  el.select()
  try { return document.execCommand('copy') } catch { return false } finally { el.remove(); focus?.focus() }
}

function CommandCard({ command }: { command: Command }) {
  const { id, title, parameter, options, format, description, condition, place } = command
  const [value, setValue] = useState(command.initial ?? '')
  const [enemy, setEnemy] = useState(false)
  const [notice, setNotice] = useState('')
  const code = useRef<HTMLElement>(null)
  const preview = commandPreview(id, value, graph.items, midwayHeroes, enemy)
  const field = format.match(/<([^>]+)>/)?.[1]
  function change(next: string) {
    setValue(next)
    setNotice('')
  }
  async function copy() {
    if (!preview) return
    const success = await tryCopy(preview.text)
    if (code.current?.textContent !== preview.text) return
    if (!success) {
      const range = document.createRange()
      range.selectNodeContents(code.current)
      const selection = window.getSelection()
      selection?.removeAllRanges()
      selection?.addRange(range)
    }
    setNotice(success ? '已复制' : '请手动复制所选文本')
  }

  return (
    <article className="command-card" aria-label={title}>
      <header>
        <h3>{title}</h3>
        {preview && <span className="command-trust" data-trust={preview.trust}>{preview.trust}</span>}
      </header>
      <p>{description}</p>
      <div className="command-condition">
        <strong>{place === '控制台' ? <Terminal size={15} /> : <MessageSquare size={14} />}{place}</strong>
        <span>{condition}</span>
      </div>
      {field && <code className="command-format">{format}</code>}
      {options && <label className="command-field">{field}
        <select value={value} onChange={(event) => change(event.target.value)}>
          {options.map(([key, label]) => <option value={key} key={key}>{label}</option>)}
        </select>
      </label>}
      {(parameter === 'gold' || parameter === 'level') && <label className="command-field">{field}
        <input inputMode="numeric" value={value} aria-invalid={!preview} onChange={(event) => change(event.target.value)} />
      </label>}
      {parameter === 'unit' && <div className="command-unit">
        <label className="command-field">英雄
          <select value={value} onChange={(event) => change(event.target.value)}>
            {midwayHeroes.map((hero) => <option key={hero.id} value={hero.id}>{hero.label}</option>)}
          </select>
        </label>
        <label className="command-field">阵营
          <select value={enemy ? 'enemy' : 'ally'} onChange={(event) => {
            setEnemy(event.target.value === 'enemy')
            setNotice('')
          }}>
            <option value="ally">友方</option><option value="enemy">敌方</option>
          </select>
        </label>
      </div>}
      <div className="command-output">
        {preview ? <code ref={code}>{preview.text}</code> :
          <span role="status">{parameter === 'unit' ? '英雄名单不可用' : '请输入有效的正整数'}</span>}
        <button type="button" disabled={!preview} aria-label={`复制${title}指令`} onClick={copy}>
          {notice === '已复制' ? <><Check size={15} />已复制</> : <><Copy size={15} />复制</>}
        </button>
      </div>
      <footer>
        <span>来源</span>
        {preview?.trust === '已验证' && <span>用户实测</span>}
        {command.sources.map((key) => <a key={key} href={sources[key].url} target="_blank" rel="noreferrer">{sources[key].label}</a>)}
        <span role="status">{notice}</span>
      </footer>
    </article>
  )
}

export default function MidwayConsole() {
  const [active, setActive] = useState(groups[0])
  return (
    <section className="catalog console-page" aria-labelledby="console-title">
      <div className="catalog-heading">
        <h2 id="console-title">实用指令</h2>
        <span>指令标志核对构建 {consoleBuild}</span>
      </div>
      <p className="console-intro">仅用于本地单人局。先启动地图，再按使用条件开启作弊。聊天指令按 Enter 输入，控制台指令在游戏控制台输入。</p>
      <div className="command-workspace">
      <nav className="catalog-filter-options command-groups" aria-label="指令分类">
        {groups.map((group) => <button key={group} aria-pressed={active === group}
          onClick={() => setActive(group)}>{group}</button>)}
      </nav>
      <div className="command-grid">
        {commands.filter(({ group }) => group === active).map((command) =>
          command.parameter === 'item' ?
            <Suspense key={command.id} fallback={<p>正在加载物品库…</p>}>
              <ItemGenerator command={command} tryCopy={tryCopy} />
            </Suspense> :
          <CommandCard key={command.id} command={command} />)}
      </div>
      </div>
      <p className="console-note">已验证 · 用户在奇境中实测有效　／　资料支持 · 有公开用法，未逐项实测　／　待验证 · 奇境中的效果或适用条件仍不确定</p>
    </section>
  )
}
