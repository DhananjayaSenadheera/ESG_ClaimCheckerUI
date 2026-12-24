import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router'
import { canEdit } from '../api/companies'
import { checkWording, getLabelCheck, MAX_TEXT, startLabelCheck, type LabelCheckView, type LabelInput, type Market, type WordingAnswer } from '../api/labels'
import { useSession } from '../auth/session'
import { FilePicker } from '../components/FilePicker'
import { Loading } from '../components/Loading'
import { Select } from '../components/Select'
import { keepPicture, pictureOf, preparePicture } from './labelPicture'
import { LabelResult } from './LabelResult'

const KINDS = [{ kind: 'text', label: 'Paste text' }, { kind: 'url', label: 'Page link' }, { kind: 'picture', label: 'Label picture' }] as const
type Kind = (typeof KINDS)[number]['kind']
const MARKETS = [{ value: 'Both', label: 'UK and EU' }, { value: 'Uk', label: 'UK' }, { value: 'Eu', label: 'EU' }]

/** Checks the green claims on one label: its words, a product page or a picture. The answer has its own address. */
export function LabelCheck() {
  const { id } = useParams()
  const { session } = useSession()
  const editor = session.state === 'signed-in' && canEdit(session.me.roles)
  const [round, setRound] = useState(0)
  return (
    <>
      <h1 className="title">Label check</h1>
      <p className="lead">Paste the words, add a product page link, or upload your label. Every green claim gets a clear answer.</p>
      {editor ? <LabelForm onSent={() => setRound((r) => r + 1)} /> : <div className="empty">Only analysts and admins can check labels. You can read a check that someone shares with you.</div>}
      {id && <OneCheck key={`${id} ${round}`} id={id} editor={editor} again={() => setRound((r) => r + 1)} />}
    </>
  )
}

function LabelForm({ onSent }: { onSent: () => void }) {
  const go = useNavigate()
  const [kind, setKind] = useState<Kind>('text')
  const [market, setMarket] = useState<Market>('Both')
  const [text, setText] = useState('')
  const [url, setUrl] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const running = useRef<AbortController | null>(null)
  useEffect(() => () => running.current?.abort(), [])

  async function send(e: FormEvent) {
    e.preventDefault()
    if (running.current) return
    const missing = kind === 'text' ? !text.trim() && 'Enter the words on the label.' : kind === 'url' ? !url.trim() && 'Enter the link of a product page.' : !file && 'Choose a picture of the label.'
    if (missing) return setError(missing)
    const mine = (running.current = new AbortController())
    setBusy(true)
    setError(null)
    try {
      const input: LabelInput = kind === 'text' ? { text } : kind === 'url' ? { url: url.trim() } : { picture: await preparePicture(file!) }
      const res = await startLabelCheck(input, market, mine.signal)
      if (mine.signal.aborted) return
      if (!res.ok) return setError(res.error)
      if ('picture' in input) keepPicture(res.data.id, input.picture)
      onSent()
      void go(`/label-check/${res.data.id}`)
    } catch (problem) {
      if (!mine.signal.aborted) setError(problem instanceof Error ? problem.message : 'Something went wrong. Try again.')
    } finally {
      running.current = null
      if (!mine.signal.aborted) setBusy(false)
    }
  }

  return (
    <form className="card label-form" aria-label="Check a label" onSubmit={(e) => void send(e)} noValidate>
      <div className="label-kinds" role="group" aria-label="What do you have?">
        {KINDS.map((k) => (
          <button key={k.kind} type="button" className={`btn${kind === k.kind ? ' on' : ''}`} aria-pressed={kind === k.kind} disabled={busy}
            onClick={() => { setKind(k.kind); setFile(null); setError(null) }}>{k.label}</button>
        ))}
      </div>
      {kind === 'text' && (
        <>
          <label className="field">Words on the label
            <textarea rows={5} maxLength={MAX_TEXT} value={text} disabled={busy} onChange={(e) => setText(e.target.value)} placeholder="For example: Our eco-friendly T-shirt, made with 60% recycled cotton." />
          </label>
          <InstantWording text={text} />
        </>
      )}
      {kind === 'url' && <label className="field">Link of the product page<input type="url" inputMode="url" value={url} disabled={busy} onChange={(e) => setUrl(e.target.value)} placeholder="https://" /></label>}
      {kind === 'picture' && <FilePicker label="Picture of the label" accept="image/png,image/jpeg,image/webp" button="Choose picture" onPick={setFile} disabled={busy} />}
      <div className="label-send">
        <div className="field"><span id="label-market">Sold in</span><Select labelledBy="label-market" value={market} options={MARKETS} onChange={(v) => setMarket(v as Market)} disabled={busy} /></div>
        <button type="submit" className="btn primary" disabled={busy}>{busy ? 'Sending…' : 'Check this label'}</button>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
    </form>
  )
}

