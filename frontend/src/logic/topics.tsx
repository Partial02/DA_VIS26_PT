import { useMemo, useState, useSyncExternalStore } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { directSource, jamendoPlayer, jamendoTrackUrl } from '../audio/jamendo'
import { SessionGlyph } from '../components/SessionGlyph'
import { shortGenreName } from '../components/StageConsole'
import { formatDuration, scoredPlaylist } from '../domain/catalog'
import type { Catalog, Genre } from '../domain/catalog'
import {
  ARTIST_PENALTY, CORE_WEIGHT, CROSS_GENRE, EXPLORE_BONUS, GENRE_FLOOR, IDLE_WEIGHTS, SHRINKAGE, SIZE_WEIGHT, TRACK_WEIGHTS,
  cellKey, genreFocus, lengthFit, profileFitParts, rankSubgenres, sessionsOf, sessionWeights, signatureSessions, subgenreProfile,
} from '../domain/category'
import type { CategoryIndex } from '../domain/category'
import { useExperience } from '../state/ExperienceContext'
import type { ExperienceState } from '../state/reducer'
import type { LogicFocus, LogicTopic } from './LogicContext'
import styles from './Logic.module.css'

// Explanations that used to be the Part 3 slides, now opened from Part 2. Every window reads the
// same catalog and category model as the map, and starts from what is on screen right now:
// the genre in view, the opened genres, the picked cells, the subgenre and the selected song.

// ---------------------------------------------------------------- shared pieces

const percent = (value: number, digits = 0) => `${(value * 100).toFixed(digits)}%`
const fixed = (value: number, digits = 2) => value.toFixed(digits)
const cellFill = (color: string, rate: number) => `color-mix(in srgb, ${color} ${6 + 58 * Math.min(1, rate / .7)}%, #0b0a14)`

function Layout({ title, lede, children }: { title: ReactNode; lede: ReactNode; children: ReactNode }) {
  return <div className={styles.layout}>
    <section className={styles.copy}>
      <h2>{title}</h2>
      <div className={styles.lede}>{lede}</div>
    </section>
    <section className={styles.figure}>{children}</section>
  </div>
}

/** The block that ties the window to the current screen. */
function Live({ note, children }: { note?: ReactNode; children: ReactNode }) {
  return <section className={styles.live} aria-label="지금 화면과의 연결">
    <h3>지금 화면과의 연결{note && <small>{note}</small>}</h3>
    {children}
  </section>
}

function GenreChip({ genre }: { genre: Genre }) {
  return <span className={styles.genreChip} style={{ '--genre-color': genre.color } as CSSProperties}><i />{shortGenreName(genre.name)}</span>
}

function useModel(): { catalog: Catalog; index: CategoryIndex; state: ExperienceState } {
  const { catalog, state } = useExperience()
  return { catalog, index: catalog.categories!, state }
}

function viewGenreId(state: ExperienceState) {
  return state.view.level === 'universe' ? null : state.view.genreId
}

/** Genres the listener is looking at: the one in view first, then opened or holding picks, newest first. */
function focusGenres(state: ExperienceState, index: CategoryIndex): string[] {
  const ids = [viewGenreId(state), ...[...state.pickedGenres].reverse(), ...[...state.selection].reverse().map(id => index.cells[id].genreId)]
  return ids.filter((id, i): id is string => Boolean(id) && ids.indexOf(id) === i)
}

/** Share of all tracks whose category uses each session. */
function overallRates(index: CategoryIndex): number[] {
  const counts = new Array(index.model.sessions.length).fill(0)
  for (const [, mask] of index.model.tracks) for (let s = 0; s < counts.length; s++) if (mask >> s & 1) counts[s]++
  return counts.map(count => count / index.model.tracks.length)
}

function instrumentTotal(index: CategoryIndex) {
  return new Set(index.model.categories.flatMap(c => c.instruments)).size
}

// ---------------------------------------------------------------- 01 data: MTG-Jamendo + Jamendo API

function AudioFlow({ trackId }: { trackId: string | null }) {
  const id = trackId ?? '<TRACK_ID>'
  const numeric = trackId ? String(Number(trackId)) : '<TRACK_ID>'
  const steps: { label: string; title: string; code: string; text: string; fallback?: boolean }[] = [
    { label: '1', title: 'Jamendo API로 음원 주소 받기', code: `api.jamendo.com/v3.0/tracks/?client_id=…&id=${numeric}&audioformat=mp32`,
      text: '서버 없이 브라우저에서 바로 부르기 위해 JSONP로 호출합니다(12초 제한). 응답의 results[0].audio가 재생 주소, license_ccurl이 CC 라이선스입니다.' },
    { label: '2', title: 'API가 안 되면: TRACK_ID로 링크 직접 만들기', fallback: true,
      code: trackId ? directSource(trackId, '…').replace('https://', '').replace(/&from=.*/, '') : 'prod-1.storage.jamendo.com/?trackid=<TRACK_ID>&format=mp32',
      text: '응답 없음·오류·주소 없음이거나 받은 주소가 재생되지 않으면, Jamendo 저장소 주소를 TRACK_ID로 조립해 한 번 더 시도합니다. 앞자리 0은 떼어 냅니다.' },
    { label: '3', title: '재생과 실시간 분석', code: '<audio crossOrigin="anonymous"> → AnalyserNode (FFT 2048)',
      text: 'Jamendo 저장소는 CORS를 허용하므로 Web Audio로 스펙트럼을 읽어 음악 막대 40개와 재생 중인 별의 반짝임을 움직입니다.' },
    { label: '4', title: '그래도 안 되면: 소리만, 그리고 원본 링크', fallback: true,
      code: trackId ? jamendoTrackUrl(trackId).replace('https://www.', '') : `jamendo.com/track/${id}`,
      text: 'CORS가 거부되면 분석 없이 일반 <audio>로 소리만 재생합니다. 끝내 실패하면 안내를 띄우고, 플레이어의 Jamendo 링크로 곡 페이지를 엽니다.' },
  ]
  return <ol className={styles.audioFlow}>{steps.map(step => <li key={step.label} data-fallback={step.fallback || undefined}>
    <span className={styles.flowLabel}>{step.fallback ? '실패 시' : '기본'}<b>{step.label}</b></span>
    <div><strong>{step.title}</strong><code>{step.code}</code><p>{step.text}</p></div>
  </li>)}</ol>
}

function GenreBars({ highlight }: { highlight: string | null }) {
  const { catalog } = useModel()
  const genres = [...catalog.genres].sort((a, b) => b.trackIds.length - a.trackIds.length)
  const max = genres[0].trackIds.length
  return <figure className={styles.panel}>
    <figcaption>대장르별 곡 수</figcaption>
    <div className={styles.bars} role="list">{genres.map(genre => <div key={genre.id} role="listitem" className={styles.barRow}
      data-dim={highlight && highlight !== genre.id || undefined} data-on={highlight === genre.id || undefined}
      title={`${genre.name}: ${genre.trackIds.length}곡, 세부장르 ${genre.subgenreIds.length}개`}>
      <span className={styles.barLabel}>{genre.name}</span>
      <span className={styles.barTrack}><i style={{ width: `${genre.trackIds.length / max * 100}%`, background: genre.color }} /></span>
      <span className={styles.barValue}>{genre.trackIds.length}</span>
    </div>)}</div>
  </figure>
}

