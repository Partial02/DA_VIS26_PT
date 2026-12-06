import { useEffect, useRef, useState } from 'react'
import styles from './Appendix.module.css'

/**
 * Appendix: Part 1 시각화의 근거. Part 3 엔딩 크레딧이나 목차에서 들어옵니다.
 * 슬라이드는 혼자서도 열리는 HTML(public/appendix/part1-visuals.html)이며, 여기서는 그 파일을 화면 가득 띄웁니다.
 * `#/appendix`가 표지, `#/appendix/<n>`이 n번째 장입니다. 그 HTML 안에서 넘긴 장은 주소에도 반영됩니다.
 */
export const appendixSlides: { no?: string; title: string }[] = [
  { title: 'Appendix 표지' },
  { no: '요약', title: 'Part 1 시각화 요약' },
  { no: '01', title: '음반 산업 매출' },
  { no: '02', title: '국가별 성장률' },
  { no: '03-1', title: '곡 수' },
  { no: '03-2', title: '장르 수' },
  { no: '04', title: '재생횟수 분포' },
  { no: '05', title: '추천 알고리즘의 한계' },
  { no: '06', title: '탐색 도구의 필요성' },
]

const source = 'innerverse-appendix'

/** The slides paint their own starfield; inside the app, hide it so Part 3's falling-star background carries on behind them. */
function seeThrough(frame: HTMLIFrameElement | null) {
  const page = frame?.contentDocument
  if (!page || page.getElementById('app-background')) return
  const style = page.createElement('style')
  style.id = 'app-background'
  style.textContent = 'html, body { background: transparent !important; } .ambient { display: none !important; }'
  page.head.append(style)
}

export function AppendixSlides({ slide }: { slide: number }) {
  const frame = useRef<HTMLIFrameElement>(null)
  // The address is read once: later changes go in as messages, so the page (and its live Part 1 window) is not reloaded.
  const [src] = useState(() => `${import.meta.env.BASE_URL}appendix/part1-visuals.html#${slide}`)
  const send = (message: object) => frame.current?.contentWindow?.postMessage({ source, ...message }, location.origin)
  useEffect(() => { send({ go: slide }) }, [slide])
  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow || event.data?.source !== source || typeof event.data.slide !== 'number') return
      if (!/^#\/appendix(?:\/\d+)?$/.test(location.hash)) return
      const hash = event.data.slide === 0 ? '#/appendix' : `#/appendix/${event.data.slide}`
      if (location.hash === hash) return
      history.replaceState(null, '', hash)
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    }
    // Keys pressed while focus is still on the app (before the slides are clicked).
    const keydown = (event: KeyboardEvent) => {
      const target = event.target as Element
      if (target.closest('header, button, a, input, select, textarea')) return
      if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'].includes(event.key)) { event.preventDefault(); send({ key: 'next' }) }
      if (['ArrowLeft', 'ArrowUp', 'PageUp'].includes(event.key)) { event.preventDefault(); send({ key: 'previous' }) }
    }
    window.addEventListener('message', receive)
    window.addEventListener('keydown', keydown)
    return () => { window.removeEventListener('message', receive); window.removeEventListener('keydown', keydown) }
  }, [])
  return <main tabIndex={-1} className={styles.stage} aria-label="Appendix · Part 1 시각화" onFocus={() => frame.current?.focus()}>
    <iframe ref={frame} className={styles.frame} src={src} title="Appendix · Part 1 시각화 슬라이드" onLoad={() => {
      seeThrough(frame.current)
      if (!document.querySelector('#partNavigation:not([hidden])')) frame.current?.focus()
    }} />
  </main>
}
