import type { CSSProperties } from 'react'
import { useExperience } from '../state/ExperienceContext'
import { SessionGlyph } from '../components/SessionGlyph'
import { CORE_WEIGHT, IDLE_WEIGHTS, SIZE_WEIGHT, TRACK_WEIGHTS, rankSubgenres, subgenreScoreParts } from '../domain/category'
import { LengthChart, overallRates } from '../presentation/method/slides'
import type { TourScene } from './scenes'
import styles from './Walkthrough.module.css'

type Topic = Exclude<NonNullable<TourScene['figure']>, 'dataset' | 'colors'>
const percent = (n: number) => Math.round(n * 100)

export function RecommendationFigure({ topic }: { topic: Topic }) {
  const { catalog, state } = useExperience()
  const index = catalog.categories!
  const { categories, sessions } = index.model
  const { selection, genreVisits, view } = state
  if (topic === 'sessions') {
    const id = state.pickedGenres.at(-1) ?? categories[selection[0]]?.genreId
    const genre = id && catalog.genreById.get(id)
    if (!genre) return <p>추천 패널에서 장르를 고르면 세션별 사용 비율이 나타납니다.</p>
    const average = overallRates(index)
    const cells = categories.filter(c => c.genreId === genre.id).sort((a, b) => b.rate - a.rate)
    return <div style={{ '--session-color': genre.color } as CSSProperties}>
      <h3>{genre.name}의 세션 사용 비율</h3>
      <div className={styles.rateLegend}><span>장르 내 사용률</span><span>전체 평균</span></div>
      <ul className={styles.sessionList}>{cells.map(c => <li key={c.key}>
        <SessionGlyph session={sessions[c.session].key} size={15} /><span>{sessions[c.session].name}</span>
        <b>{percent(c.rate)}% <span>({c.lift.toFixed(1)}배)</span></b>
        <div className={styles.rateTrack} role="img" aria-label={'장르 내 사용률 ' + percent(c.rate) + '%, 전체 평균 ' + percent(average[c.session]) + '%'}>
          <i style={{ width: percent(c.rate) + '%' }} /><em style={{ left: percent(average[c.session]) + '%' }} />
        </div>
      </li>)}</ul>
    </div>
  }
  if (topic === 'playlist') {
    if (view.level !== 'system') return null
    const weights = selection.length ? TRACK_WEIGHTS : IDLE_WEIGHTS
    return <>
      <h3>곡 점수 가중치</h3>
      <div className={styles.weights}>{Object.entries(weights).map(([name, weight]) =>
        <div key={name} style={{ flex: weight }}><b>{percent(weight)}%</b><span>{name}</span></div>)}</div>
      <figure className={styles.lengthChart}><figcaption>곡 길이 적합도 · 2분 30초–5분에서 최고</figcaption><LengthChart /></figure>
    </>
  }
  const ranking = rankSubgenres(index, catalog, selection, genreVisits)
  if (!ranking.length) return <p>표에서 장르와 세션을 고르면 추천 점수를 계산합니다.</p>
  const top = ranking[0]
  const sub = catalog.subgenreById.get(top.subgenreId)!
  if (topic === 'selection') {
    const picks = selection.map(id => categories[id])
    return <>
      <h3>선택한 {picks.length}칸의 상위 추천</h3>
      <p>{picks.slice(0, 3).map(c => catalog.genreById.get(c.genreId)!.name + ' × ' + sessions[c.session].name).join(' · ')}{picks.length > 3 && ' 외 ' + (picks.length - 3) + '칸'}</p>
      <ol className={styles.scoreList}>{ranking.slice(0, 6).map(r => <li key={r.subgenreId}>
        <div><span>{catalog.subgenreById.get(r.subgenreId)!.name}</span><i><b style={{ width: percent(r.score) + '%', background: catalog.genreById.get(r.genreId)!.color }} /></i><strong>{percent(r.score)}점</strong></div>
      </li>)}</ol>
    </>
  }
  const parts = subgenreScoreParts(index, catalog, sub.id, selection, genreVisits)
  const factors = [
    ['precision', '고른 조건의 전형성', parts.precision], ['recall', '대표 세션을 덮는 비율', parts.recall],
    ['core', '두 값의 조화평균', parts.core], ['size', '곡 수에 따른 규모', parts.size],
    ['focus', '선택한 장르 집중도', parts.focus], ['explore', '미방문 장르 보정', parts.explore],
  ] as const
  return <>
    <h3>1위 {sub.name} · {percent(top.score)}점</h3>
    <dl className={styles.factors}>{factors.map(([key, label, value]) => <div key={key}>
      <dt><b lang="en">{key}</b> <span>{label}</span></dt>
      <dd>{value.toFixed(3)}</dd>
    </div>)}</dl>
    <p>({CORE_WEIGHT} × {parts.core.toFixed(3)} + {SIZE_WEIGHT} × {parts.size.toFixed(3)}) × {parts.focus.toFixed(2)} × {parts.explore.toFixed(2)} → <b>{percent(parts.score)}점</b></p>
  </>
}