function DataBody({ focus }: { focus?: LogicFocus }) {
  const { catalog, index, state } = useModel()
  const player = useSyncExternalStore(jamendoPlayer.subscribe, jamendoPlayer.getSnapshot)
  const track = state.selectedTrackId ? catalog.trackById.get(state.selectedTrackId) ?? null : null
  const genreId = track?.genreId ?? viewGenreId(state)
  const genre = genreId ? catalog.genreById.get(genreId)! : null
  const subgenre = state.view.level === 'system' ? catalog.subgenreById.get(state.view.subgenreId)! : null
  const stats: [string, string][] = [
    [catalog.tracks.length.toLocaleString(), '곡'],
    [String(catalog.genres.length), '대장르'],
    [String(catalog.subgenres.length), '세부장르'],
    [String(new Set(catalog.tracks.flatMap(t => t.instruments)).size), '악기 태그'],
  ]
  const mask = track ? index.trackMask.get(track.id) ?? 0 : 0
  const live = track ? <Live note={player.trackId === track.id ? player.message : undefined}>
    <p className={styles.liveLead}>선택한 곡의 CSV 한 줄 · <code>TRACK_ID {track.id}</code></p>
    <dl className={styles.record}>
      <div><dt>곡</dt><dd>{track.title} — {track.artist} · {formatDuration(track.duration)}</dd></div>
      <div><dt>대장르</dt><dd><GenreChip genre={catalog.genreById.get(track.genreId)!} /></dd></div>
      <div><dt>세부장르</dt><dd>{track.subgenreIds.map(id => catalog.subgenreById.get(id)?.name).filter(Boolean).join(', ') || '—'}</dd></div>
      <div><dt>악기 태그</dt><dd>{track.instruments.join(', ') || '—'}</dd></div>
      <div><dt>세션</dt><dd className={styles.glyphs}>{sessionsOf(mask).map(s => <span key={s}><SessionGlyph session={index.model.sessions[s].key} size={12} />{index.model.sessions[s].name}</span>)}</dd></div>
    </dl>
  </Live> : genre ? <Live>
    <p className={styles.liveLead}><GenreChip genre={genre} /> {genre.trackIds.length.toLocaleString()}곡 · 전체의 {percent(genre.trackIds.length / catalog.tracks.length, 1)} · 세부장르 {genre.subgenreIds.length}개{subgenre && <> · 지금 <b>{subgenre.name}</b> {subgenre.trackIds.length}곡</>}</p>
    <p className={styles.caption}>플레이리스트에서 곡을 고르면 그 곡의 태그 한 줄과, 그 곡을 불러오는 실제 주소를 보여줍니다.</p>
  </Live> : null
  const audio = <figure className={styles.panel}>
    <figcaption><code>TRACK_ID</code> 하나로 음악 불러오기{track && <small> · {track.title}</small>}</figcaption>
    <AudioFlow trackId={track?.id ?? null} />
  </figure>
  return <Layout title={<>MTG-Jamendo,<br />태그가 달린 {catalog.tracks.length.toLocaleString()}곡</>} lede={<>
    <p>Jamendo의 CC 라이선스 음원에 장르·세부장르·악기 태그를 붙인 <strong>MTG-Jamendo</strong> 데이터셋을 정리한 CSV 한 장이 출발점입니다.</p>
    <ul>
      <li>곡마다 <b>대장르 1개</b>, <b>세부장르 여러 개</b>, <b>악기 여러 개</b></li>
      <li>BPM·음량 같은 <b>오디오 특징은 쓰지 않고</b> 태그만 사용</li>
      <li>CSV의 <b>TRACK_ID</b>만으로 Jamendo에서 원곡을 찾아 재생 (CSV의 MP3 경로는 쓰지 않음)</li>
      <li>여러 곡을 빠르게 누르면 <b>마지막에 누른 곡</b>만 재생, 세부장르를 벗어나면 정지</li>
      <li>기본 client_id 내장, 플레이어의 <b>API 키</b> 버튼으로 교체 가능</li>
    </ul>
  </>}>
    {live}
    <div className={styles.stats}>{stats.map(([value, label]) => <div key={label}><strong>{value}</strong><span>{label}</span></div>)}</div>
    {focus === 'audio' ? <>{audio}<GenreBars highlight={genreId} /></> : <div className={styles.twoUp}><GenreBars highlight={genreId} />{audio}</div>}
  </Layout>
}

function DataSummary({ focus }: { focus?: LogicFocus }) {
  const { catalog, state } = useModel()
  const track = state.selectedTrackId ? catalog.trackById.get(state.selectedTrackId) : null
  if (focus === 'audio' || track) return track
    ? <>지금 곡 <b>{track.title}</b>은 <code>TRACK_ID {track.id}</code>로 Jamendo API에서 음원 주소를 받아 재생합니다. 실패하면 저장소 주소를 직접 만듭니다.</>
    : <>곡을 고르면 CSV의 <code>TRACK_ID</code>로 Jamendo API에서 음원 주소를 받아 재생합니다.</>
  const genreId = viewGenreId(state)
  const genre = genreId ? catalog.genreById.get(genreId)! : null
  return genre
    ? <><b style={{ color: genre.color }}>{genre.name}</b>은 MTG-Jamendo {catalog.tracks.length.toLocaleString()}곡 중 {genre.trackIds.length}곡({percent(genre.trackIds.length / catalog.tracks.length, 1)}), 세부장르 {genre.subgenreIds.length}개입니다.</>
    : <>MTG-Jamendo: {catalog.tracks.length.toLocaleString()}곡 · 대장르 {catalog.genres.length}개 · 세부장르 {catalog.subgenres.length}개. 오디오 특징 없이 태그만 씁니다.</>
}

// ---------------------------------------------------------------- 01 data: instruments → sessions

