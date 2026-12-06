import { useEffect, useRef } from 'react'
import { useExperience } from '../state/ExperienceContext'
import { Icon } from './Icon'
import { LiquidGlass } from './LiquidGlass'
import { SoundToggle } from './SoundToggle'
import { storyPages } from '../presentation/StoryPages'
import { methodSlides } from '../presentation/method/MethodSlides'
import { tourHref } from '../walkthrough/scenes'
import type { TourScene } from '../walkthrough/scenes'
import type { Part } from '../App'
import styles from './Interface.module.css'

export function Header({ part, chapter, tourScenes, tourPage, open, setOpen }: { part: Part; chapter: number; tourScenes: TourScene[]; tourPage: number; open: boolean; setOpen: (open: boolean) => void }) {
  const story = part === 'story'
  const { state, catalog, dispatch } = useExperience()
  const genre = state.view.level !== 'universe' ? catalog.genreById.get(state.view.genreId)! : null
  const subgenre = state.view.level === 'system' ? catalog.subgenreById.get(state.view.subgenreId)! : null
  const menu = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    const outside = (event: PointerEvent) => { if (!menu.current?.contains(event.target as Node)) setOpen(false) }
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { setOpen(false); trigger.current?.focus() } }
    // A click inside the Appendix slides (an iframe) never reaches this document; it only blurs the window.
    const blur = () => setOpen(false)
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    window.addEventListener('blur', blur)
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); window.removeEventListener('blur', blur) }
  }, [open, setOpen])
  return <header className={styles.header}>
    <div className={styles.headerIdentity}>
      <a className={styles.wordmark} href="#/explore" aria-label="INNER VERSE 시스템 홈으로" onClick={() => { setOpen(false); dispatch({ type: 'navigate', destination: { level: 'universe' } }) }}>INNER<span>//</span>VERSE</a>
      {part === 'explore' && genre && <nav className={styles.breadcrumbs} data-traveling={state.transition !== state.arrivedTransition} inert={state.transition !== state.arrivedTransition} aria-label="현재 탐색 경로">
        <button onClick={() => dispatch({ type: 'navigate', destination: { level: 'genre', genreId: genre.id } })} aria-current={!subgenre ? 'location' : undefined}>{genre.name}</button><span aria-hidden="true">/</span>
        {subgenre && <><span aria-current="location">{subgenre.name}</span><span aria-hidden="true">/</span></>}
      </nav>}
    </div>
    <div className={styles.headerActions}>
      <SoundToggle /><div ref={menu} className={styles.navigationMenu}>
      <LiquidGlass as="button" elementRef={trigger} strength={.35} className={styles.menuButton} aria-label="목차" aria-expanded={open} aria-controls="partNavigation" onClick={() => setOpen(!open)}><Icon name={open ? 'close' : 'menu'} /></LiquidGlass>
      <LiquidGlass as="nav" strength={.35} id="partNavigation" hidden={!open} className={styles.mainNav} aria-label="발표 목차 및 파트 이동">
        <div className={styles.mainNavBody}>
          <a href="#/story" onClick={() => { setOpen(false); trigger.current?.focus() }} aria-current={story && chapter === 0 ? 'page' : undefined}>Part 1 · 발표</a>
          <ol className={styles.chapterNav}>
            <li><a href="#/story" onClick={() => { setOpen(false); trigger.current?.focus() }} aria-current={story && chapter === 0 ? 'page' : undefined}><span>00</span>인트로</a></li>
            {storyPages.map((item, index) => <li key={item.anchor}><a href={`#/story/${index + 1}`} onClick={() => { setOpen(false); trigger.current?.focus() }} aria-current={story && chapter === index + 1 ? 'page' : undefined}><span>{String(index + 1).padStart(2, '0')}</span>{item.title}</a></li>)}
          </ol>
          <span id="exploreNavigationTitle" className={styles.partLabel}>Part 2 · 음악 탐색</span>
          <ol className={styles.chapterNav} aria-labelledby="exploreNavigationTitle">
            <li><details className={styles.tourChapters} open={tourPage > 0}>
              <summary lang="en">Walkthrough</summary>
              <ol className={styles.chapterNav} aria-label="워크스루 장면">
                {tourScenes.map((scene, index) => <li key={index}><a href={tourHref(index + 1)}
                  aria-current={tourPage === index + 1 ? 'page' : undefined}
                  onClick={() => { setOpen(false); trigger.current?.focus() }}>
                  <span>{String(index + 1).padStart(2, '0')}</span>{scene.title}
                </a></li>)}
              </ol>
            </details></li>
            <li><a href="#/explore" lang="en" onClick={() => { setOpen(false); trigger.current?.focus() }} aria-current={part === 'explore' && chapter === 0 ? 'page' : undefined}>System</a></li>
          </ol>
          <a href="#/method" onClick={() => { setOpen(false); trigger.current?.focus() }} aria-current={part === 'method' && chapter === 0 ? 'page' : undefined}>Part 3 · 데이터와 방법</a>
          <ol className={styles.chapterNav}>
            {methodSlides.slice(1).map((item, index) => <li key={item.title}><a href={`#/method/${index + 1}`} onClick={() => { setOpen(false); trigger.current?.focus() }} aria-current={part === 'method' && chapter === index + 1 ? 'page' : undefined}><span>{String(index + 1).padStart(2, '0')}</span>{item.title}</a></li>)}
          </ol>
          <a href="#/appendix" onClick={() => { setOpen(false); trigger.current?.focus() }} aria-current={part === 'appendix' ? 'page' : undefined}>Appendix</a>
        </div>
      </LiquidGlass>
    </div></div>
  </header>
}
