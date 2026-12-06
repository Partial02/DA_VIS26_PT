import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { WalkthroughLayers } from '../walkthrough/WalkthroughLayers'
import { useWalkthrough } from '../walkthrough/WalkthroughController'
import type { CameraBookmark } from '../scene/Scene'
import type { Position } from '../domain/catalog'
import { useExperience } from '../state/ExperienceContext'
import { useReducedMotion } from '../state/useReducedMotion'
import { journeyMotion } from '../state/motion'
import { AtlasDialog } from './AtlasDialog'
import { Icon } from './Icon'
import { LiquidGlass } from './LiquidGlass'
import { MiniMapDock } from './MiniMap'
import { RecommendationJar } from './RecommendationJar'
import { StageConsole } from './StageConsole'
import { TrackDock } from './TrackDock'
import { VisitPanel } from './VisitPanel'
import styles from './Interface.module.css'

const Scene = lazy(() => import('../scene/Scene'))
type MapZoom = import('../scene/Scene').MapZoom

function hasWebGL() {
  try {
    const context = document.createElement('canvas').getContext('webgl2')
    if (!context) return false
    context.getExtension('WEBGL_lose_context')?.loseContext()
    return true
  } catch { return false }
}

export interface ExploreSnapshot {
  panels?: { activePanel: 'genres' | 'visits' | null; dockOpen: boolean; mapOpen: boolean; picking: boolean; dockWidth: number }
  camera?: CameraBookmark
}

