import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check } from 'lucide-react'
import { previewEffects, previewGap, previewPlacement } from './equipment-preview'
import { itemLabel } from './graph'
import type { Item } from './graph'
import { EffectText, EnhancementSlots, ItemAttributes, ItemPrices } from './ItemFacts'
import { ItemIcon } from './ItemIcon'
import { itemDetailViews, itemModeLabel, itemModeViews } from './item-mode'
import type { ItemMode, ItemModeView } from './item-mode'

type Target<T> = { item: T; anchor: HTMLButtonElement }
type Timer = 'open' | 'close'
type Timers = Partial<Record<Timer, number>>

const previewId = 'catalog-equipment-preview'
const openDelay = 200
const closeDelay = 170

function cancelTimer(timers: Timers, timer: Timer) {
  window.clearTimeout(timers[timer])
  delete timers[timer]
}

function containsPoint(element: HTMLElement | null, x: number, y: number, gap = 0) {
  if (!element) return false
  const { left, right, top, bottom } = element.getBoundingClientRect()
  return x >= left - gap && x <= right + gap && y >= top - gap && y <= bottom + gap
}

export function PreviewFacts({ view, compare }: { view: ItemModeView; compare: boolean }) {
  const { details } = view
  const { active, passive, other } = previewEffects(details?.effects)
  const sections = [
    { label: '主动效果', effects: active },
    { label: '被动效果', effects: passive },
    { label: '其他效果', effects: other },
  ]
  return (
    <div className="item-mode-content">
      {compare && <h4 className="item-mode-heading">{itemModeLabel(view.mode)}</h4>}
      <ItemAttributes details={details} />
      {sections.filter(({ effects }) => effects.length > 0).map(({ label, effects }) => (
        <section className="preview-effects" key={label} aria-label={label}>
          <h4>{label}</h4>
          {effects.map(({ title, text }, index) => (
            <div className="item-effect" key={index}>
              {title && <h5>{title.replace(/^(主动|被动)[：:]\s*(?=.)/, '')}</h5>}
              {text && <p><EffectText text={text} /></p>}
            </div>
          ))}
        </section>
      ))}
      {details?.description && <p className="item-description"><EffectText text={details.description} /></p>}
    </div>
  )
}

export function EquipmentPreviewContent({ item, modes }: { item: Item; modes: ItemMode[] }) {
  const views = itemModeViews(item, modes)
  const details = itemDetailViews(views)
  return (
    <>
      <header className="preview-heading">
        <ItemIcon item={item} />
        <div>
          <p>{views.map(({ mode }) => itemModeLabel(mode)).join(' · ')}</p>
          <h3>{itemLabel(item)}</h3>
          <div className="preview-metrics">
            <ItemPrices views={views} />
            {views.map(view => <EnhancementSlots key={view.mode} view={view} showMode={modes.length > 1} />)}
          </div>
        </div>
      </header>
      {details.map((view) => <PreviewFacts key={view.mode} view={view} compare={details.length > 1} />)}
    </>
  )
}

type CardProps = {
  item: Item
  modes: ItemMode[]
  selected?: boolean
  previewed: boolean
  select: (item: Item) => void
  dismiss: () => void
  enter: (item: Item, anchor: HTMLButtonElement, previewed: boolean) => void
  leave: () => void
  card: React.RefObject<HTMLElement | null>
}

const CatalogCard = memo(function CatalogCard({
  item, modes, selected, previewed, select, dismiss, enter, leave, card,
}: CardProps) {
  const views = itemModeViews(item, modes)
  const [midway] = itemModeViews(item, ['midway'])
  return <button type="button" className="catalog-item" aria-pressed={selected}
    onClick={() => { dismiss(); select(item) }}
    aria-describedby={previewed ? previewId : undefined}
    onPointerEnter={(event) => {
      if (event.pointerType === 'mouse' && !containsPoint(card.current, event.clientX, event.clientY, previewGap)) {
        enter(item, event.currentTarget, previewed)
      }
    }}
    onPointerLeave={(event) => { if (event.pointerType === 'mouse') leave() }}
    onFocus={(event) => { if (event.currentTarget.matches(':focus-visible')) enter(item, event.currentTarget, previewed) }}
    onBlur={leave}>
    <ItemIcon item={item} lazy />
    {selected && <Check className="catalog-check" size={18} strokeWidth={3} aria-hidden />}
    <span className="catalog-item-title">
      <span className="catalog-item-name">{itemLabel(item)}</span>
    </span>
    <span className="gear-metrics">
      <ItemPrices views={views} compact />
      <EnhancementSlots view={midway} showMode={modes.includes('original')} compact />
    </span>
  </button>
})

