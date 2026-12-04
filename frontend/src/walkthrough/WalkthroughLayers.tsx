import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { useReducedMotion } from '../state/useReducedMotion'
import { AttentionLayer } from './AttentionLayer'
import { useWalkthrough } from './WalkthroughController'
import { tourLayers } from './scenes'
import type { TourScene } from './scenes'
import styles from './Walkthrough.module.css'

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
  return <nav data-tour-controls className={styles.navigation} aria-label="워크스루 진행">
    <button title="이전 장면 (←)" aria-keyshortcuts="ArrowLeft" aria-label="이전 장면" disabled={!index} onClick={() => go(index - 1)}>←</button>
    <span className={styles.count}>{String(index + 1).padStart(2, '0')} <i>/</i> {String(count).padStart(2, '0')}</span>
    <button title={last ? 'Part 3로 (→)' : '다음 장면 (→)'} aria-keyshortcuts="ArrowRight" aria-label={last ? 'Part 3로' : '다음 장면'} onClick={next}>{last ? 'Part 3로 →' : '→'}</button>
    <span className={styles.divider} />
    {last && <button className={styles.action} onClick={() => go(0, true)}>다시 시작</button>}
    <button className={styles.action} onClick={() => { location.hash = '#/explore' }}>종료</button>
  </nav>
}

export function WalkthroughLayers({ ready, hasMap, color }: { ready: boolean; hasMap: boolean; color: string }) {
  const { scene, index } = useWalkthrough()!
  const subtitle = tourLayers.narration && scene.subtitle && (!scene.cinematic || ready)
  return <div className={styles.overlay} data-tour-step={index + 1} style={{ '--tour-accent': color } as CSSProperties}>
    {tourLayers.attention && <AttentionLayer scene={scene} ready={ready} hasMap={hasMap} />}
    <div className={styles.stage}><div className={styles.caption} data-tour-caption={subtitle ? true : undefined}>
      {subtitle && <>
        <div className={styles.chapter}>PART 2 <i /> 음악 탐색</div>
        <NarrationLayer scene={scene} />
      </>}
      {tourLayers.navigation && <NavigationLayer />}
    </div></div>
    <div className="srOnly" aria-live="polite" aria-atomic="true">
      {!subtitle && tourLayers.attention && scene.annotation && <>{scene.title}. {scene.annotation.label}. {scene.text}</>}
    </div>
  </div>
}
