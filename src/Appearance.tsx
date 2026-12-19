import { useLayoutEffect, useState } from 'react'
import { Check, Monitor, Palette, X } from 'lucide-react'

const themes = {
  gold: '暗夜鎏金', light: '极简浅色', ocean: '深海科技',
  violet: '奇境秘紫', lava: '熔岩赤焰', forest: '森林翡翠',
  ivory: '暖米白', mist: '雾霭蓝', mint: '薄荷绿', dusk: '暮色灰',
  lavender: '淡雅薰衣草', system: '跟随系统',
}
const motions = { full: '完整动效', simple: '简洁动效', off: '关闭动效' }

export default function Appearance() {
  const root = document.documentElement
  const [theme, setTheme] = useState(() => Object.hasOwn(themes, root.dataset.preference ?? '') ? root.dataset.preference! : 'gold')
  const [motion, setMotion] = useState(() => Object.hasOwn(motions, root.dataset.motion ?? '') ? root.dataset.motion! : 'full')
  const [temporary, setTemporary] = useState(false)

  useLayoutEffect(() => {
    const system = matchMedia('(prefers-color-scheme: light)')
    function apply() {
      root.dataset.preference = theme
      root.dataset.theme = theme === 'system' ? (system.matches ? 'light' : 'gold') : theme
      root.dataset.motion = motion
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(root).getPropertyValue('--canvas').trim())
    }
    apply()
    system.addEventListener('change', apply)
    return () => system.removeEventListener('change', apply)
  }, [theme, motion, root])

  function choose(nextTheme: string, nextMotion: string) {
    setTheme(nextTheme)
    setMotion(nextMotion)
    try {
      localStorage.setItem('midway.theme', nextTheme)
      localStorage.setItem('midway.motion', nextMotion)
      setTemporary(false)
    } catch { setTemporary(true) }
  }

  return <>
    <button className="appearance-toggle" popoverTarget="appearance" aria-label="外观设置" title="外观设置">
      <Palette size={19} />
    </button>
    <section popover="auto" id="appearance" aria-label="外观设置">
      <header><h2>外观设置</h2>
        <button popoverTarget="appearance" popoverTargetAction="hide" aria-label="关闭外观设置"><X size={18} /></button>
      </header>
      <div className="palettes" role="group" aria-label="界面主题">
        {Object.entries(themes).map(([key, label]) =>
          <button key={key} aria-pressed={theme === key} onClick={() => choose(key, motion)}>
            {key === 'system' ? <Monitor size={18} /> :
              <span aria-hidden className="swatch" data-theme={key}><i /><i /><i /></span>}
            {label}{theme === key && <Check size={15} />}
          </button>)}
      </div>
      <h3>界面动效</h3>
      <div className="motions" role="group" aria-label="界面动效">
        {Object.entries(motions).map(([key, label]) =>
          <button key={key} aria-pressed={motion === key} onClick={() => choose(theme, key)}>{label}</button>)}
      </div>
      <p className="reduced-note">系统已开启减少动态效果，当前暂停动效。</p>
      {temporary && <p role="alert">无法保存偏好，本次访问仍可使用。</p>}
    </section>
  </>
}
