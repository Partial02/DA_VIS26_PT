import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { useReducedMotion } from '../state/useReducedMotion'
import { useWalkthrough } from './WalkthroughController'
import { tourLayers } from './scenes'
import type { TourScene } from './scenes'
import styles from './Walkthrough.module.css'

function AttentionLayer({ annotation, ready }: { annotation: TourScene['annotation']; ready: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const [shown, setShown] = useState(annotation)
  const reduced = useReducedMotion()
  useEffect(() => {
    if (annotation === shown) return
    if (reduced) { setShown(annotation); return }
    const fade = window.setTimeout(() => setShown(annotation), 180)
    return () => clearTimeout(fade)
  }, [annotation, shown, reduced])
  useEffect(() => {
    const note = ref.current
    const stage = note?.closest('main')
    if (!note || !stage || !annotation || shown !== annotation || !ready) return
    const position = () => {
      const target = stage.querySelector<HTMLElement>(annotation.target)
      const bounds = target?.getBoundingClientRect()
      const visible = !stage.querySelector('[data-tour-camera][aria-busy="true"]') && target && bounds && bounds.width && getComputedStyle(target).visibility === 'visible'
      if (!visible) { note.style.opacity = '0'; return }
      const x = bounds.left + bounds.width / 2, y = bounds.top + bounds.height / 2
      if (!target.contains(document.elementFromPoint(x, y))) { note.style.opacity = '0'; return }
      const area = stage.getBoundingClientRect()
      const dock = target.closest('#recommendationDock')
      const panel = target.closest('#exploreTools, #miniMapDock')
      const panelBox = (dock || panel)?.getBoundingClientRect()
      const side = panelBox && area.width > 900 ? (dock ? 'left' : 'right') : 'above'
      const left = side === 'left' ? panelBox!.left - note.offsetWidth - 18 :
        side === 'right' ? panelBox!.right + 18 : x - note.offsetWidth / 2
      const top = side === 'above' ? bounds.top - note.offsetHeight - 13 : y - note.offsetHeight / 2
      note.dataset.side = side
      note.style.left = Math.max(8, Math.min(left - area.left, area.width - note.offsetWidth - 8)) + 'px'
      note.style.top = Math.max(50, top - area.top) + 'px'
      const hud = stage.querySelector('[data-tour-caption]')?.getBoundingClientRect()
      const box = note.getBoundingClientRect()
      note.style.opacity = hud && box.bottom > hud.top && box.top < hud.bottom && box.left < hud.right && box.right > hud.left ? '0' : '1'
    }
    position()
    const timer = window.setInterval(position, 100)
    return () => { clearInterval(timer); note.style.opacity = '0' }
  }, [annotation, shown, ready])
  return <div ref={ref} className={styles.annotation} aria-hidden="true">{shown?.label}</div>
}

function NarrationLayer({ scene }: { scene: TourScene }) {
  const ref = useRef<HTMLDivElement>(null)
  const [shown, setShown] = useState(scene)
  const reduced = useReducedMotion()
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    if (reduced) { setShown(scene); return }
    const ms = scene.subtitleMs ?? 350
    const incoming = scene === shown
    const animation = el.animate(incoming ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 1 }, { opacity: 0 }],
      { duration: ms * (incoming ? .6 : .4), easing: 'ease-out', fill: 'both' })
    if (!incoming) animation.onfinish = () => setShown(scene)
    return () => animation.cancel()
  }, [scene, shown, reduced])
  return <div ref={ref} className={styles.copy} aria-live="polite" aria-atomic="true">
    <h2>{shown.title}</h2><p>{shown.text}</p>
  </div>
}

function NavigationLayer() {
  const { index, count, go } = useWalkthrough()!
  const last = index === count - 1
  const next = () => { if (last) location.hash = '#/method'; else go(index + 1) }
  useEffect(() => {
    function key(event: KeyboardEvent) {
      if (location.hash !== '#/explore/tour' || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        document.querySelector('.routeStage[inert], #partNavigation:not([hidden]), dialog[open]') ||
        (event.target as Element)?.closest?.('input, textarea, select, [contenteditable="true"], [role="slider"], [role="separator"]')) return
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
      event.preventDefault()
      event.stopPropagation()
      if (event.repeat) return
      if (event.key === 'ArrowRight') next()
      else if (index > 0) go(index - 1)
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [index, count, go])
  return <nav className={styles.navigation} aria-label="워크스루 진행">
    <button title="이전 장면 (←)" aria-keyshortcuts="ArrowLeft" aria-label="이전 장면" disabled={!index} onClick={() => go(index - 1)}>←</button>
    <span className={styles.count}>{String(index + 1).padStart(2, '0')} <i>/</i> {String(count).padStart(2, '0')}</span>
    <button title={last ? 'Part 3로 (→)' : '다음 장면 (→)'} aria-keyshortcuts="ArrowRight" aria-label={last ? 'Part 3로' : '다음 장면'} onClick={next}>{last ? 'Part 3로 →' : '→'}</button>
    <span className={styles.divider} />
    {last && <button className={styles.action} onClick={() => go(0)}>다시 시작</button>}
    <button className={styles.action} onClick={() => { location.hash = '#/explore' }}>종료</button>
  </nav>
}

export function WalkthroughLayers({ ready, color }: { ready: boolean; color: string }) {
  const { scene, index } = useWalkthrough()!
  return <div className={styles.overlay} data-tour-step={index + 1} style={{ '--tour-accent': color } as CSSProperties}>
    {tourLayers.attention && <AttentionLayer annotation={scene.annotation} ready={ready} />}
    <div className={styles.stage}><div className={styles.caption} data-tour-caption>
      {tourLayers.narration && <>
        <div className={styles.chapter}>PART 2 <i /> 음악 탐색</div>
        <NarrationLayer scene={scene} />
      </>}
      {tourLayers.navigation && <NavigationLayer />}
    </div></div>
  </div>
}
