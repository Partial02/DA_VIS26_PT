import { useEffect, useRef, useState } from 'react'
import type { ComponentType } from 'react'
import { AlgorithmFormula, AlgorithmPlaylist, AlgorithmTable, DatasetOverview, DatasetSessions, MethodCover, SlideMeta } from './slides'
import { SystemAudio, SystemColors, SystemLimits } from './systemSlides'
import { Icon } from '../../components/Icon'
import { SlideProgress } from '../SlideProgress'
import { tourHref } from '../../walkthrough/scenes'
import tourScript from '../../walkthrough/script.md?raw'
import endingCoverUrl from './EndingCover.html?url'
import styles from './Method.module.css'

/**
 * Part 3 발표: 추천 알고리즘·데이터셋·시스템 방법.
 * 각 슬라이드는 `#/method/<번호>`로 접근하며, 내용은 docs/logic.md와 실제 카탈로그·범주 모델을 그대로 읽습니다.
 */
export const methodSections = [
  { key: 'dataset', title: '사용한 데이터셋' },
  { key: 'algorithm', title: '추천 알고리즘' },
  { key: 'system', title: '시스템 방법' },
] as const

function EndingCredits() {
  const [loaded, setLoaded] = useState(false)
  return <section className={styles.credits}>
    <iframe src={endingCoverUrl + '#ending'} title="INNER//VERSE 표지" aria-hidden="true" tabIndex={-1} inert onLoad={() => setLoaded(true)} />
    <h1 className="srOnly">INNER//VERSE</h1>
    {loaded && <div className={styles.creditNames}>
      <p>4조</p>
      <ul><li>박서현</li><li>오예준</li><li>이정</li></ul>
    </div>}
  </section>
}

export const methodSlides: { title: string; section?: (typeof methodSections)[number]['key']; component: ComponentType }[] = [
  { title: 'Part 3 표지', component: MethodCover },
  { title: 'MTG-Jamendo 4,961곡', section: 'dataset', component: DatasetOverview },
  { title: '악기 125개 → 세션 16개', section: 'dataset', component: DatasetSessions },
  { title: '장르 × 세션 선택표', section: 'algorithm', component: AlgorithmTable },
  { title: '세부장르 점수 식', section: 'algorithm', component: AlgorithmFormula },
  { title: '세부장르 안의 곡 순서', section: 'algorithm', component: AlgorithmPlaylist },
  { title: '장르색: I want hue', section: 'system', component: SystemColors },
  { title: 'Jamendo 음원 불러오기', section: 'system', component: SystemAudio },
  { title: '음악 추천의 한계', section: 'system', component: SystemLimits },
  { title: '엔딩 크레딧', component: EndingCredits },
]

/** Part 2 워크스루의 마지막 페이지(#16). Part 2의 자유 탐색(System)은 오른쪽 메뉴에서만 엽니다. */
const lastTourHref = tourHref(tourScript.match(/^## /gm)?.length ?? 1)

const interactive = 'button, a, input, select, textarea, summary, dialog, [role="button"], [role="slider"], [contenteditable="true"], [data-no-advance]'

/** 클릭·아래 스크롤·방향키로 넘기는 Part 3 슬라이드. 첫 슬라이드에서 뒤로 가면 Part 2 워크스루 마지막 페이지로 돌아갑니다. */
export function MethodSlides({ slide }: { slide: number }) {
  const stage = useRef<HTMLElement>(null)
  const lastNavigation = useRef(-Infinity)
  const touch = useRef<[number, number] | null>(null)
  const current = Math.min(Math.max(0, slide), methodSlides.length - 1)
  function move(direction: number) {
    if (stage.current?.closest('[inert]')) return
    if (performance.now() - lastNavigation.current < 650) return
    const next = current + direction
    lastNavigation.current = performance.now()
    if (next >= methodSlides.length) { location.hash = '#/appendix'; return }
    location.hash = next < 0 ? lastTourHref : next === 0 ? '#/method' : `#/method/${next}`
  }
  useEffect(() => {
    stage.current?.focus({ preventScroll: true })
    const keydown = (event: KeyboardEvent) => {
      const target = event.target as Element
      if (target.closest(interactive) || target.closest('header')) return
      if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'].includes(event.key)) { event.preventDefault(); move(1) }
      if (['ArrowLeft', 'ArrowUp', 'PageUp'].includes(event.key)) { event.preventDefault(); move(-1) }
    }
    let previousWheel = 0, wheelAmount = 0, usedWheel = false
    const wheel = (event: WheelEvent) => {
      if ((event.target as Element).closest(interactive)) return
      event.preventDefault()
      const now = performance.now()
      if (now - previousWheel > 180) { wheelAmount = 0; usedWheel = false }
      previousWheel = now
      if (usedWheel) return
      wheelAmount += event.deltaY * (event.deltaMode === 1 ? 16 : 1)
      if (Math.abs(wheelAmount) > 45) { usedWheel = true; move(wheelAmount > 0 ? 1 : -1) }
    }
    const element = stage.current!
    window.addEventListener('keydown', keydown)
    element.addEventListener('wheel', wheel, { passive: false })
    return () => { window.removeEventListener('keydown', keydown); element.removeEventListener('wheel', wheel) }
  }, [current])
  const Slide = methodSlides[current].component
  const section = methodSections.findIndex(item => item.key === methodSlides[current].section)
  return <main ref={stage} tabIndex={0} className={styles.stage} aria-label="Part 3 발표. 클릭 또는 방향키로 이동합니다."
    onClick={event => { if (!(event.target as Element).closest(interactive) && !window.getSelection()?.toString()) move(1) }}
    onPointerDown={event => { if (event.pointerType === 'touch' && !(event.target as Element).closest(interactive)) touch.current = [event.clientX, event.clientY] }}
    onPointerCancel={() => { touch.current = null }}
    onPointerUp={event => {
      if (!touch.current) return
      const dx = event.clientX - touch.current[0], dy = event.clientY - touch.current[1]
      touch.current = null
      const distance = Math.abs(dy) > Math.abs(dx) ? dy : dx
      if (Math.abs(distance) > 45) move(distance < 0 ? 1 : -1)
    }}>
    {section >= 0 && <p className={styles.sectionMark}><span>{String(section + 1).padStart(2, '0')}</span>{methodSections[section].title}</p>}
    <div key={current} className={styles.slide}><SlideMeta.Provider value={{ page: current + 1, name: methodSlides[current].title }}><Slide /></SlideMeta.Provider></div>
    <SlideProgress part={3} page={current + 1} total={methodSlides.length} />
    {current === methodSlides.length - 1 && <a href="#/appendix" className={styles.appendixLink}>Appendix <Icon name="arrow" /></a>}
    <span className="srOnly" role="status" aria-live="polite">{methodSlides[current].title}</span>
  </main>
}