function SessionsBody() {
  const { catalog, index, state } = useModel()
  const { sessions, categories, genres } = index.model
  const overall = useMemo(() => overallRates(index), [index])
  const examples = useMemo(() => sessions.map((_, s) => {
    const counts = new Map<string, number>()
    for (const category of categories) if (category.session === s) for (const name of category.instruments) counts.set(name, (counts.get(name) ?? 0) + 1)
    return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 3).map(([name]) => name)
  }), [sessions, categories])
  const candidates = focusGenres(state, index)
  const [chosen, setChosen] = useState<string | null>(null)
  const genreId = chosen && candidates.includes(chosen) ? chosen : candidates[0] ?? null
  const genre = genreId ? catalog.genreById.get(genreId)! : null
  const model = genreId ? genres.find(g => g.id === genreId)! : null
  const picked = new Set(state.selection.filter(id => index.cells[id].genreId === genreId).map(id => index.cells[id].session))
  const max = Math.max(...overall, ...(model?.rates ?? []))
  const ambient = genres.find(g => g.id === 'ambient-new-age') ?? genres[0]
  const synth = sessions.findIndex(s => s.key === 'synth')
  const example = categories.find(c => c.genreId === ambient.id && c.session === synth)
  const top = model ? model.lifts.map((lift, s) => ({ lift, s, rate: model.rates[s] })).filter(x => x.rate > .05).sort((a, b) => b.lift - a.lift)[0] : null
  return <Layout title={<>악기 {instrumentTotal(index)}개를<br />세션 {sessions.length}개로 묶기</>} lede={<>
    <p>악기 태그는 너무 잘게 나뉘어 있어서(예: Pad·Synthesizer·Vocoder) 비슷한 역할끼리 <b>세션</b>으로 묶었습니다. 장르 {genres.length}개 × 세션 {sessions.length}개 중 실제로 존재하는 <b>{categories.length}칸</b>이 추천의 입력, 즉 오른쪽 패널의 악기 구슬입니다.</p>
    <dl className={styles.definitions}>
      <div><dt>family_rate</dt><dd>그 장르 곡 중 이 세션을 쓰는 곡의 비율 → 구슬 <b>크기</b></dd></div>
      <div><dt>lift</dt><dd>family_rate ÷ 전체 곡에서의 비율. 1보다 크면 그 장르의 특징 → 구슬 <b>진하기</b></dd></div>
    </dl>
    {example && <p className={styles.note}>예: {ambient.name}의 신스는 family_rate {fixed(example.rate)}, lift {fixed(example.lift)}배</p>}
  </>}>
    {genre && model ? <Live note={candidates.length > 1 && <span className={styles.switcher}>{candidates.map(id => {
      const g = catalog.genreById.get(id)!
      return <button key={id} aria-pressed={id === genreId} onClick={() => setChosen(id)} style={{ '--genre-color': g.color } as CSSProperties}><i />{shortGenreName(g.name)}</button>
    })}</span>}>
      <p className={styles.liveLead}><GenreChip genre={genre} /> 곡의 세션 사용 비율을 전체 평균과 비교합니다.{top && <> 가장 특징적인 세션은 <b>{sessions[top.s].name}</b>(평균의 {fixed(top.lift, 1)}배).</>}{picked.size > 0 && <> 흰 테두리 = 담은 구슬 {picked.size}개.</>}</p>
    </Live> : <Live><p className={styles.liveLead}>아직 고른 장르가 없어 <b>전체 {index.model.tracks.length.toLocaleString()}곡</b> 기준입니다. 장르 칩을 누르면 그 장르와 전체 평균을 나란히 비교합니다.</p></Live>}
    <div className={styles.sessionGrid}>{sessions.map((session, s) => {
      const rate = model?.rates[s] ?? overall[s]
      const id = genreId ? index.cellOf.get(cellKey(genreId, s)) : undefined
      const cell = id !== undefined ? categories[id] : null
      return <div key={session.key} className={styles.sessionCard} data-picked={picked.has(s) || undefined} data-void={Boolean(model) && !cell || undefined}
        style={genre ? { '--genre-color': genre.color } as CSSProperties : undefined}
        title={model ? `${session.name}: ${genre!.name} ${percent(rate, 1)} · 전체 ${percent(overall[s], 1)}` : `${session.name}: 전체 곡의 ${percent(overall[s], 1)}`}>
        <SessionGlyph session={session.key} size={24} />
        <strong>{session.name}{model && cell && <em>{fixed(cell.lift, 1)}×</em>}</strong>
        <span className={styles.sessionShare}>
          <i style={{ width: percent(rate / max) }} />
          {model && <b style={{ left: percent(overall[s] / max) }} title="전체 평균" />}
        </span>
        <small>{model ? `${percent(rate)} · 평균 ${percent(overall[s])} · ${(cell?.instruments ?? []).slice(0, 2).join(', ') || '이 장르엔 없음'}` : `${percent(overall[s])} · ${examples[s].join(', ')}`}</small>
      </div>
    })}</div>
    <p className={styles.caption}>{model
      ? <>막대 = {genre!.name} 곡 중 그 세션을 쓰는 비율 · 눈금 = 전체 평균 · 숫자 = lift · 오른쪽은 이 장르에서 쓰인 원래 악기 태그</>
      : <>막대 = 전체 {index.model.tracks.length.toLocaleString()}곡 중 그 세션을 쓰는 곡의 비율 · 오른쪽은 대표 악기 태그</>}</p>
    {state.selection.length > 0 && <figure className={styles.panel}>
      <figcaption>담은 구슬 {state.selection.length}개가 덮는 원래 악기 태그</figcaption>
      <ul className={styles.cellList}>{state.selection.map(id => {
        const c = categories[id], g = catalog.genreById.get(c.genreId)!
        return <li key={id}><GenreChip genre={g} /> × <SessionGlyph session={sessions[c.session].key} size={12} /> {sessions[c.session].name}
          <small>{c.tracks}곡 · {percent(c.rate)} · {fixed(c.lift, 1)}배 · {c.instruments.join(', ')}</small></li>
      })}</ul>
    </figure>}
  </Layout>
}

function SessionsSummary() {
  const { catalog, index, state } = useModel()
  const genreId = focusGenres(state, index)[0]
  const total = instrumentTotal(index), count = index.model.sessions.length
  if (!genreId) return <>악기 태그 {total}개를 비슷한 역할끼리 묶어 세션 {count}개로. 구슬 크기 = 그 장르에서 쓰는 비율, 진하기 = 평균 대비 lift.</>
  const model = index.model.genres.find(g => g.id === genreId)!, genre = catalog.genreById.get(genreId)!
  const top = model.lifts.map((lift, s) => ({ lift, s })).filter(x => model.rates[x.s] > .05).sort((a, b) => b.lift - a.lift)[0]
  const most = model.rates.map((rate, s) => ({ rate, s })).sort((a, b) => b.rate - a.rate)[0]
  return <>악기 {total}개 → 세션 {count}개. <b style={{ color: genre.color }}>{shortGenreName(genre.name)}</b>에서 가장 큰 구슬은 {index.model.sessions[most.s].name}({percent(most.rate)}), 가장 진한 구슬은 {index.model.sessions[top.s].name}(평균의 {fixed(top.lift, 1)}배).</>
}

// ---------------------------------------------------------------- 02 algorithm: subgenre score

function defaultSelection(index: CategoryIndex): number[] {
  const session = (key: string) => index.model.sessions.findIndex(s => s.key === key)
  return [['jazz', 'piano'], ['jazz', 'brass']]
    .map(([genre, key]) => index.cellOf.get(cellKey(genre, session(key))))
    .filter((id): id is number => id !== undefined)
}

interface Breakdown { precision: number; recall: number; core: number; size: number; focus: number; explore: number; score: number; profile: number[]; lambda: number }

