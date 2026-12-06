import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useReducedMotion } from '../state/useReducedMotion'
import { LiquidGlass } from '../components/LiquidGlass'
import { SlideProgress } from '../presentation/SlideProgress'
import { DatasetFigures } from '../presentation/method/slides'
import { GenreColorFigures } from '../presentation/method/systemSlides'
import { RecommendationFigure } from './RecommendationFigure'
import { AttentionLayer } from './AttentionLayer'
import { NarrationText } from './NarrationText'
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
    const easing = scene.cinematic === 'overview' && !incoming ? 'ease-in' : 'ease-out'
    const animation = el.animate(incoming ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 1 }, { opacity: 0 }],
      { duration: ms * (incoming ? .6 : .4), easing, fill: 'both' })
    if (!incoming) animation.onfinish = () => setShown(scene)
    return () => animation.cancel()
  }, [scene, shown, reduced])
  return <div ref={ref} className={styles.copy} aria-live="polite" aria-atomic="true">
    <h2>{shown.title}</h2><p><NarrationText text={shown.text} /></p>
  </div>
}

function WalkthroughFooter({ children }: { children: React.ReactNode }) {
  const { index, count, go } = useWalkthrough()!
  const last = index === count - 1
  const next = () => { if (last) location.hash = '#/method'; else go(index + 1) }
  useEffect(() => {
    function key(event: KeyboardEvent) {
      if (!/^#\/explore\/tour(?:\/\d+)?$/.test(location.hash) || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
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
  return <div className={styles.stage} onClick={event => {
    const bounds = event.currentTarget.getBoundingClientRect()
    if (event.clientX >= bounds.left + bounds.width / 2) next()
    else if (index > 0) go(index - 1)
  }}>
    {children}
    <SlideProgress part={2} page={index + 1} total={count} />
  </div>
}

export function WalkthroughLayers({ ready, hasMap }: { ready: boolean; hasMap: boolean }) {
  const { scene, index, entryFrom } = useWalkthrough()!
  const inFlight = entryFrom && !ready
  const subtitle = tourLayers.narration && scene.subtitle && (!scene.cinematic || ready) && !inFlight
  return <div className={styles.overlay} data-tour-step={index + 1} data-has-figure={scene.figure} data-panel-figure={scene.dock ? scene.figure : undefined}>
    {scene.figure && !inFlight && <LiquidGlass as="section" key={scene.figure} strength={.25} className={styles.mapFigure} data-tour-figure={scene.figure}>
      <div className={styles.figureBody} role="region" aria-label={scene.title} tabIndex={0}>
        {scene.figure === 'dataset' ? <DatasetFigures /> : scene.figure === 'colors' ? <GenreColorFigures interactive /> :
          <RecommendationFigure topic={scene.figure} />}
      </div>
    </LiquidGlass>}
    {tourLayers.attention && <AttentionLayer scene={scene} ready={ready} hasMap={hasMap} />}
    <WalkthroughFooter>
      {subtitle && <div className={styles.caption} data-tour-caption><NarrationLayer scene={scene} /></div>}
    </WalkthroughFooter>
    <div className="srOnly" aria-live="polite" aria-atomic="true">
      {!subtitle && !scene.figure && tourLayers.attention && scene.annotation && <>{scene.title}. {scene.annotation.label !== scene.title && `${scene.annotation.label}. `}<NarrationText text={scene.text} /></>}
    </div>
  </div>
}