export function Explore({ snapshot }: { snapshot?: ExploreSnapshot }) {
  const root = useRef<HTMLElement>(null)
  const tour = useWalkthrough()
  const scene = tour?.scene
  const saved = useRef(snapshot?.panels).current
  const { catalog, state, dispatch } = useExperience()
  const reduced = useReducedMotion()
  const [webgl, setWebgl] = useState(hasWebGL)
  const [activePanel, setActivePanel] = useState<'genres' | 'visits' | null>(saved?.activePanel ?? null)
  // The recommendation dock sits on the right and starts open.
  const [dockOpen, setDockOpen] = useState(scene?.dock ?? saved?.dockOpen ?? true)
  const [mapOpen, setMapOpen] = useState(scene ? Boolean(scene.map) : saved?.mapOpen ?? true)
  // Inside a subgenre, the dock flips between the playlist and the genre × instrument picker.
  const [picking, setPicking] = useState(saved?.picking ?? false)
  const dockRef = useRef<HTMLElement>(null)
  const [dockWidth, setDockWidth] = useState(saved?.dockWidth ?? 360)
  const resizeStart = useRef<{ x: number; width: number } | null>(null)
  const [mapBounds, setMapBounds] = useState<Position[] | null>(null)
  const toolbar = useRef<HTMLElement>(null)
  const zoom = useRef<MapZoom | null>(null)
  const view = state.view
  const genre = view.level !== 'universe' ? catalog.genreById.get(view.genreId)! : null
  const subgenre = view.level === 'system' ? catalog.subgenreById.get(view.subgenreId)! : null
  const transitioning = state.transition !== state.arrivedTransition
  const recapPanel = scene?.cinematic === 'recap' && webgl
  const [headingView, setHeadingView] = useState(view)
  const headingGenre = headingView.level !== 'universe' ? catalog.genreById.get(headingView.genreId)! : null
  const headingSubgenre = headingView.level === 'system' ? catalog.subgenreById.get(headingView.subgenreId)! : null
  useEffect(() => { if (!transitioning) setHeadingView(view) }, [transitioning, view])
  // Entering a subgenre always shows its playlist.
  const lastLevel = useRef(view.level)
  useEffect(() => {
    if (lastLevel.current !== view.level && view.level === 'system') setDockOpen(true)
    lastLevel.current = view.level
  }, [view.level])
  // Arriving somewhere new always shows that place's own panel.
  const viewKey = JSON.stringify(view)
  const lastView = useRef(viewKey)
  useLayoutEffect(() => {
    if (lastView.current !== viewKey) setPicking(false)
    lastView.current = viewKey
  }, [viewKey])
  useLayoutEffect(() => {
    if (snapshot) snapshot.panels = { activePanel, dockOpen, mapOpen, picking, dockWidth }
  }, [snapshot, activePanel, dockOpen, mapOpen, picking, dockWidth])
  useLayoutEffect(() => {
    if (!scene) return
    setDockOpen(scene.dock)
    setMapOpen(scene.map ?? false)
    setActivePanel(scene.panel ?? null)
    setPicking(scene.picker ?? false)
  }, [scene])
  useLayoutEffect(() => {
    if (!scene || !dockOpen) return
    const frame = requestAnimationFrame(() => {
      const body = dockRef.current?.querySelector<HTMLElement>('[data-dock-body]')
      if (!body) return
      const target = scene.scrollTo && body.querySelector<HTMLElement>(`[data-tour-anchor="${scene.scrollTo.anchor}"]`)
      if (target) {
        const top = target.getBoundingClientRect().top - body.getBoundingClientRect().top
        const inset = 6
        if (scene.scrollTo?.align !== 'nearest' || top < inset || top + target.offsetHeight > body.clientHeight - inset) {
          body.scrollTop += top - inset
        }
      } else {
        body.scrollTop = 0
      }
    })
    return () => cancelAnimationFrame(frame)
  }, [scene, dockOpen, picking])
  useLayoutEffect(() => {
    const annotation = scene?.annotation?.target
    if (!activePanel || transitioning || !annotation || !('selector' in annotation)) return
    const body = root.current?.querySelector<HTMLElement>('[data-tour-panel-body]')
    const target = body?.querySelector<HTMLElement>(annotation.selector)
    if (!body || !target) return
    const top = target.getBoundingClientRect().top - body.getBoundingClientRect().top
    const bottom = top + target.offsetHeight
    if (top < 0 || bottom > body.clientHeight) body.scrollTop += top - 8
  }, [scene, activePanel, transitioning])
  function togglePicking(next: boolean) {
    setPicking(next)
    // Keep focus inside the dock: on the way in at the back button, on the way out at the filter button.
    requestAnimationFrame(() => dockRef.current?.querySelector<HTMLButtonElement>(next ? '[data-pick-exit]' : '[data-pick-entry]')?.focus())
  }
  const showPicker = !subgenre || picking
  function toggleMap(open: boolean) {
    setMapOpen(open)
    // Focus follows the swap: to the map's close button, or back to the folded map button.
    requestAnimationFrame(() => document.querySelector<HTMLButtonElement>(open ? '#miniMapDock button' : '[data-map-open]')?.focus())
  }
  useEffect(() => {
    if (webgl) return
    const timeout = setTimeout(() => dispatch({ type: 'arrive', transition: state.transition }), scene ? 0 : reduced ? 200 : (journeyMotion.duration + journeyMotion.reveal) * 1000)
    return () => clearTimeout(timeout)
  }, [dispatch, reduced, state.transition, webgl, scene])
  function closePanel() {
    toolbar.current?.querySelector<HTMLButtonElement>('[aria-expanded="true"]')?.focus()
    setActivePanel(null)
  }
  const tools = [
    { id: 'genres', icon: 'list', label: '장르' },
    { id: 'visits', icon: 'history', label: '방문 기록' },
  ] as const
  const activeTool = tools.find(tool => tool.id === activePanel)
  const clampWidth = (width: number, main: Element) => Math.max(320, Math.min(main.getBoundingClientRect().width * .6, width))
  return <main ref={root} tabIndex={tour ? -1 : undefined} className={styles.explorer} data-tour={tour ? true : undefined} data-tour-entry={tour?.entryFrom && transitioning || undefined} data-tour-subtitle={scene?.subtitle ? true : undefined} data-tour-cinematic={scene?.cinematic} data-panel={activePanel ?? undefined} data-traveling={transitioning} data-system={Boolean(subgenre)} data-dock={dockOpen} data-map={mapOpen}
    style={{ '--dock-width': `${dockWidth}px` } as CSSProperties}>
    {webgl ? <Suspense fallback={<div className={styles.sceneLoading}>GATHERING THE STARS<span /></div>}><Scene tourScene={scene} entryFrom={tour?.entryFrom} visitedRegions={tour?.visitedRegions} bookmark={snapshot} reduced={reduced} onUnavailable={() => setWebgl(false)} onBoundsChange={setMapBounds} zoomRef={zoom} /></Suspense>
      : <div className={styles.sceneFallback}><Icon name="star" size={32} /><h2>소리의 지도를 목록으로 만나보세요.</h2><p>이 브라우저에서 3D 지도를 표시할 수 없습니다.<br />장르 탐색과 추천은 계속 사용할 수 있어요.</p><button className="outlinedButton" onClick={() => setActivePanel('genres')}>장르 목록 열기 <Icon name="arrow" /></button></div>}
    <div className={styles.worldHeading}>
      {headingGenre && <div className={styles.worldTitleRow} data-tour-obstacle>
        <button className={styles.parentButton} aria-label={headingSubgenre ? `${headingGenre.name}로 돌아가기` : '전체 지도로 돌아가기'}
          onClick={() => dispatch({ type: 'navigate', destination: headingSubgenre ? { level: 'genre', genreId: headingGenre.id } : { level: 'universe' } })}><Icon name="chevron" size={24} /></button>
        <h1 id="worldTitle" key={headingSubgenre?.id ?? headingGenre.id} style={{ color: headingGenre.color }}>{headingSubgenre ? headingSubgenre.name : headingGenre.name}</h1>
      </div>}
    </div>
    {/* Left column, vertically centered: the zoom box sits just above the tool rail, each its own glass. */}
    <div className={styles.leftTools} data-tour-obstacle>
      {webgl && <LiquidGlass className={styles.zoomPill} role="group" aria-label="지도 배율 조절">
        <button aria-label="지도 확대" title="확대 (+)" disabled={transitioning} onClick={() => zoom.current?.zoomIn()}><Icon name="plus" size={16} /></button>
        <button aria-label="지도 축소" title="축소 (-)" disabled={transitioning} onClick={() => zoom.current?.zoomOut()}><Icon name="minus" size={16} /></button>
      </LiquidGlass>}
      <LiquidGlass as="nav" elementRef={toolbar} className={styles.toolRail} aria-label="탐색 도구">
      {tools.map(tool => <button key={tool.id} data-tour-control={tool.id} aria-label={tool.label} title={tool.label} aria-expanded={activePanel === tool.id} aria-controls="exploreTools"
        onClick={() => setActivePanel(activePanel === tool.id ? null : tool.id)}><Icon name={tool.icon} size={20} /></button>)}
      <button aria-label="추천 패널" title="추천 패널" aria-pressed={dockOpen} aria-controls="recommendationDock" onClick={() => setDockOpen(!dockOpen)}><Icon name="mix" size={20} /></button>
    </LiquidGlass>
    </div>
    {activeTool && <LiquidGlass as="section" id="exploreTools" className={styles.utilityPanel} aria-label={activeTool.label}
      inert={recapPanel} data-recap-exit={recapPanel && !transitioning || undefined}
      onKeyDown={event => { if (event.key === 'Escape' && !(event.target as Element).closest('dialog')) { event.stopPropagation(); closePanel() } }}>
      <div className={styles.utilityPanelHeader}>
        <h2 className={styles.panelTitle}><Icon name={activeTool.icon} size={14} />{activeTool.label}</h2>
        <button onClick={closePanel} aria-label="패널 닫기"><Icon name="close" size={18} /></button>
      </div>
      <div className={styles.utilityPanelBody} data-tour-panel-body>
        {activePanel === 'genres' && <AtlasDialog open onClose={closePanel} />}
        {activePanel === 'visits' && <VisitPanel />}
      </div>
    </LiquidGlass>}
    {dockOpen && <LiquidGlass as="aside" id="recommendationDock" elementRef={dockRef} className={styles.rightDock} strength={.4} data-tour-dock-entrance={scene?.dockEntrance || undefined}
      aria-label={subgenre ? '세부장르 재생목록과 추천' : '범주 선택과 세부장르 추천'} inert={Boolean(subgenre) && transitioning}
      onKeyDown={event => {
        if (event.key !== 'Escape' || (event.target as Element).closest('dialog')) return
        if (picking) { event.stopPropagation(); togglePicking(false) }
        else if (!subgenre) { event.stopPropagation(); setDockOpen(false) }
      }}>
      <div className={styles.recommendationResize} role="separator" aria-orientation="vertical" aria-label="추천 패널 너비 조절" tabIndex={0}
        onKeyDown={event => {
          if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
          event.preventDefault()
          const main = event.currentTarget.closest('main')!
          setDockWidth(width => clampWidth(width + (event.key === 'ArrowLeft' ? 24 : -24), main))
        }}
        onPointerDown={event => { resizeStart.current = { x: event.clientX, width: dockWidth }; event.currentTarget.setPointerCapture(event.pointerId) }}
        onPointerMove={event => {
          if (!resizeStart.current) return
          setDockWidth(clampWidth(resizeStart.current.width + resizeStart.current.x - event.clientX, event.currentTarget.closest('main')!))
        }}
        onPointerUp={() => { resizeStart.current = null }}
        onPointerCancel={() => { resizeStart.current = null }} />
      <div className={styles.rightDockHeader}>
        <h2 className={styles.panelTitle}>{subgenre && picking
          ? <button data-pick-exit className={styles.dockBack} onClick={() => togglePicking(false)} aria-label="재생목록으로 돌아가기"><Icon name="back" size={14} />재생목록</button>
          : <><Icon name={subgenre ? 'music' : 'mix'} size={14} />{subgenre ? '재생목록' : '추천'}</>}</h2>
        <button onClick={() => setDockOpen(false)} aria-label="추천 패널 접기"><Icon name="close" size={16} /></button></div>
      <div data-dock-body className={styles.rightDockBody} data-picking={showPicker}>
        {showPicker ? <StageConsole key={tour?.index} showTable={scene?.table} onChoose={() => setPicking(false)} /> : <><TrackDock key={tour?.index} /><RecommendationJar onPick={() => togglePicking(true)} /></>}
      </div>
    </LiquidGlass>}
    {/* The overview map folds into a single map button in its corner, and opens from it again. */}
    {mapOpen ? <MiniMapDock bounds={webgl ? mapBounds : null} onClose={() => toggleMap(false)} />
      : !scene?.cinematic && <LiquidGlass className={styles.mapButton}><button data-map-open aria-label="전체 지도 열기" title="전체 지도" aria-controls="miniMapDock" onClick={() => toggleMap(true)}><Icon name="map" size={20} /></button></LiquidGlass>}
    {tour && <WalkthroughLayers ready={!transitioning} hasMap={webgl} />}
    <div className="srOnly" role="status" aria-live="polite">{!transitioning && (subgenre ? `${genre!.name}, ${subgenre.name}. ${subgenre.trackIds.length}곡. 방문 ${state.visits[subgenre.id] ?? 0}회.` : genre ? `${genre.name}. 방문 ${state.genreVisits[genre.id] ?? 0}회. 세부장르 ${genre.subgenreIds.length}개.` : '전체 음악 지도. 15개 장르, 4961곡.')}</div>
  </main>
}