function breakdown(index: CategoryIndex, catalog: Catalog, subgenreId: string, selection: readonly number[], visits: Record<string, number>): Breakdown {
  const subgenre = catalog.subgenreById.get(subgenreId)!
  const profile = subgenreProfile(index, catalog, subgenreId)
  const parts = profileFitParts(index, profile, subgenre.genreId, selection)
  const size = Math.log(subgenre.trackIds.length + 1) / Math.log(index.maxCount + 1)
  const focus = GENRE_FLOOR + (1 - GENRE_FLOOR) * genreFocus(index, selection, subgenre.genreId)
  const explore = visits[subgenre.genreId] ? 1 : EXPLORE_BONUS
  return { ...parts, size, focus, explore, profile, lambda: subgenre.trackIds.length / (subgenre.trackIds.length + SHRINKAGE),
    score: Math.min(1, (CORE_WEIGHT * parts.core + SIZE_WEIGHT * size) * focus * explore) }
}

function SelectionTable({ initial }: { initial: number[] }) {
  const { catalog, index } = useModel()
  const [selection, setSelection] = useState(initial)
  const [hovered, setHovered] = useState<number | null>(null)
  const { sessions, genres, categories } = index.model
  const ranked = useMemo(() => rankSubgenres(index, catalog, selection, {}).slice(0, 6), [index, catalog, selection])
  const toggle = (id: number) => setSelection(current => current.includes(id) ? current.filter(x => x !== id) : [...current, id])
  const info = hovered !== null ? categories[hovered] : null
  return <div className={styles.tableDemo}>
    <div className={styles.heatmap} style={{ gridTemplateColumns: `minmax(110px, 10em) repeat(${sessions.length}, minmax(0, 1fr))` }} role="grid" aria-label="장르 × 세션 선택표 (연습용)">
      <span />
      {sessions.map(session => <span key={session.key} className={styles.columnHead} title={session.name}><SessionGlyph session={session.key} size={13} /><small>{session.name}</small></span>)}
      {genres.map(genre => <div key={genre.id} role="row" className={styles.heatRow}>
        <span className={styles.rowHead}><i style={{ background: genre.color }} />{genre.name}</span>
        {sessions.map((session, s) => {
          const id = index.cellOf.get(cellKey(genre.id, s))
          if (id === undefined) return <span key={session.key} className={styles.emptyCell} aria-hidden="true">·</span>
          return <button key={session.key} type="button" className={styles.cell} aria-pressed={selection.includes(id)}
            aria-label={`${genre.name} × ${session.name}, ${categories[id].tracks}곡`}
            style={{ background: cellFill(genre.color, categories[id].rate), color: genre.color }}
            onClick={() => toggle(id)} onPointerEnter={() => setHovered(id)} onPointerLeave={() => setHovered(null)} onFocus={() => setHovered(id)} onBlur={() => setHovered(null)}>
            <SessionGlyph session={session.key} size={11} />
          </button>
        })}
      </div>)}
    </div>
    <ol className={styles.ranking} aria-label="연습용 세부장르 추천 순위">
      {ranked.map((item, rank) => {
        const subgenre = catalog.subgenreById.get(item.subgenreId)!, genre = catalog.genreById.get(item.genreId)!
        return <li key={item.subgenreId}>
          <span className={styles.rank}>{rank + 1}</span>
          <span className={styles.rankName}><i style={{ background: genre.color }} />{subgenre.name}<small>{shortGenreName(genre.name)}</small></span>
          <span className={styles.rankBar}><i style={{ width: percent(item.score) }} /></span>
          <span className={styles.rankScore}>{Math.round(item.score * 100)}</span>
        </li>
      })}
      {!ranked.length && <li className={styles.emptyRank}>칸을 하나 이상 고르면 추천이 나타납니다.</li>}
    </ol>
    <p className={styles.caption} aria-live="polite">{info
      ? <>{catalog.genreById.get(info.genreId)!.name} × {sessions[info.session].name}: {info.tracks}곡 · 장르 곡의 {percent(info.rate)} · lift {fixed(info.lift)}배 · {info.instruments.slice(0, 4).join(', ')}</>
      : <>고른 칸 {selection.length}개 · 칸을 눌러 바꿔 보세요(오른쪽 패널의 선택은 바뀌지 않습니다) · 칸에 마우스를 올리면 곡 수·비율·lift</>}</p>
    <div className={styles.actions}>
      <button type="button" className="outlinedButton" onClick={() => setSelection(initial)}>처음으로</button>
      <button type="button" className="outlinedButton" onClick={() => setSelection([])} disabled={!selection.length}>비우기</button>
    </div>
  </div>
}

