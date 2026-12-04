import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from '../components/Icon'
import { useLogic } from './LogicContext'
import type { LogicFocus, LogicTopic } from './LogicContext'
import { topics } from './topics'
import styles from './Logic.module.css'

/**
 * A small label pinned to the top edge of a Part 2 panel (its parent gets a dashed outline).
 * Hover or focus floats a live one-line summary; a click opens the full logic window.
 */
export function LogicTag({ topic, label, focus, inline }: { topic: LogicTopic; label: string; focus?: LogicFocus; inline?: boolean }) {
  const { enabled, show } = useLogic()
  const button = useRef<HTMLButtonElement>(null)
  const [peek, setPeek] = useState<DOMRect | null>(null)
  if (!enabled) return null
  const { Summary, section, title } = topics[topic]
  const place = () => setPeek(button.current?.getBoundingClientRect() ?? null)
  return <>
    <button ref={button} type="button" data-logic-tag={inline ? undefined : ''} data-inline={inline || undefined} className={styles.tag}
      aria-label={`로직 보기: ${label}. ${title} 설명 창 열기`}
      onPointerEnter={place} onPointerLeave={() => setPeek(null)} onFocus={place} onBlur={() => setPeek(null)}
      onClick={event => { event.stopPropagation(); setPeek(null); show(topic, focus) }}>
      <Icon name="info" size={12} />{label}
    </button>
    {peek && createPortal(<Peek rect={peek}><span className={styles.peekHead}>LOGIC · {section} › {topics[topic].crumb}</span>
      <p><Summary focus={focus} /></p><span className={styles.peekHint}>클릭하면 자세히 · 지금 화면과 연결된 계산</span></Peek>, document.body)}
  </>
}

/** Floats beside the tag, on whichever side has room, kept inside the window. */
function Peek({ rect, children }: { rect: DOMRect; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const [style, setStyle] = useState<CSSProperties>({ visibility: 'hidden' })
  useLayoutEffect(() => {
    const { width, height } = box.current!.getBoundingClientRect()
    const left = rect.left - width - 10 > 8 ? rect.left - width - 10 : Math.min(innerWidth - width - 8, rect.right + 10)
    const top = Math.max(8, Math.min(innerHeight - height - 8, rect.top - 6))
    setStyle({ left, top })
  }, [rect])
  return <div ref={box} className={styles.peek} style={style} role="tooltip">{children}</div>
}

/** Header switch: hides every tag and window, for listeners who already know the logic. */
export function LogicSwitch() {
  const { enabled, setEnabled } = useLogic()
  return <button className={styles.switch} aria-pressed={enabled} onClick={() => setEnabled(!enabled)}
    title={enabled ? '로직 설명 태그 모두 숨기기' : '로직 설명 태그 보이기'}>
    <Icon name="info" size={15} />로직 보기<b>{enabled ? 'ON' : 'OFF'}</b>
  </button>
}

/** The full window for the open topic, over the dimmed map. Esc, the close button or the backdrop closes it. */
export function LogicDialog() {
  const { open, close } = useLogic()
  const dialog = useRef<HTMLDialogElement>(null)
  const returnFocus = useRef<Element | null>(null)
  useEffect(() => {
    const element = dialog.current
    if (!element) return
    if (open && !element.open) { returnFocus.current = document.activeElement; element.showModal() }
    if (!open && element.open) element.close()
  }, [open])
  if (!open) return null
  const topic = topics[open.topic]
  const Body = topic.Body
  return createPortal(<dialog ref={dialog} className={styles.dialog} aria-labelledby="logicCrumb"
    onCancel={event => { event.preventDefault(); close() }}
    onClose={() => { (returnFocus.current as HTMLElement | null)?.focus?.() }}
    onClick={event => { if (event.target === dialog.current) close() }}>
    <div className={styles.window}>
      <div className={styles.titlebar}>
        <span className={styles.dots} aria-hidden="true"><i /><i /><i /></span>
        <p id="logicCrumb">LOGIC · {topic.section} › <b>{topic.crumb}</b></p>
        <kbd>Esc</kbd>
        <button onClick={close} aria-label="로직 창 닫기" autoFocus><Icon name="close" size={16} /></button>
      </div>
      <div className={styles.body}><p className={styles.section}>{topic.section}</p><Body key={open.topic + (open.focus ?? '')} focus={open.focus} /></div>
    </div>
  </dialog>, document.body)
}
