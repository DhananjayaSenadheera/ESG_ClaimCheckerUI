import { useEffect, useId, useMemo, useRef, useState, type RefObject } from 'react'
import { useNavigate } from 'react-router'
import { formatRulingDate } from '../api/dates'
import { deleteLabelCheck, startLabelCheck, type LabelAnswer, type LabelCheckView, type LabelClaim } from '../api/labels'
import { boxesOf, piecesOf, wordsAt } from './labelMarks'
import { forgetPicture } from './labelPicture'

const ANSWER = { SayItThisWay: { label: 'Say it this way', tone: 'warn' }, DontSayItYet: { label: 'Don’t say it yet', tone: 'bad' } } as const
const media = (query: string) => window.matchMedia?.(query).matches ?? false
const calm = () => media('(prefers-reduced-motion: reduce)')
const SOLD_IN = { Uk: 'the UK', Eu: 'the EU', Both: 'the UK and the EU' }
const toneOf = (c: LabelClaim) => ANSWER[c.answer]?.tone ?? 'bad'

/** A finished check: the label on the left, a card for each claim on the right, and lines that join them. */
type Props = { view: LabelCheckView; picture: string | null; editor: boolean; again: () => void; begin: () => AbortController; onDeleted: () => void }

export function LabelResult({ view, picture, editor, again, begin, onDeleted }: Props) {
  const { answer, text } = view
  return (
    <section className="label-result" aria-label="Result">
      <p className="form-hint">Checked for a label sold in {SOLD_IN[view.market]}.</p>
      {view.pageAddress && <p className="form-hint label-address">Page: {view.pageAddress}</p>}
      {view.textCut && <p className="label-warning">Only the first part of this page was read. Paste the rest as text to check it too.</p>}
      {answer && text !== null
        ? <Joined view={view} answer={answer} text={text} picture={picture} />
        : <Failed view={view} editor={editor} again={again} begin={begin} />}
      <p className="form-hint">This check is deleted on {formatRulingDate(view.deletedOn)}.</p>
      {editor && <Delete id={view.id} onDeleted={onDeleted} />}
    </section>
  )
}

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`

/** The words of a text are still here, so it can be tried again. A picture or a link's full address was never kept. */
function Failed({ view, editor, again, begin }: Pick<Props, 'view' | 'editor' | 'again' | 'begin'>) {
  const go = useNavigate()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function retry(text: string) {
    if (busy) return
    setBusy(true)
    const mine = begin()
    const res = await startLabelCheck({ text }, view.market, mine.signal)
    setBusy(false)
    if (mine.signal.aborted) return
    if (!res.ok) return setError(res.error)
    again()
    void go(`/label-check/${res.data.id}`)
  }
  return (
    <div className="label-failed">
      <p className="form-error" role="alert">{error ?? view.problem?.message ?? 'This check could not be finished.'}</p>
      {editor && (view.kind === 'Text' && view.text
        ? <button type="button" className="btn" aria-disabled={busy} onClick={() => void retry(view.text!)}>{busy ? 'Sending…' : 'Try again'}</button>
        : <p className="form-hint">To try again, send the {view.kind === 'Page' ? 'link' : view.kind === 'Picture' ? 'picture' : 'text'} above once more.</p>)}
    </div>
  )
}

function useMounted() {
  const mounted = useRef(true)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  return mounted
}

function Joined({ view, answer, text, picture }: { view: LabelCheckView; answer: LabelAnswer; text: string; picture: string | null }) {
  const [active, setActive] = useState<number | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const { claims } = answer
  /** Moves between a claim's number on the label and its card. */
  const jump = (to: 'card' | 'mark', claim: number) => {
    setActive(claim)
    const el = root.current?.querySelector<HTMLElement>(`[data-${to}="${claim}"]`)
    el?.focus({ preventScroll: true })
    el?.scrollIntoView?.({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' })
  }
  const number = (i: number) => (
    <button key={i} type="button" data-mark={i} className={`label-n tone-${toneOf(claims[i])}`} aria-label={`Claim ${i + 1}, go to its answer`} onClick={() => jump('card', i)}>{i + 1}</button>
  )
  const pieces = useMemo(() => piecesOf(text, claims), [text, claims])
  const boxes = useMemo(() => boxesOf(view.lines, claims), [view.lines, claims])
  const marked = new Set((picture ? boxes : pieces).flatMap((b) => b.starts))

  return (
    <div className="label-joined" ref={root}>
      {claims.length > 0 && <Lines root={root} claims={claims} />}
      <div className="label-pane" role="region" aria-label="The label" tabIndex={0} data-pane>
        {view.kind === 'Picture' && !picture && <p className="form-hint">We do not keep pictures, so here are the words we read on it.</p>}
        {view.kind === 'Page' && <p className="form-hint">These are the words we read on the page. If something is missing, paste it as text.</p>}
        {picture ? (
          <div className="label-picture">
            <img src={picture} alt="Your label" />
            {boxes.map((b, i) => (
              <span key={i} className={`label-box tone-${toneOf(claims[b.claims[0]])}${active !== null && b.claims.includes(active) ? ' active' : ''}`}
                style={{ left: `${b.box.left * 100}%`, top: `${b.box.top * 100}%`, width: `${b.box.width * 100}%`, height: `${b.box.height * 100}%` }}>
                {b.starts.length > 0 && <span className="label-ns">{b.starts.map(number)}</span>}
              </span>
            ))}
          </div>
        ) : (
          <p className="label-text" data-sheet>
            {pieces.map((p) => (
              <span key={p.at}>
                {p.starts.map(number)}
                {p.claims.length ? <mark data-last={/^\s*(\n|$)/.test(text.slice(p.at + p.text.length)) || undefined} className={`tone-${toneOf(claims[p.claims[0]])}${active !== null && p.claims.includes(active) ? ' active' : ''}`}>{p.text}</mark> : p.text}
              </span>
            ))}
          </p>
        )}
        {picture && <details className="label-words"><summary>The words we read on it</summary><p>{text}</p></details>}
      </div>
      <div className="label-answers">
        {claims.length === 0 && <div className="empty">We found no green claims in these words. That does not mean that the label follows the rules.</div>}
        <ol>
          {claims.map((c, i) => (
            <li key={i} data-card={i} tabIndex={-1} className={`card label-card tone-${toneOf(c)}${active === i ? ' active' : ''}`}>
              <ClaimCard claim={c} n={i + 1} text={text} onBack={marked.has(i) ? () => jump('mark', i) : null} />
            </li>
          ))}
        </ol>
        <Rest answer={answer} />
      </div>
    </div>
  )
}

function ClaimCard({ claim, n, text, onBack }: { claim: LabelClaim; n: number; text: string; onBack: (() => void) | null }) {
  const about = ANSWER[claim.answer] ?? ANSWER.DontSayItYet
  return (
    <>
      <div className="label-card-head">
        {onBack
          ? <button type="button" className={`label-n tone-${about.tone}`} aria-label={`Claim ${n}, show it on the label`} onClick={onBack}>{n}</button>
          : <span className={`label-n tone-${about.tone}`}>{n}</span>}
        <h2>“{wordsAt(text, claim.places[0]) || wordsAt(text, claim.sentence)}”</h2>
        <span className={`pill tone-${about.tone}`}>{about.label}</span>
      </div>
      {claim.reasons.map((r) => (
        <div key={`${r.code} ${r.reason}`} className="label-reason">
          <p><strong>{r.title}.</strong> {r.reason || r.why}</p>
          {r.reason && r.why && <p className="form-hint">{r.why}</p>}
          {r.risky && r.saferWording && <div className="label-safer"><span>Safer wording: <strong>{r.saferWording}</strong></span><Copy words={r.saferWording} /></div>}
          {r.sources.length > 0 && (
            <p className="form-hint">Based on: {r.sources.map((s, i) => (
              <span key={i}>{i > 0 && ', '}{s.url.startsWith('https://') ? <a className="link" href={s.url} target="_blank" rel="noopener noreferrer">{s.title}</a> : s.title}{s.place && `, ${s.place}`}</span>
            ))}</p>
          )}
        </div>
      ))}
      {claim.reasons.length === 0 && <p className="label-reason">This is a promise about the environment, so you need proof before you print it.</p>}
      {claim.proof && <p className="label-proof"><strong>Proof you need:</strong> {claim.proof}</p>}
    </>
  )
}

function Copy({ words }: { words: string }) {
  const [said, setSaid] = useState('Copy')
  const copy = () => navigator.clipboard.writeText(words).then(() => setSaid('Copied'), () => setSaid('Not copied'))
  return <button type="button" className="btn small" aria-live="polite" onClick={() => void Promise.resolve().then(copy).catch(() => setSaid('Not copied'))}>{said}</button>
}

/** What has no answer of its own, and how far the answers can be trusted. */
function Rest({ answer }: { answer: LabelAnswer }) {
  return (
    <>
      {answer.notSure.length > 0 && (
        <div className="card label-unsure">
          <h2>Not sure</h2>
          <p className="form-hint">We read the picture twice and got different words here. Look at the label yourself, or paste these words as text.</p>
          <ul>{answer.notSure.map((u, i) => <li key={i}>“{u.words}”</li>)}</ul>
        </div>
      )}
      {answer.notListed > 0 && <p className="label-warning">{count(answer.notListed, 'more claim')} did not fit in this list. Check the label in smaller parts.</p>}
      {answer.leftOut > 0 && <p className="form-hint">{count(answer.leftOut, 'possible claim')} left out, because the words are not on the label exactly.</p>}
      {!answer.expertChecked && <p className="label-warning">These rules have not yet been checked by an expert.</p>}
      <p className="form-hint">{answer.note} The rules were last checked on {formatRulingDate(answer.rulesCheckedOn)}.</p>
    </>
  )
}

function Delete({ id, onDeleted }: { id: string; onDeleted: () => void }) {
  const mounted = useMounted()
  const first = useRef<HTMLButtonElement>(null)
  const asked = useRef(false)
  const [step, setStep] = useState<'no' | 'sure' | 'busy'>('no')
  const [error, setError] = useState<string | null>(null)
  // The pressed button is gone after each step, so the keyboard goes to the safe one in its place.
  useEffect(() => { if (asked.current && step !== 'busy') first.current?.focus() }, [step])
  async function remove() {
    setStep('busy')
    const res = await deleteLabelCheck(id)
    if (res.ok || res.status === 404) forgetPicture(id)
    if (!mounted.current) return
    if (!res.ok && res.status !== 404) { setError(res.error); return setStep('no') }
    onDeleted()
  }
  return (
    <div className="label-delete">
      {step === 'no'
        ? <button ref={first} type="button" className="btn small" onClick={() => { asked.current = true; setError(null); setStep('sure') }}>Delete this check</button>
        : <><span id="label-delete-ask">Delete it for everyone in your workspace?</span><button type="button" className="btn small" aria-describedby="label-delete-ask" disabled={step === 'busy'} onClick={() => void remove()}>Yes, delete</button><button ref={first} type="button" className="btn small" aria-describedby="label-delete-ask" disabled={step === 'busy'} onClick={() => setStep('no')}>Keep it</button></>}
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
  )
}

const MOST_LINES = 20

/** The lines from each number on the label to its card. Decoration: without them the numbers still join the two. */
function Lines({ root, claims }: { root: RefObject<HTMLDivElement | null>; claims: LabelClaim[] }) {
  const [paths, setPaths] = useState<Line[]>([])
  const [still, setStill] = useState(false)
  // Kept here and not in the line, which goes away while its number is scrolled out of sight.
  const [drawn, setDrawn] = useState<ReadonlySet<number>>(new Set())
  const stop = () => { setStill(!still); setDrawn(new Set(claims.keys())) }
  // Not a layout effect: those of a child run before its parent's ref is set.
  useEffect(() => {
    const el = root.current
    if (!el || typeof ResizeObserver === 'undefined') return
    let frame = 0
    const measure = () => {
      frame = 0
      try {
        setPaths(linesIn(el, claims.length))
      } catch {
        setPaths([])
      }
    }
    const later = () => { if (!media('(max-width: 900px)')) frame ||= requestAnimationFrame(measure) } // the style sheet hides the lines there
    const sizes = new ResizeObserver(later)
    el.querySelectorAll('[data-pane], [data-card], img').forEach((x) => sizes.observe(x))
    sizes.observe(el)
    window.addEventListener('scroll', later, { capture: true, passive: true }) // the page's scrolling and the pane's
    later()
    return () => { cancelAnimationFrame(frame); sizes.disconnect(); window.removeEventListener('scroll', later, { capture: true }) }
  }, [root, claims])
  return (
    <>
      <svg className={`label-lines${still ? ' still' : ''}`} aria-hidden="true">
        {paths.map((p) => <FlowLine key={p.claim} line={p} tone={toneOf(claims[p.claim])} covered={!still && !calm() && !drawn.has(p.claim)} onDrawn={() => setDrawn((d) => new Set(d).add(p.claim))} />)}
      </svg>
      {/* Anything that keeps moving must be stoppable by the person. */}
      <button type="button" className="btn small label-still" onClick={stop}>{still ? 'Move the lines' : 'Stop the lines'}</button>
    </>
  )
}

type Line = { claim: number; d: string; tip: [x: number, y: number] }

/** Dots that flow from the label to the answer, with an arrow head there. The first time, a mask uncovers them in that direction. */
function FlowLine({ line: { claim, d, tip: [x, y] }, tone, covered, onDrawn }: { line: Line; tone: string; covered: boolean; onDrawn: () => void }) {
  const id = useId()
  return (
    <g className={`tone-${tone}`} mask={covered ? `url(#${id})` : undefined}>
      {covered && (
        <mask id={id} maskUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%">
          <path className="label-draw" d={`${d} H ${x}`} pathLength={1} style={{ animationDelay: `${Math.min(0.15 * claim, 0.6)}s` }} onAnimationEnd={onDrawn} />
        </mask>
      )}
      <path className="label-flow" d={d} />
      <path className="label-tip" d={`M ${x - TIP} ${y - 5} L ${x} ${y} L ${x - TIP} ${y + 5} Z`} />
    </g>
  )
}
const TIP = 9