function ScoreExplain({ selection }: { selection: number[] }) {
  const { catalog, index, state } = useModel()
  const ranked = useMemo(() => rankSubgenres(index, catalog, selection, state.genreVisits), [index, catalog, selection, state.genreVisits])
  const here = state.view.level === 'system' ? state.view.subgenreId : null
  const [chosen, setChosen] = useState<string | null>(null)
  const ranks = (id: string | null) => Boolean(id) && ranked.some(r => r.subgenreId === id)
  const targetId = ranks(chosen) ? chosen! : ranks(here) ? here! : ranked[0]?.subgenreId
  if (!targetId) return <p className={styles.caption}>고른 칸과 맞는 세부장르가 없습니다.</p>
  const target = catalog.subgenreById.get(targetId)!, genre = catalog.genreById.get(target.genreId)!
  const rank = ranked.findIndex(r => r.subgenreId === targetId) + 1
  const b = breakdown(index, catalog, targetId, selection, state.genreVisits)
  const weights = sessionWeights(index, selection, target.genreId)
  const pickedSessions = weights.map((w, s) => ({ w, s })).filter(x => x.w > 0)
  const typical = signatureSessions(b.profile, 2).map(({ session, weight }) => `${index.model.sessions[session].name} ${fixed(weight)}`).join(' · ')
  const top = ranked.slice(0, 5)
  const rows = top.some(r => r.subgenreId === targetId) ? top : [...top, ranked[rank - 1]]
  const parts = new Map(rows.map(r => [r.subgenreId, breakdown(index, catalog, r.subgenreId, selection, state.genreVisits)]))
  const maxCore = Math.max(...[...parts.values()].map(x => x.core), .01)
  const sessionOf = (s: number) => index.model.sessions[s].name
  const sameRow = Math.round(genreFocus(index, selection, target.genreId) * selection.length)
  // A row that outranks one with a higher core: say what lifted it.
  const insight = (() => {
    for (let i = 0; i < top.length; i++) for (let j = i + 1; j < top.length; j++) {
      const a = parts.get(top[i].subgenreId)!, z = parts.get(top[j].subgenreId)!
      if (a.core >= z.core) continue
      const why = a.size > z.size ? '곡이 많아(size)' : a.focus > z.focus ? '고른 칸과 같은 장르라(focus)' : '안 가 본 장르라(explore)'
      return `${catalog.subgenreById.get(top[i].subgenreId)!.name}은 core가 낮지만 ${why} ${i + 1}위 · `
    }
    return ''
  })()
  return <>
    <p className={styles.liveTitle}>{rank}위 <b style={{ color: genre.color }}>{target.name}</b> {Math.round(b.score * 100)}점은 이렇게 나옴 <small>{target.trackIds.length}곡{here === targetId && ' · 지금 보고 있는 세부장르'}</small></p>
    <div className={styles.breakdownBox}>
      <div className={styles.qBars}>
        <p>고른 세션의 q̂ <small>{target.name} 전형 세션: {typical}</small></p>
        {pickedSessions.map(({ w, s }) => <div key={s} className={styles.qRow} title={w < 1 ? `다른 장르 행에서 고른 세션: ${CROSS_GENRE}만 인정` : undefined}>
          <span><SessionGlyph session={index.model.sessions[s].key} size={12} />{sessionOf(s)}{w < 1 && <small> ×{CROSS_GENRE}</small>}</span>
          <span className={styles.qTrack}><i style={{ width: percent(b.profile[s]) }} /></span>
          <span>{fixed(b.profile[s])}</span>
        </div>)}
        <p className={styles.caption}>λ = {fixed(b.lambda)} (곡 {target.trackIds.length}개 / ({target.trackIds.length}+{SHRINKAGE}))</p>
      </div>
      <dl className={styles.metrics}>
        <div><dt>prec</dt><dd>{fixed(b.precision, 3)}</dd><small>고른 칸의 q̂ 평균</small></div>
        <div><dt>recall</dt><dd>{fixed(b.recall, 3)}</dd><small>전형 세션을 얼마나 덮었나</small></div>
        <div><dt>core</dt><dd>{fixed(b.core, 3)}</dd><small>둘의 조화평균</small></div>
        <div><dt>size</dt><dd>{fixed(b.size, 3)}</dd><small>{target.trackIds.length}곡 (로그)</small></div>
        <div><dt>focus</dt><dd>{fixed(b.focus)}</dd><small>{sameRow}/{selection.length}칸이 {shortGenreName(genre.name)} 행</small></div>
        <div><dt>explore</dt><dd>{fixed(b.explore)}</dd><small>{b.explore > 1 ? `${shortGenreName(genre.name)} 미방문` : '이미 방문한 장르'}</small></div>
      </dl>
      <p className={styles.equation}>({CORE_WEIGHT} × {fixed(b.core, 3)} + {SIZE_WEIGHT} × {fixed(b.size, 3)}) × {fixed(b.focus)} × {fixed(b.explore)} = <b>{fixed(b.score, 3)} → {Math.round(b.score * 100)}점</b></p>
    </div>
    <p className={styles.liveTitle}>상위 {top.length}개 비교 <small>{insight}행을 누르면 위 계산이 바뀝니다</small></p>
    <table className={styles.compare}>
      <thead><tr><th /><th>세부장르</th><th>곡 수</th><th>core</th><th>size</th><th>점수</th></tr></thead>
      <tbody>{rows.map(r => {
        const x = parts.get(r.subgenreId)!
        const s = catalog.subgenreById.get(r.subgenreId)!, g = catalog.genreById.get(r.genreId)!
        return <tr key={r.subgenreId} aria-selected={r.subgenreId === targetId} onClick={() => setChosen(r.subgenreId)}>
          <td>{ranked.indexOf(r) + 1}</td>
          <td><button type="button" onClick={() => setChosen(r.subgenreId)}><i style={{ background: g.color }} />{s.name}</button></td>
          <td>{s.trackIds.length}</td>
          <td><span className={styles.meter}><i style={{ width: percent(x.core / maxCore) }} /></span>{fixed(x.core, 3)}</td>
          <td><span className={styles.meter} data-muted><i style={{ width: percent(x.size) }} /></span>{fixed(x.size)}</td>
          <td>{Math.round(x.score * 100)}</td>
        </tr>
      })}</tbody>
    </table>
  </>
}

function ScoringBody() {
  const { catalog, index, state } = useModel()
  const has = state.selection.length > 0
  const [mode, setMode] = useState<'mine' | 'table'>('mine')
  const sessions = index.model.sessions
  return <Layout title={<>고른 칸으로<br /><em>{catalog.subgenres.length}개 세부장르</em><br />채점</>} lede={<>
    <p>사용자는 <b>장르색 × 세션 무늬</b> 칸(악기 구슬)을 고릅니다. 고른 칸 집합 하나로 모든 세부장르의 점수를 계산하고, 높은 순으로 추천합니다.</p>
    <dl className={styles.terms}>
      <div><dt>q̂</dt><dd>세부장르 프로필. 소속 곡 중 각 세션을 쓰는 비율, 가장 전형적인 세션 = 1. 곡이 적으면 장르 프로필에 기댐 (λ = n/(n+{SHRINKAGE}))</dd></div>
      <div><dt>prec</dt><dd>고른 칸이 그 세부장르에 얼마나 전형적인가</dd></div>
      <div><dt>recall</dt><dd>그 세부장르의 전형적인 세션을 얼마나 골랐나</dd></div>
      <div><dt>core</dt><dd>prec·recall의 조화평균</dd></div>
    </dl>
    <code className={styles.formula}>score = ({CORE_WEIGHT}·core + {SIZE_WEIGHT}·size) × focus × explore</code>
    <p className={styles.note}>size = 곡 수(로그) · focus = {GENRE_FLOOR} + {fixed(1 - GENRE_FLOOR)}×(고른 칸 중 그 장르 행 비율) · explore = 안 가 본 장르 {EXPLORE_BONUS}배 · 다른 장르 행의 같은 세션은 {CROSS_GENRE}만 인정</p>
  </>}>
    {has ? <Live note={<span className={styles.switcher}>
      <button aria-pressed={mode === 'mine'} onClick={() => setMode('mine')}>내 선택 계산</button>
      <button aria-pressed={mode === 'table'} onClick={() => setMode('table')}>선택표로 실험</button>
    </span>}>
      <p className={styles.picks}>{[...new Set(state.selection.map(id => index.cells[id].genreId))].map(g => <GenreChip key={g} genre={catalog.genreById.get(g)!} />)}
        <span aria-hidden="true">×</span>
        {state.selection.map(id => <span key={id} className={styles.pickChip} style={{ '--genre-color': catalog.genreById.get(index.cells[id].genreId)!.color } as CSSProperties}>{sessions[index.cells[id].session].name}</span>)}
        <small>고른 칸 {state.selection.length}개</small></p>
      {mode === 'mine' ? <ScoreExplain selection={state.selection} /> : <SelectionTable initial={state.selection} />}
    </Live> : <>
      <Live><p className={styles.liveLead}>아직 고른 칸이 없어 예시(<b>Jazz × 피아노·금관</b>)로 보여줍니다. 오른쪽 패널에서 구슬을 담으면 이 창이 <b>내 선택의 1위가 몇 점인지</b> 계산 과정으로 바뀝니다.</p></Live>
      <SelectionTable initial={defaultSelection(index)} />
    </>}
  </Layout>
}

