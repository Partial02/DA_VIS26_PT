import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { LiquidGlass } from '../components/LiquidGlass'
import { useReducedMotion } from '../state/useReducedMotion'
import type { TourScene } from './scenes'
import { NarrationText } from './NarrationText'
import styles from './Walkthrough.module.css'

const exitMs = 200

function overlaps(a: DOMRect, b: DOMRect) {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(value, max))
}

function positionOutline(outline: HTMLDivElement, bounds: DOMRect, area: DOMRect) {
  outline.style.transform = `translate3d(${bounds.left - area.left}px,${bounds.top - area.top}px,0)`
  outline.style.width = bounds.width + 'px'
  outline.style.height = bounds.height + 'px'
}

function placeCard(target: DOMRect, area: DOMRect, width: number, height: number, obstacles: DOMRect[]) {
  const gap = area.width <= 380 ? 7 : 20
  const cx = target.left + target.width / 2
  const cy = target.top + target.height / 2
  const minX = area.left + 12, maxX = area.right - width - 12
  const minY = area.top + 54, maxY = area.bottom - height - 12
  if (minX > maxX || minY > maxY) return
  // Include panel edges and the gaps between controls, so narrow screens can move
  // a card past an obstacle even when the target itself isn't inside that obstacle.
  const edges = [target, ...obstacles]
  const xs = new Set([cx - width / 2, ...edges.flatMap(box => [box.right + gap, box.left - gap - width, box.right - width])].map(x => clamp(x, minX, maxX)))
  const ys = new Set([cy - height / 2, ...edges.flatMap(box => [box.bottom + gap, box.top - gap - height])].map(y => clamp(y, minY, maxY)))
  const distance = (box: DOMRect) => Math.hypot(cx - clamp(cx, box.left, box.right), cy - clamp(cy, box.top, box.bottom))
  const candidates = [...xs].flatMap(x => [...ys].map(y => new DOMRect(x, y, width, height)))
    .filter(box => !overlaps(box, target))
    .filter(box => !obstacles.some(other => overlaps(box, other)))
    .sort((a, b) => distance(a) - distance(b))
  return candidates[0]
}

