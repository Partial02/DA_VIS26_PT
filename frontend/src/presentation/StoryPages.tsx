import { useEffect, useRef } from 'react'
import storyUrl from './chapters/Pages_1-6.html?url'
import introUrl from './Intro.html?url'
import styles from './Presentation.module.css'

/** Part 1 발표. `chapters/Pages_1-6.html` 한 파일에 여섯 페이지가 하나의 스크롤로 이어져 있습니다. 페이지를 넘기다 5페이지 터널이 끝나면 6페이지로 자동으로 넘어가고, 목차에서 5페이지를 열면 구 안에서 멈춥니다. */
export const storyPages = [
  { title: '음반 산업 매출', anchor: '#overview' },
  { title: '국가별 성장률', anchor: '#market-position' },
  { title: '곡 수와 장르 수', anchor: '#catalog-position' },
  { title: '재생횟수 분포', anchor: '#distribution-position' },
  { title: '추천 알고리즘의 한계', anchor: '#recommendation-position' },
  { title: '탐색 도구의 필요성', anchor: '#page6' },
]

/** 발표 페이지를 전체 화면으로 띄웁니다. `page`는 목차에서 고른 페이지 번호(1–6)입니다. 0은 `IntroPage`가 그립니다. */
export function StoryPages({ page }: { page: number }) {
  const frame = useRef<HTMLIFrameElement>(null)
  const first = useRef(page)
  const anchor = (index: number) => storyPages[Math.max(1, index) - 1].anchor
  // Opening a page from the menu plays it from its start: page 5 then ends inside the sphere
  // instead of moving on to page 6, and page 6 forms again from empty space (`partOneGo` in the page).
  const go = (index: number) => {
    const view = frame.current?.contentWindow as (Window & { partOneGo?: (hash: string) => void }) | null
    if (!view) return
    if (view.partOneGo) view.partOneGo(anchor(index))
    else view.location.hash = anchor(index)
  }
  useEffect(() => {
    if (page === first.current) return
    first.current = -1
    go(page)
  }, [page])
  // The menu entry of the page already shown leaves the address as it is, so play that page again here.
  useEffect(() => {
    const click = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest?.('a[href^="#/story/"]')
      if (link && link.getAttribute('href') === location.hash) go(page)
    }
    document.addEventListener('click', click)
    return () => document.removeEventListener('click', click)
  }, [page])
  return <iframe ref={frame} className={styles.storyFrame} title="Part 1 발표: 음악 데이터 스크롤 시각화"
    src={first.current > 1 ? storyUrl + anchor(first.current) : storyUrl} onLoad={() => frame.current?.focus({ preventScroll: true })} />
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
    frame.current!.focus({ preventScroll: true })
    let wheel = 0
    doc.querySelector('#record-intro a')?.addEventListener('click', event => { event.preventDefault(); next() })
    doc.addEventListener('wheel', event => { wheel = Math.max(0, wheel + event.deltaY); if (wheel > 60) next() }, { passive: true })
    doc.addEventListener('keydown', onKey)
  }
  return <iframe ref={frame} className={styles.storyFrame} title="INNER//VERSE 인트로" src={introUrl} onLoad={connect} />
}
