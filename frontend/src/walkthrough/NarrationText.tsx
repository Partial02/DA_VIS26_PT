import styles from './Walkthrough.module.css'

export function NarrationText({ text }: { text: string }) {
  return text.split(/\*\*([^*]+)\*\*/).map((part, index) =>
    index % 2 === 0 ? part : <strong key={index} className={styles.emphasis}>{part}</strong>
  )
}