export function AttentionLayer({ scene, ready, hasMap }: { scene: TourScene; ready: boolean; hasMap: boolean }) {
  const group = useRef<HTMLDivElement>(null)
  const card = useRef<HTMLDivElement>(null)
  const outline = useRef<HTMLDivElement>(null)
  const controlOutline = useRef<HTMLDivElement>(null)
  const leader = useRef<HTMLDivElement>(null)
  const reflection = useRef<HTMLSpanElement>(null)
  const [shown, setShown] = useState<TourScene | null>(scene.annotation ? scene : null)
  const reduced = useReducedMotion()

  useEffect(() => {
    const next = scene.annotation ? scene : null
    if (next === shown) return
    if (!shown || reduced) { setShown(next); return }
    const timer = window.setTimeout(() => setShown(next), exitMs)
    return () => clearTimeout(timer)
  }, [scene, shown, reduced])

  useEffect(() => {
    const surface = reflection.current
    const layer = group.current
    if (!surface || !layer || shown !== scene || reduced) return
    let timer: number
    let pulse: Animation | undefined
    let visible = false
    const reflect = () => {
      if (!document.hidden) {
        pulse = surface.animate(
          [{ opacity: .18 }, { opacity: .78, offset: .4 }, { opacity: .18 }],
          {
            duration: 3600 + Math.random() * 1000,
            easing: 'ease-in-out',
          },
        )
      }
      timer = window.setTimeout(reflect, 6000 + Math.random() * 6000)
    }
    const sync = () => {
      const next = layer.dataset.visible === 'true'
      if (next === visible) return
      visible = next
      if (visible) reflect()
      else { clearTimeout(timer); pulse?.cancel() }
    }
    const observer = new MutationObserver(sync)
    observer.observe(layer, { attributes: true, attributeFilter: ['data-visible'] })
    sync()
    return () => { observer.disconnect(); clearTimeout(timer); pulse?.cancel() }
  }, [scene, shown, reduced])

  useLayoutEffect(() => {
    const layer = group.current
    const stage = layer?.closest('main')
    const figure = scene.figure && stage?.querySelector<HTMLElement>('[data-tour-figure]')
    const note = figure || card.current
    const ring = outline.current
    const controlRing = controlOutline.current
    const line = leader.current
    const annotation = scene.annotation
    if (!layer || !stage || !note || !ring || !line || !annotation || shown !== scene || !ready) return

    const target = annotation.target
    const spaceId = 'spaceId' in target ? target.spaceId : undefined
    const selector = 'selector' in target ? target.selector : hasMap ? '[data-tour-space="' + CSS.escape(target.spaceId) + '"]' : target.fallback
    if (!selector) return
    const position = () => {
      const anchor = stage.querySelector(selector)
      if (!anchor || getComputedStyle(anchor).visibility !== 'visible' ||
        stage.querySelector('[data-tour-camera][aria-busy="true"]')) {
        delete layer.dataset.visible
        return
      }

      const area = stage.getBoundingClientRect()
      let bounds = anchor.getBoundingClientRect()
      const clip = anchor.closest('[data-dock-body], [data-tour-panel-body]')?.getBoundingClientRect()
      if (clip) {
        const top = Math.max(bounds.top, clip.top + 2)
        const bottom = Math.min(bounds.bottom, clip.bottom - 2)
        if (bottom - top < Math.min(bounds.height * .6, 20)) {
          delete layer.dataset.visible
          return
        }
        bounds = new DOMRect(bounds.x, top, bounds.width, bottom - top)
      }
      const x = bounds.left + bounds.width / 2
      const y = bounds.top + bounds.height / 2
      const hit = document.elementFromPoint(x, y)
      const map = anchor instanceof SVGElement ? anchor.ownerSVGElement : null
      const viewport = spaceId && hasMap ? anchor.closest('[data-tour-camera]') : null
      const hitRegion = viewport ?? map ?? anchor
      if (!hitRegion.contains(hit) && (hitRegion !== anchor || getComputedStyle(anchor).pointerEvents !== 'none')) {
        delete layer.dataset.visible
        return
      }

      const point = Boolean(viewport || map)
      const width = Math.max(18, bounds.width + (point ? 0 : 16))
      const height = Math.max(18, bounds.height + (point ? 0 : 10))
      const left = x - width / 2, top = y - height / 2
      const focus = new DOMRect(left, top, width, height)
      if (clip && !point) {
        focus.x = Math.max(left, clip.left)
        focus.y = Math.max(top, clip.top)
        focus.width = Math.min(left + width, clip.right) - focus.x
        focus.height = Math.min(top + height, clip.bottom) - focus.y
      }
      const obstacles = Array.from(stage.querySelectorAll('[data-tour-caption], .slideProgress, #recommendationDock, #exploreTools, #miniMapDock, [data-map-open], [data-tour-obstacle]'))
      if (spaceId && viewport) {
        const label = stage.querySelector('[data-scene-label="' + CSS.escape(spaceId) + '"]')
        if (label && getComputedStyle(label).visibility === 'visible') obstacles.push(label)
      }
      const boxes = obstacles.map(element => element.getBoundingClientRect())
      const box = figure ? figure.getBoundingClientRect() : placeCard(focus, area, note.offsetWidth, note.offsetHeight, boxes)
      if (!box) {
        delete layer.dataset.visible
        return
      }

      const endX = clamp(x, box.left + 3, box.right - 3)
      const endY = clamp(y, box.top + 3, box.bottom - 3)
      const startX = clamp(endX, focus.left + 2, focus.right - 2)
      const startY = clamp(endY, focus.top + 2, focus.bottom - 2)
      const dx = endX - startX, dy = endY - startY
      if (!figure) {
        note.style.left = box.left - area.left + 'px'
        note.style.top = box.top - area.top + 'px'
      }
      positionOutline(ring, focus, area)
      ring.dataset.point = String(point)
      if (controlRing && annotation.controlSelector) {
        const control = stage.querySelector(annotation.controlSelector)
        const bounds = control?.getBoundingClientRect()
        const hit = bounds && document.elementFromPoint(bounds.left + bounds.width / 2, bounds.top + bounds.height / 2)
        controlRing.hidden = !hit || !control?.contains(hit)
        if (bounds && !controlRing.hidden) {
          const diameter = Math.max(bounds.width, bounds.height) + 4
          const left = bounds.left + (bounds.width - diameter) / 2
          const top = bounds.top + (bounds.height - diameter) / 2
          positionOutline(controlRing, new DOMRect(left, top, diameter, diameter), area)
        }
      }
      line.style.width = Math.hypot(dx, dy) + 'px'
      line.style.transform = `translate3d(${startX - area.left}px,${startY - area.top}px,0) rotate(${Math.atan2(dy, dx)}rad)`
      if (!layer.dataset.visible) layer.dataset.visible = 'true'
    }
    position()
    const timer = window.setInterval(position, 50)
    return () => { clearInterval(timer); delete layer.dataset.visible }
  }, [scene, shown, ready, hasMap])

  if (!shown?.annotation) return null
  return <div ref={group} className={styles.attention} data-tour-attention aria-hidden="true">
    <div ref={leader} className={styles.annotationLine} />
    <div ref={outline} className={styles.annotationOutline} />
    {shown.annotation.controlSelector && <div ref={controlOutline} className={styles.annotationOutline} data-control-outline hidden />}
    {!shown.figure && <div ref={card} className={styles.annotationPosition}>
      <LiquidGlass className={styles.annotationGlass} strength={.25}>
        <span className={styles.annotationGlow} />
        <span ref={reflection} className={styles.annotationReflection} />
        <p className={styles.annotationLabel}>{shown.annotation.label}</p>
        {!shown.subtitle && <p className={styles.annotationText}><NarrationText text={shown.text} /></p>}
      </LiquidGlass>
    </div>}
  </div>
}
