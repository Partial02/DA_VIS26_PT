import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import gsap from 'gsap'
import type { Catalog, MusicData } from './domain/catalog'
import { indexCatalog } from './domain/catalog'
import type { CategoryModel } from './domain/category'
import { makeScenes } from './walkthrough/scenes'
import tourScript from './walkthrough/script.md?raw'
import { ExperienceProvider, useExperience } from './state/ExperienceContext'
import { AmbientBackground } from './components/AmbientBackground'
import { Header } from './components/Header'
import { WalkthroughController } from './walkthrough/WalkthroughController'
import type { ExploreSnapshot } from './components/Explore'
import { Explore } from './components/Explore'
import { IntroPage, StoryPages } from './presentation/StoryPages'
import { MethodSlides, methodSlides } from './presentation/method/MethodSlides'
import { AppendixSlides, appendixSlides } from './presentation/appendix/AppendixSlides'
import { useReducedMotion } from './state/useReducedMotion'
import { journeyMotion } from './state/motion'

export type Part = 'story' | 'explore' | 'method' | 'appendix'

/** Part 1 발표 `#/story[/n]`, Part 2 탐색 `#/explore`, Part 3 방법 `#/method[/n]`. */
function parseHash(): { part: Part; chapter: number } {
  const tour = location.hash.match(/^#\/explore\/tour(?:\/(\d+))?$/)
  if (tour) return { part: 'explore', chapter: Math.max(1, Number(tour[1] ?? 1)) }
  if (location.hash === '#/explore') return { part: 'explore', chapter: 0 }
  const appendix = location.hash.match(/^#\/appendix(?:\/(\d+))?$/)
  if (appendix) return { part: 'appendix', chapter: Math.min(Number(appendix[1] ?? 0), appendixSlides.length - 1) }
  const method = location.hash.match(/^#\/method(?:\/(\d+))?$/)
  if (method) return { part: 'method', chapter: Math.min(Number(method[1] ?? 0), methodSlides.length - 1) }
  const match = location.hash.match(/^#\/story\/([1-6])$/)
  return { part: 'story', chapter: match ? Number(match[1]) : 0 }
}

const partOrder: Record<Part, number> = { story: 0, explore: 1, method: 2, appendix: 3 }

function Experience({ route }: { route: ReturnType<typeof parseHash> }) {
  const reduced = useReducedMotion()
  const [displayed, setDisplayed] = useState(route)
  const [changing, setChanging] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const current = useRef(route)
  const freeExplore = useRef<ExploreSnapshot>({})
  const { catalog } = useExperience()
  const scenes = useMemo(() => makeScenes(catalog, tourScript), [catalog])
  const touring = displayed.part === 'explore' && displayed.chapter > 0
  const tourPage = touring ? Math.min(displayed.chapter, scenes.length) : 0
  const stage = useRef<HTMLDivElement>(null)
  const drift = useRef({ depth: 0 })
  useLayoutEffect(() => {
    const previous = current.current
    if (previous.part === 'explore' && previous.chapter === 0 && route.part !== 'explore') freeExplore.current = {}
    // Appendix slides change inside their own page, so moving between them needs no fade.
    if (previous.part === route.part && (previous.chapter === route.chapter || route.part === 'appendix' || route.part === 'explore')) {
      current.current = route
      setDisplayed(route)
      gsap.set(stage.current, { opacity: 1 })
      setChanging(false)
      return
    }
    setChanging(true)
    const direction = partOrder[route.part] * 100 + route.chapter < partOrder[previous.part] * 100 + previous.chapter ? -1 : 1
    const enteringTour = route.part === 'explore' && route.chapter > 0
    const duration = reduced ? .2 : enteringTour ? .8 : journeyMotion.duration
    const fade = reduced ? .1 : journeyMotion.fade
    const timeline = gsap.timeline({ onComplete: () => setChanging(false) })
    timeline.to(stage.current, { opacity: 0, duration: fade, ease: 'power2.in' }, 0)
    timeline.call(() => { current.current = route; setDisplayed(route) }, [], fade)
    if (!reduced) timeline.to(drift.current, { depth: drift.current.depth + direction * .45, duration, ease: journeyMotion.ease }, 0)
    timeline.to(stage.current, { opacity: 1, duration: reduced ? .1 : journeyMotion.reveal, ease: 'power2.out' }, duration - (reduced ? .1 : journeyMotion.reveal))
    return () => { timeline.kill() }
  }, [route, reduced])
  useEffect(() => {
    const content = stage.current
    if (!content || changing || document.querySelector('#partNavigation:not([hidden])')) return
    if (tourPage && content.contains(document.activeElement)) return
    content.querySelector<HTMLElement>('main[tabindex]')?.focus({ preventScroll: true })
  }, [changing, tourPage])
  return <div className="app">
    <AmbientBackground cover={false} exploring={displayed.part === 'explore'} drift={drift} />
    <WalkthroughController scenes={scenes} page={tourPage}>
      <Header part={displayed.part} chapter={displayed.chapter} tourScenes={scenes} tourPage={tourPage} open={menuOpen} setOpen={setMenuOpen} />
      <div ref={stage} className="routeStage" inert={changing || (menuOpen && displayed.part === 'story')} aria-busy={changing}>
        {displayed.part === 'story' ? displayed.chapter === 0 ? <IntroPage /> : <StoryPages page={displayed.chapter} />
          : displayed.part === 'method' ? <MethodSlides slide={displayed.chapter} />
          : displayed.part === 'appendix' ? <AppendixSlides slide={displayed.chapter} /> : <Explore key={touring ? 'tour' : 'free'} snapshot={touring ? undefined : freeExplore.current} />}
      </div>
    </WalkthroughController>
  </div>
}

export default function App() {
  const [route, setRoute] = useState(parseHash)
  const [catalog, setCatalog] = useState<Catalog | null>(null)
  const [error, setError] = useState(false)
  useEffect(() => {
    const change = () => setRoute(parseHash())
    window.addEventListener('hashchange', change)
    return () => window.removeEventListener('hashchange', change)
  }, [])
  useEffect(() => {
    const controller = new AbortController()
    const load = <T,>(file: string) => fetch(`${import.meta.env.BASE_URL}data/${file}`, { signal: controller.signal })
      .then(response => { if (!response.ok) throw new Error(`${file} unavailable`); return response.json() as Promise<T> })
    Promise.all([load<MusicData>('music-catalog.json'), load<CategoryModel>('category-model.json')])
      .then(([data, model]) => setCatalog(indexCatalog(data, model)))
      .catch(reason => { if (reason.name !== 'AbortError') setError(true) })
    return () => controller.abort()
  }, [])
  if (error) return <main className="loadScreen"><h1>별의 지도를 불러오지 못했어요.</h1><p>데이터 파일과 개발 서버 연결을 확인한 뒤 다시 시도해 주세요.</p><button className="outlinedButton" onClick={() => location.reload()}>다시 불러오기 ↗</button></main>
  if (!catalog) return <main className="loadScreen"><i /><span>GATHERING THE STARS</span></main>
  return <ExperienceProvider catalog={catalog}>
    <Experience route={route} />
  </ExperienceProvider>
}
