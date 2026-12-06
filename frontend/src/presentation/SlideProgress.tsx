export function SlideProgress({ part, page, total }: { part: number; page: number; total: number }) {
  return <p className="slideProgress">Part {part} · {String(page).padStart(2, '0')} / {String(total).padStart(2, '0')}</p>
}
