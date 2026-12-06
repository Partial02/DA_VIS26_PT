export function SlideProgress({ part, page, total }: { part: number; page: number; total: number }) {
  return <p className="slideProgress">
    <span className="srOnly">Part {part}, 전체 {total}장 중 {page}번째</span>
    <span className="slideProgressPart" aria-hidden="true">Part {part}</span>
    <span className="slideProgressPages" aria-hidden="true">{String(page).padStart(2, '0')} / {String(total).padStart(2, '0')}</span>
  </p>
}