function ScoringSummary() {
  const { catalog, index, state } = useModel()
  const ranked = useMemo(() => rankSubgenres(index, catalog, state.selection, state.genreVisits), [index, catalog, state.selection, state.genreVisits])
  if (!ranked.length) return <>구슬(장르 × 세션 칸)을 담으면 {catalog.subgenres.length}개 세부장르를 모두 채점해 높은 순으로 추천합니다.</>
  const top = ranked[0], b = breakdown(index, catalog, top.subgenreId, state.selection, state.genreVisits)
  const sub = catalog.subgenreById.get(top.subgenreId)!, genre = catalog.genreById.get(top.genreId)!
  return <>{state.selection.length}칸으로 {ranked.length}개 세부장르 채점. 1위 <b style={{ color: genre.color }}>{sub.name}</b> {Math.round(top.score * 100)}점 = ({CORE_WEIGHT}·{fixed(b.core)} + {SIZE_WEIGHT}·{fixed(b.size)}) × {fixed(b.focus)} × {fixed(b.explore)}</>
}

// ---------------------------------------------------------------- 02 algorithm: songs inside a subgenre

const chart = { width: 520, height: 170, pad: { left: 36, right: 14, top: 14, bottom: 30 } }
const chartX = (seconds: number) => chart.pad.left + Math.min(600, seconds) / 600 * (chart.width - chart.pad.left - chart.pad.right)
const chartY = (value: number) => chart.pad.top + (1 - value) * (chart.height - chart.pad.top - chart.pad.bottom)

function LengthChart({ marks = [], color }: { marks?: { duration: number; on?: boolean; label: string }[]; color?: string }) {
  const points = Array.from({ length: 121 }, (_, i) => i * 5).map(t => `${chartX(t).toFixed(1)},${chartY(lengthFit(t)).toFixed(1)}`).join(' ')
  const ticks: [number, string][] = [[60, '1:00'], [150, '2:30'], [300, '5:00'], [540, '9:00']]
  return <svg viewBox={`0 0 ${chart.width} ${chart.height}`} className={styles.lineChart} role="img" aria-label="곡 길이 적합도: 1분 이하 0, 2분 30초부터 5분까지 1, 9분 이상 0">
    {[0, .5, 1].map(v => <g key={v}><line x1={chart.pad.left} x2={chart.width - chart.pad.right} y1={chartY(v)} y2={chartY(v)} className={styles.grid} /><text x={chart.pad.left - 8} y={chartY(v) + 4} textAnchor="end">{v}</text></g>)}
    {ticks.map(([t, label]) => <text key={label} x={chartX(t)} y={chart.height - 8} textAnchor="middle">{label}</text>)}
    <polyline points={points} className={styles.line} />
    {marks.map((m, i) => <circle key={i} cx={chartX(m.duration)} cy={chartY(lengthFit(m.duration))} r={m.on ? 6 : 3.5}
      fill={m.on ? '#fff' : color ?? '#d9dcea'} opacity={m.on ? 1 : .7} stroke="#020205" strokeWidth={1.5}><title>{m.label}</title></circle>)}
  </svg>
}

function WeightStack({ idle }: { idle: boolean }) {
  const parts: [string, number, string][] = idle
    ? [['typical', IDLE_WEIGHTS.typical, '그 세부장르다운 편성인가'], ['length', IDLE_WEIGHTS.length, '듣기 좋은 길이인가']]
    : [['match', TRACK_WEIGHTS.match, '고른 칸과 곡의 세션이 맞는 정도 (F1)'], ['typical', TRACK_WEIGHTS.typical, '그 세부장르다운 편성인가'], ['length', TRACK_WEIGHTS.length, '듣기 좋은 길이인가']]
  return <>
    <div className={styles.stack}>{parts.map(([name, weight], i) => <span key={name} style={{ flexGrow: weight, opacity: 1 - i * .28 }}><b>{name}</b>{weight}</span>)}</div>
    <ul className={styles.legend}>{parts.map(([name, , text], i) => <li key={name}><i style={{ opacity: 1 - i * .28 }} /><b>{name}</b>{text}</li>)}</ul>
  </>
}