/** Looks at the wording while the person types. It knows risky words only, so it never says that a text is fine. */
function InstantWording({ text }: { text: string }) {
  const [seen, setSeen] = useState<{ text: string; answer: WordingAnswer } | null>(null)
  useEffect(() => {
    if (!text.trim()) return
    const mine = new AbortController()
    const timer = setTimeout(async () => {
      const res = await checkWording(text, mine.signal)
      // Help on the side: when it fails, the full check still works and says what is wrong.
      if (!mine.signal.aborted) setSeen(res.ok ? { text, answer: res.data } : null)
    }, 400)
    return () => { clearTimeout(timer); mine.abort() }
  }, [text])

  const answer = text.trim() && seen?.text === text ? seen.answer : null
  const list = (rules: WordingAnswer['risky']) => rules.map((r) => r.title).join(', ')
  return (
    <div className="label-instant" role="status">
      {answer && (
        <>
          <p><span className={`pill ${answer.risky.length ? 'tone-warn' : ''}`}>{answer.risky.length ? 'Risky words found' : 'No risky words found'}</span> {list(answer.risky)}</p>
          {answer.needsProof.length > 0 && <p className="form-hint">Needs proof: {list(answer.needsProof)}</p>}
          <p className="form-hint">{answer.note}</p>
        </>
      )}
    </div>
  )
}

const EVERY = 2000
const LONGEST = 10 * 60_000

type Seen = { view: LabelCheckView | null; stopped: string | null }

/** Asks for one check until it has ended, one request at a time. */
function useLabelCheck(id: string): Seen {
  const [seen, setSeen] = useState<Seen>({ view: null, stopped: null })
  useEffect(() => {
    const mine = new AbortController()
    const until = Date.now() + LONGEST
    let timer: ReturnType<typeof setTimeout> | undefined
    let missed = 0
    async function ask() {
      const res = await getLabelCheck(id, mine.signal)
      if (mine.signal.aborted) return
      const stop = (stopped: string) => setSeen((s) => ({ ...s, stopped }))
      if (res.ok) {
        missed = 0
        setSeen({ view: res.data, stopped: null })
        if (res.data.state === 'Done' || res.data.state === 'Failed') return
        if (Date.now() > until) return stop('This is taking longer than it should. The check goes on without this page.')
      } else {
        if (res.status === 404) return stop('This check does not exist, or it was deleted.')
        if (res.status !== 0 && res.status !== 429 && res.status < 500) return stop(res.error)
        if (++missed === 3) return stop(res.status === 0 ? 'We lost the connection.' : res.error)
      }
      timer = setTimeout(() => void ask(), !res.ok && res.status === 429 ? 10_000 : EVERY)
    }
    void ask()
    return () => { clearTimeout(timer); mine.abort() }
  }, [id])
  return seen
}

function OneCheck({ id, editor, again }: { id: string; editor: boolean; again: () => void }) {
  const { view, stopped } = useLabelCheck(id)
  if (stopped) return <div className="empty" role="alert"><p>{stopped}</p><button type="button" className="btn" onClick={again}>Look again</button></div>
  if (!view) return <Loading label="Opening the check" />
  if (view.state === 'Queued' || view.state === 'Running') {
    return (
      <section className="card label-wait" aria-label="Progress">
        <p role="status">{view.state === 'Queued' ? 'Waiting for its turn…' : 'Reading the label and checking each claim…'}</p>
        <p className="form-hint">This often takes less than a minute. You can leave this page and come back to its address.</p>
      </section>
    )
  }
  return <LabelResult view={view} picture={pictureOf(id)} editor={editor} />
}
