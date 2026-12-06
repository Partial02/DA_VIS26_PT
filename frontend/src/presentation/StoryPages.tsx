import { useEffect, useRef } from 'react'
import storyUrl from './chapters/Pages_1-6.html?url'
import introUrl from './Intro.html?url'
import styles from './Presentation.module.css'

/** Part 1 발표. `chapters/Pages_1-6.html` 한 파일에 여섯 페이지가 하나의 스크롤로 이어져 있습니다. 5페이지 터널이 끝나면 6페이지로 자동으로 넘어갑니다. */
export const storyPages = [
  { title: '음반 산업 매출', anchor: '#overview' },
  { title: '국가별 음반 시장 성장률', anchor: '#market-position' },
  { title: '스트리밍 곡 수와 장르 수 증가', anchor: '#catalog-position' },
  { title: '곡별 연간 재생 횟수 분포', anchor: '#distribution-position' },
  { title: '추천 알고리즘의 한계', anchor: '#recommendation-position' },
  { title: '새로운 음악 탐색의 필요성', anchor: '#page6' },
  { title: '데이터와 출처', anchor: '#data' },
]

/** 발표 페이지를 전체 화면으로 띄웁니다. `page`는 목차에서 고른 페이지 번호(1–7)입니다. 0은 `IntroPage`가 그립니다. */
export function StoryPages({ page }: { page: number }) {
  const frame = useRef<HTMLIFrameElement>(null)
  const anchor = storyPages[page - 1].anchor
  const initialAnchor = useRef(anchor).current
  const jump = () => {
    const view = frame.current?.contentWindow
    const doc = frame.current?.contentDocument
    if (!view || !doc?.getElementById(anchor.slice(1))) return
    if (view.location.hash !== anchor) view.location.hash = anchor
    else view.dispatchEvent(new Event('hashchange'))
    doc.body.tabIndex = -1
    if (!document.querySelector('#partNavigation:not([hidden])')) doc.body.focus({ preventScroll: true })
  }
  useEffect(() => {
    jump()
    let frameId = 0
    const revisit = () => { frameId = requestAnimationFrame(jump) }
    window.addEventListener('revisit-story-chapter', revisit)
    return () => { cancelAnimationFrame(frameId); window.removeEventListener('revisit-story-chapter', revisit) }
  }, [anchor])
  return <iframe ref={frame} className={styles.storyFrame} title="Part 1 발표: 음악 데이터 스크롤 시각화"
    src={storyUrl + initialAnchor} onLoad={jump} />
}

const forwardKeys = new Set(['ArrowDown', 'ArrowRight', 'PageDown', ' ', 'Enter'])

/** 발표 첫 화면. `Intro.html`을 전체 화면으로 띄우고, 링크·아래 스크롤·방향키로 발표 1페이지로 넘어갑니다. (작업 중) */
export function IntroPage() {
  const frame = useRef<HTMLIFrameElement>(null)
  const left = useRef(false)
  const next = () => { if (!left.current) { left.current = true; location.hash = '#/story/1' } }
  const onKey = (event: KeyboardEvent) => {
    const target = event.target as Element | null
    if (!forwardKeys.has(event.key) || target?.closest?.('a, button, input, header')) return
    event.preventDefault(); next()
  }
  useEffect(() => {
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  function connect() {
    const doc = frame.current?.contentDocument
    if (!doc) return
    if (!document.querySelector('#partNavigation:not([hidden])')) frame.current!.focus({ preventScroll: true })
    let wheel = 0
    doc.querySelector('#record-intro a')?.addEventListener('click', event => { event.preventDefault(); next() })
    doc.addEventListener('wheel', event => { wheel = Math.max(0, wheel + event.deltaY); if (wheel > 60) next() }, { passive: true })
    doc.addEventListener('keydown', onKey)
  }
  return <iframe ref={frame} className={styles.storyFrame} title="INNER//VERSE 인트로" src={introUrl} onLoad={connect} />
}