/**
 * Only for numbers that can be seen, and cards at most one screen away: a long label scrolls in its own pane. On a text, a line starts after the claim's
 * words when nothing follows them, else at the edge of the sheet, and bends only outside it, so it never strikes through words.
 */
function linesIn(el: HTMLElement, claims: number) {
  const all = el.getBoundingClientRect()
  const pane = el.querySelector('[data-pane]')!.getBoundingClientRect()
  const sheet = el.querySelector('[data-sheet]')?.getBoundingClientRect()
  const found: Line[] = []
  for (let i = 0; i < claims && found.length < MOST_LINES; i++) {
    const number = el.querySelector(`[data-mark="${i}"]`)
    const words = sheet && [...(number?.parentElement?.querySelector('mark[data-last]')?.getClientRects() ?? [])].at(-1)
    const mark = words || number?.getBoundingClientRect()
    const card = el.querySelector(`[data-card="${i}"]`)?.getBoundingClientRect()
    if (!mark || !card || mark.top < pane.top || mark.bottom > pane.bottom) continue
    if (card.bottom < -window.innerHeight || card.top > 2 * window.innerHeight) continue // its card is far away: a line to it says nothing
    const [x0, x1, y1, x2, y2] = [(sheet && !words ? sheet.right : mark.right) - all.left, (sheet ?? mark).right - all.left, (mark.top + mark.bottom) / 2 - all.top, card.left - all.left - 2, card.top - all.top + 28]
    const end = x2 - TIP // the curve arrives level, so the arrow head always points straight at the card
    const bend = (end - x1) / 2
    found.push({ claim: i, d: `M ${x0} ${y1} H ${x1} C ${x1 + bend} ${y1} ${end - bend} ${y2} ${end} ${y2}`, tip: [x2, y2] })
  }
  return found
}