export function CatalogEquipmentGrid({ items, modes, select, selection }: {
  selection?: ReadonlySet<string>
  items: Item[]
  modes: ItemMode[]
  select: (item: Item) => void
}) {
  const { preview, dismiss, openSoon, leave, card, tooltip } = useItemPreview(items, modes,
    item => <EquipmentPreviewContent item={item} modes={modes} />)
  return (
    <div className="catalog-grid">
      {items.map((item) => <CatalogCard key={item.id} item={item} modes={modes}
        selected={selection?.has(item.name)} previewed={preview?.item === item} select={select}
        dismiss={dismiss} enter={openSoon} leave={leave} card={card} />)}
      {tooltip}
    </div>
  )
}

export function useItemPreview<T>(items: T[], modes: ItemMode[], render: (item: T) => React.ReactNode, id = previewId) {
  const timers = useRef<Timers>({})
  const card = useRef<HTMLElement>(null)
  const [preview, setPreview] = useState<Target<T>>()
  const [position, setPosition] = useState<ReturnType<typeof previewPlacement>>()

  const dismiss = useCallback(() => {
    cancelTimer(timers.current, 'open')
    cancelTimer(timers.current, 'close')
    setPreview(undefined)
  }, [])

  const closeSoon = useCallback(() => {
    if (timers.current.close !== undefined) return
    card.current?.setAttribute('data-leaving', '')
    timers.current.close = window.setTimeout(() => {
      delete timers.current.close
      setPreview(undefined)
    }, closeDelay)
  }, [])

  const openSoon = useCallback((item: T, anchor: HTMLButtonElement, previewed: boolean) => {
    cancelTimer(timers.current, 'open')
    if (previewed) {
      card.current?.removeAttribute('data-leaving')
      cancelTimer(timers.current, 'close')
      return
    }
    timers.current.open = window.setTimeout(() => {
      delete timers.current.open
      if (!anchor.isConnected) return
      cancelTimer(timers.current, 'close')
      card.current?.removeAttribute('data-leaving')
      setPreview({ item, anchor })
    }, openDelay)
  }, [])

  const leave = useCallback(() => {
    cancelTimer(timers.current, 'open')
    closeSoon()
  }, [closeSoon])

  useEffect(() => () => {
    cancelTimer(timers.current, 'open')
    cancelTimer(timers.current, 'close')
  }, [])

  useLayoutEffect(() => {
    if (!preview) return
    function place() {
      if (!preview || !card.current) return
      const element = card.current
      const size = element.getBoundingClientRect()
      setPosition(previewPlacement(preview.anchor.getBoundingClientRect(), {
        width: size.width,
        height: element.scrollHeight + size.height - element.clientHeight,
      }, { width: document.documentElement.clientWidth, height: document.documentElement.clientHeight }))
    }
    place()
    window.addEventListener('resize', place)
    return () => window.removeEventListener('resize', place)
  }, [preview, modes])

  useEffect(() => {
    if (preview && !items.includes(preview.item)) dismiss()
  }, [items, preview, dismiss])

  useEffect(() => {
    if (!preview) return
    const { anchor } = preview
    function track(event: PointerEvent) {
      if (event.pointerType !== 'mouse') return
      const { clientX, clientY } = event
      const overPreview = containsPoint(card.current, clientX, clientY, previewGap)
      if (overPreview) cancelTimer(timers.current, 'open')
      if (overPreview || containsPoint(anchor, clientX, clientY)) {
        if (timers.current.close !== undefined) card.current?.removeAttribute('data-leaving')
        cancelTimer(timers.current, 'close')
      }
      else closeSoon()
    }
    function wheel(event: WheelEvent) {
      const element = card.current
      if (!element || event.ctrlKey || element.scrollHeight <= element.clientHeight
        || !containsPoint(element, event.clientX, event.clientY)) return
      // The overlay lets clicks through. Wheel input still reads long tooltips in place.
      event.preventDefault()
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? element.clientHeight : 1
      element.scrollTop += event.deltaY * unit
    }
    function scroll(event: Event) {
      if (event.target !== card.current) dismiss()
    }
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') dismiss()
    }
    window.addEventListener('pointermove', track)
    window.addEventListener('wheel', wheel, { passive: false, capture: true })
    window.addEventListener('scroll', scroll, true)
    window.addEventListener('blur', dismiss)
    window.addEventListener('keydown', escape)
    document.documentElement.addEventListener('pointerleave', closeSoon)
    return () => {
      window.removeEventListener('pointermove', track)
      window.removeEventListener('wheel', wheel, true)
      window.removeEventListener('scroll', scroll, true)
      window.removeEventListener('blur', dismiss)
      window.removeEventListener('keydown', escape)
      document.documentElement.removeEventListener('pointerleave', closeSoon)
    }
  }, [preview, closeSoon, dismiss])

  const tooltip = preview && createPortal(
    <aside ref={card} id={id} role="tooltip" className="equipment-preview"
      style={position ?? { visibility: 'hidden' }}>
      {render(preview.item)}
    </aside>,
    document.body,
  )
  return { preview, dismiss, openSoon, leave, card, tooltip }
}