function PlaylistBody() {
  const { catalog, index, state } = useModel()
  const subgenreId = state.view.level === 'system' ? state.view.subgenreId : null
  const scored = useMemo(() => subgenreId ? scoredPlaylist(catalog, subgenreId, state.selection) : [], [catalog, subgenreId, state.selection])
  const idle = !state.selection.length
  const steps: [string, ReactNode, ReactNode][] = [
    ['① match', <>F1(prec, recall)</>, <>고른 칸 중 곡이 가진 세션의 비율(prec)과, 곡의 세션 중 고른 세션의 비율(recall). 다른 장르 행은 {CROSS_GENRE}만 인정.</>],
    ['② typical', <>mean<sub>s ∈ T</sub> q_S(s) / max q_S</>, <>곡의 편성이 그 세부장르에서 흔한 세션으로 이루어졌는가. T = 곡의 세션 집합.</>],
    ['③ length', <>1 (2:30–5:00), 선형 감소, 0</>, <>1:00 이하와 9:00 이상은 0, 그 사이는 직선으로 이어집니다.</>],
    ['④ 곡 점수', <>{TRACK_WEIGHTS.match}·match + {TRACK_WEIGHTS.typical}·typical + {TRACK_WEIGHTS.length}·length</>, <>칸을 안 골랐으면 {IDLE_WEIGHTS.typical}·typical + {IDLE_WEIGHTS.length}·length. 동점 방지용 해시 잡음 ≤ 0.008.</>],
    ['⑤ 순서', <>argmax [점수 − {ARTIST_PENALTY}·k<sub>artist</sub>]</>, <>k = 이미 목록에 들어간 같은 아티스트 곡 수. 매번 가장 큰 곡을 하나씩 뽑습니다.</>],
  ]
  const lede = <ol className={styles.steps}>{steps.map(([label, formula, text]) => <li key={label}>
    <span className={styles.stepLabel}>{label}</span><code>{formula}</code><p>{text}</p>
  </li>)}</ol>
  const title = <>세부장르 안에서는<br /><em>곡</em>마다 점수</>
  if (!subgenreId || !scored.length) {
    const penalty: [string, string, number, number, string][] = [
      ['A', '곡 1', .90, .90, '1'], ['A', '곡 2', .85, .85 - ARTIST_PENALTY, '3'], ['B', '곡 1', .80, .80, '2'],
    ]
    return <Layout title={title} lede={lede}>
      <Live><p className={styles.liveLead}>세부장르에 들어가면 그 플레이리스트의 실제 곡 점수(match·typical·length와 아티스트 감점)를 여기서 보여줍니다.</p></Live>
      <figure className={styles.panel}><figcaption>곡 점수 = {TRACK_WEIGHTS.match}·match + {TRACK_WEIGHTS.typical}·typical + {TRACK_WEIGHTS.length}·length</figcaption><WeightStack idle={false} /></figure>
      <div className={styles.twoUp}>
        <figure className={styles.panel}><figcaption>length: 2:30–5:00이면 1</figcaption><LengthChart /></figure>
        <figure className={styles.panel}>
          <figcaption>같은 아티스트는 한 곡마다 −{ARTIST_PENALTY}</figcaption>
          <table className={styles.table}>
            <thead><tr><th>곡</th><th>점수</th><th>감점 후</th><th>순서</th></tr></thead>
            <tbody>{penalty.map(([artist, song, score, after, order]) => <tr key={artist + song}><td>아티스트 {artist} · {song}</td><td>{score.toFixed(2)}</td><td>{after.toFixed(2)}</td><td>{order}</td></tr>)}</tbody>
          </table>
          <p className={styles.caption}>한 아티스트가 목록을 독차지하지 않도록, 두 번째 곡은 다른 곡보다 {ARTIST_PENALTY} 이상 잘 맞을 때만 앞에 섭니다.</p>
        </figure>
      </div>
    </Layout>
  }
  const subgenre = catalog.subgenreById.get(subgenreId)!, genre = catalog.genreById.get(subgenre.genreId)!
  const own = index.subgenreRates.get(subgenreId)!, top = Math.max(...own) || 1
  const seen = new Map<string, number>()
  const rows = scored.map((item, i) => {
    const k = seen.get(item.track.artist) ?? 0
    seen.set(item.track.artist, k + 1)
    const sessions = sessionsOf(index.trackMask.get(item.track.id) ?? 0)
    const typical = sessions.length ? sessions.reduce((sum, s) => sum + own[s] / top, 0) / sessions.length : 0
    return { ...item, order: i + 1, k, typical, length: lengthFit(item.track.duration) }
  })
  const selectedIndex = rows.findIndex(r => r.track.id === state.selectedTrackId)
  const shown = rows.slice(0, 8)
  if (selectedIndex >= 8) shown.push(rows[selectedIndex])
  const repeats = rows.filter(r => r.k > 0).length
  return <Layout title={title} lede={lede}>
    <Live note={`${subgenre.name} · ${scored.length}곡 · ${idle ? '칸을 고르지 않음' : `고른 칸 ${state.selection.length}개`}`}>
      <p className={styles.liveLead}><GenreChip genre={genre} /> <b>{subgenre.name}</b> 플레이리스트가 이 순서인 이유. {idle ? <>칸을 고르지 않아 <b>{IDLE_WEIGHTS.typical}·typical + {IDLE_WEIGHTS.length}·length</b>로 정렬합니다.</> : <>고른 칸과의 <b>match</b>가 가장 크게 작용합니다.</>}{repeats > 0 && <> 같은 아티스트의 두 번째 곡부터 −{ARTIST_PENALTY}씩 감점({repeats}곡).</>}</p>
      <WeightStack idle={idle} />
      <table className={styles.table} data-tracks>
        <thead><tr><th>#</th><th>곡</th>{!idle && <th>match</th>}<th>typical</th><th>length</th><th>곡 점수</th><th>감점</th><th>감점 후</th></tr></thead>
        <tbody>{shown.map(r => <tr key={r.track.id} aria-selected={r.track.id === state.selectedTrackId}>
          <td>{String(r.order).padStart(2, '0')}</td>
          <td><b>{r.track.title}</b><small>{r.track.artist} · {formatDuration(r.track.duration)}</small></td>
          {!idle && <td>{fixed(r.match)}</td>}
          <td>{fixed(r.typical)}</td>
          <td>{fixed(r.length)}</td>
          <td><span className={styles.meter}><i style={{ width: percent(r.score), background: genre.color }} /></span>{Math.round(r.score * 100)}</td>
          <td>{r.k ? `−${fixed(ARTIST_PENALTY * r.k)}` : '—'}</td>
          <td>{Math.round((r.score - ARTIST_PENALTY * r.k) * 100)}</td>
        </tr>)}</tbody>
      </table>
      {rows.length > shown.length && <p className={styles.caption}>상위 8곡{selectedIndex >= 8 && '과 선택한 곡'}만 표시 · 전체 {rows.length}곡</p>}
    </Live>
    <figure className={styles.panel}>
      <figcaption>length: 2:30–5:00이면 1 · 점 = {subgenre.name}의 곡{selectedIndex >= 0 && ', 흰 점 = 선택한 곡'}</figcaption>
      <LengthChart color={genre.color} marks={rows.map(r => ({ duration: r.track.duration, on: r.track.id === state.selectedTrackId, label: `${r.track.title} ${formatDuration(r.track.duration)}` }))} />
    </figure>
  </Layout>
}

function PlaylistSummary() {
  const { catalog, state } = useModel()
  const subgenre = state.view.level === 'system' ? catalog.subgenreById.get(state.view.subgenreId) : null
  const formula = state.selection.length ? `${TRACK_WEIGHTS.match}·match + ${TRACK_WEIGHTS.typical}·typical + ${TRACK_WEIGHTS.length}·length` : `${IDLE_WEIGHTS.typical}·typical + ${IDLE_WEIGHTS.length}·length`
  return <>{subgenre ? <><b>{subgenre.name}</b> {subgenre.trackIds.length}곡을</> : '세부장르 안의 곡을'} {formula}로 매기고, 같은 아티스트는 곡마다 −{ARTIST_PENALTY}씩 감점해 순서를 정합니다.</>
}

// ---------------------------------------------------------------- 03 system: genre colors

/** sRGB hex → CIELAB (D65). */
function lab(hex: string): [number, number, number] {
  const channel = (i: number) => {
    const c = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255
    return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4
  }
  const [r, g, b] = [channel(0), channel(1), channel(2)]
  const xyz = [(.4124 * r + .3576 * g + .1805 * b) / .95047, .2126 * r + .7152 * g + .0722 * b, (.0193 * r + .1192 * g + .9505 * b) / 1.08883]
  const f = (t: number) => t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116
  const [fx, fy, fz] = xyz.map(f)
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)]
}

type LabColor = { genre: Genre; lab: [number, number, number] }
const deltaE = (a: LabColor, b: LabColor) => Math.hypot(...a.lab.map((v, k) => v - b.lab[k]))

function useLabColors() {
  const { catalog } = useModel()
  return useMemo(() => catalog.genres.map(genre => ({ genre, lab: lab(genre.color) })), [catalog])
}

function nearestOf(colors: LabColor[], target: LabColor) {
  return colors.filter(c => c !== target).map(c => ({ c, d: deltaE(c, target) })).sort((a, b) => a.d - b.d)[0]
}

function ColorsBody() {
  const { state } = useModel()
  const colors = useLabColors()
  const [hover, setHover] = useState<string | null>(null)
  const nearestPair = useMemo(() => {
    let best = { a: colors[0], b: colors[1], d: Infinity }
    for (let i = 0; i < colors.length; i++) for (let j = i + 1; j < colors.length; j++) {
      const d = deltaE(colors[i], colors[j])
      if (d < best.d) best = { a: colors[i], b: colors[j], d }
    }
    return best
  }, [colors])
  const focusId = hover ?? viewGenreId(state)
  const focus = colors.find(c => c.genre.id === focusId) ?? null
  const near = focus ? nearestOf(colors, focus) : null
  const lightness = colors.map(c => c.lab[0])
  const size = 300, center = size / 2
  const reach = Math.max(10, ...colors.flatMap(c => [Math.abs(c.lab[1]), Math.abs(c.lab[2])])) * 1.15
  const scale = (size / 2 - 22) / reach
  const px = (c: LabColor) => [center + c.lab[1] * scale, center - c.lab[2] * scale]
  const rings = [10, 20, 30, 40].filter(r => r < reach)
  return <Layout title={<>{colors.length}개 장르색,<br /><em>I want hue</em>로 고르기</>} lede={<>
    <p><b>I want hue</b>는 색상·채도·명도 범위를 정하면, 그 안에서 <b>사람 눈에 서로 가장 멀리 떨어진 색</b>을 CIELAB 공간에서 골라 주는 도구입니다.</p>
    <ul>
      <li>검은 우주 위에서 별빛처럼 보이도록 <b>밝은 파스텔</b> 구간에서 {colors.length}색 생성</li>
      <li><code>genre_color.csv</code> 한 곳에 저장 → 스크립트가 카탈로그·추천 모델에 일괄 적용</li>
      <li>별·장르 칩·악기 구슬·추천 카드·방문 기록이 모두 같은 장르색</li>
    </ul>
  </>}>
    <Live>{focus && near
      ? <p className={styles.liveLead}><GenreChip genre={focus.genre} /> <code>{focus.genre.color.toUpperCase()}</code> · L* {focus.lab[0].toFixed(0)} a* {focus.lab[1].toFixed(0)} b* {focus.lab[2].toFixed(0)} · 가장 가까운 색은 <GenreChip genre={near.c.genre} /> (ΔE {near.d.toFixed(1)}){hover ? '' : ' · 지금 보고 있는 장르'}</p>
      : <p className={styles.liveLead}>장르에 들어가거나 오른쪽 색 목록에 마우스를 올리면 그 색의 위치와 가장 가까운 색을 표시합니다.</p>}</Live>
    <div className={styles.colorLayout}>
      <figure className={styles.panel}>
        <figcaption>CIELAB a*–b* 평면 위의 {colors.length}색</figcaption>
        <svg viewBox={`0 0 ${size} ${size}`} className={styles.labPlot} role="img" aria-label={`장르색 ${colors.length}개를 CIELAB a*, b* 평면에 찍은 산점도`}>
          <line x1={center} x2={center} y1={8} y2={size - 8} className={styles.grid} />
          <line x1={8} x2={size - 8} y1={center} y2={center} className={styles.grid} />
          {rings.map(r => <circle key={r} cx={center} cy={center} r={r * scale} className={styles.grid} fill="none" />)}
          <text x={size - 8} y={center - 6} textAnchor="end">+a* 빨강</text>
          <text x={8} y={center - 6}>−a* 초록</text>
          <text x={center + 6} y={16}>+b* 노랑</text>
          <text x={center + 6} y={size - 8}>−b* 파랑</text>
          {focus && near && <line x1={px(focus)[0]} y1={px(focus)[1]} x2={px(near.c)[0]} y2={px(near.c)[1]} stroke="#fff" strokeDasharray="3 3" opacity={.7} />}
          {colors.map(c => {
            const on = focus === c
            return <circle key={c.genre.id} cx={px(c)[0]} cy={px(c)[1]} r={on ? 11 : 8} fill={c.genre.color} stroke={on ? '#fff' : '#020205'} strokeWidth={2}
              opacity={focus && !on && near?.c !== c ? .45 : 1} onPointerEnter={() => setHover(c.genre.id)} onPointerLeave={() => setHover(null)}>
              <title>{`${c.genre.name} ${c.genre.color.toUpperCase()} · L* ${c.lab[0].toFixed(0)} a* ${c.lab[1].toFixed(0)} b* ${c.lab[2].toFixed(0)}`}</title>
            </circle>
          })}
        </svg>
        <p className={styles.caption}>원점에서 멀수록 채도가 높고, 방향이 색상입니다. 동심원 간격 10. 명도 L*는 {Math.min(...lightness).toFixed(0)}–{Math.max(...lightness).toFixed(0)}로 모두 밝은 쪽입니다.</p>
      </figure>
      <figure className={styles.panel}>
        <figcaption>장르별 대표색</figcaption>
        <ul className={styles.swatches} onPointerLeave={() => setHover(null)}>{colors.map(c => <li key={c.genre.id} data-on={focus === c || undefined} onPointerEnter={() => setHover(c.genre.id)}>
          <i style={{ background: c.genre.color }} />
          <span>{c.genre.name}</span>
          <code>{c.genre.color.toUpperCase()}</code>
        </li>)}</ul>
        <p className={styles.caption}>전체에서 가장 가까운 쌍: {nearestPair.a.genre.name} ↔ {nearestPair.b.genre.name} (ΔE {nearestPair.d.toFixed(1)}). 색만으로 구분하기 어려운 경우를 위해 이름·무늬를 함께 표시합니다.</p>
      </figure>
    </div>
  </Layout>
}

function ColorsSummary() {
  const { state } = useModel()
  const colors = useLabColors()
  const focus = colors.find(c => c.genre.id === viewGenreId(state))
  if (!focus) return <>{colors.length}개 장르색은 I want hue로 CIELAB 공간에서 서로 가장 멀리 떨어지게 고른 밝은 파스텔입니다.</>
  const near = nearestOf(colors, focus)
  return <><b style={{ color: focus.genre.color }}>{focus.genre.name}</b> {focus.genre.color.toUpperCase()} · 가장 가까운 장르색은 {near.c.genre.name}(ΔE {near.d.toFixed(1)}). I want hue로 서로 멀리 떨어지게 골랐습니다.</>
}

// ---------------------------------------------------------------- registry

export const topics: Record<LogicTopic, { section: string; crumb: string; title: string; Body: (props: { focus?: LogicFocus }) => ReactNode; Summary: (props: { focus?: LogicFocus }) => ReactNode }> = {
  data: { section: '01 데이터셋', crumb: 'MTG-Jamendo와 Jamendo API', title: '데이터셋과 음원', Body: DataBody, Summary: DataSummary },
  sessions: { section: '01 데이터셋', crumb: '악기 태그 → 세션', title: '악기를 세션으로', Body: SessionsBody, Summary: SessionsSummary },
  scoring: { section: '02 추천 알고리즘', crumb: '세부장르 점수', title: '세부장르 채점', Body: ScoringBody, Summary: ScoringSummary },
  playlist: { section: '02 추천 알고리즘', crumb: '세부장르 안의 곡 순서', title: '곡 순서', Body: PlaylistBody, Summary: PlaylistSummary },
  colors: { section: '03 시스템', crumb: '장르색: I want hue', title: '장르색', Body: ColorsBody, Summary: ColorsSummary },
}
