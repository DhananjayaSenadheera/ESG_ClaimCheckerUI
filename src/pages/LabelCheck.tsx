import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router'
import { canEdit } from '../api/companies'
import { checkWording, getLabelCheck, MAX_TEXT, startLabelCheck, type LabelCheckView, type LabelInput, type Market, type WordingAnswer } from '../api/labels'
import { useSession } from '../auth/session'
import { FilePicker } from '../components/FilePicker'
import { Loading } from '../components/Loading'
import { Select } from '../components/Select'
import { useFileDrop } from '../components/useFileDrop'
import { droppedPicture, keepPicture, PICTURE_TYPES, pictureOf, preparePicture } from './labelPicture'
import { LabelResult } from './LabelResult'
import { SignInAgain } from './SignInAgain'

const KINDS = [{ kind: 'text', label: 'Paste text' }, { kind: 'url', label: 'Page link' }, { kind: 'picture', label: 'Label picture' }] as const
type Kind = (typeof KINDS)[number]['kind']
const MARKETS = [{ value: 'Both', label: 'UK and EU' }, { value: 'Uk', label: 'UK' }, { value: 'Eu', label: 'EU' }]

/** Checks the green claims on one label: its words, a product page or a picture. The answer has its own address. */
export function LabelCheck() {
  const { id } = useParams()
  const { session } = useSession()
  const editor = session.state === 'signed-in' && canEdit(session.me.roles)
  const [round, setRound] = useState(0)
  const [deleted, setDeleted] = useState<string | null>(null)
  if (id && deleted && id !== deleted) setDeleted(null) // another check is open now
  const heading = useRef<HTMLHeadingElement>(null)
  const go = useNavigate()
  const keepSending = useRef(false) // deleting an old check must not stop a new one on its way
  const open = useRef<string | undefined>(undefined)
  useEffect(() => { open.current = id; return () => { open.current = undefined } }, [id])
  // A slow delete can end after the person went elsewhere, or came back to the same check: only the page of a deleted check is left.
  const onDeleted = (gone: string) => {
    if (open.current !== gone) return
    keepSending.current = true
    setDeleted(gone)
    void go('/label-check')
    heading.current?.focus()
  }
  // One sending at a time, from the form or from Try again: the newer one wins, so an older answer never moves the person.
  const sending = useRef<AbortController | null>(null)
  const begin = () => { sending.current?.abort(); return (sending.current = new AbortController()) }
  useEffect(() => () => {
    if (!keepSending.current) sending.current?.abort()
    keepSending.current = false
  }, [id])
  const again = () => { setDeleted(null); setRound((r) => r + 1) }
  // The pressed button goes away, so the keyboard needs another place.
  const lookAgain = () => { again(); heading.current?.focus() }
  return (
    <>
      <h1 className="title" ref={heading} tabIndex={-1}>Label check</h1>
      {editor && <p className="lead">Paste the words, add a product page link, or drop in a picture of your label. Every green claim gets a clear answer.</p>}
      {editor ? <LabelForm id={id} begin={begin} onSent={again} /> : <div className="empty">Only analysts and admins can check labels. You can read a check that someone shares with you.</div>}
      <p role="status" className="label-deleted">{deleted && !id && 'The check was deleted.'}</p>
      {id && <OneCheck key={`${id} ${round}`} id={id} editor={editor} again={lookAgain} begin={begin} onDeleted={onDeleted} />}
    </>
  )
}

/** The person opened another check or tried one again, so the answer to this sending must not move them. */
const STOPPED = 'Sending stopped because you opened a check or tried one again. Send the label again if you still need it.'

function LabelForm({ id, begin, onSent }: { id?: string; begin: () => AbortController; onSent: () => void }) {
  const go = useNavigate()
  const [kind, setKind] = useState<Kind>('text')
  const [market, setMarket] = useState<Market>('Both')
  const [text, setText] = useState('')
  const [url, setUrl] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [ended, setEnded] = useState(false)
  const form = useRef<HTMLFormElement>(null)
  const picker = useRef<HTMLInputElement>(null)
  const [drops, setDrops] = useState(0)
  const [picks, setPicks] = useState(0) // so that a second picture of the same name is announced too
  // The field that had the keyboard may be gone after a drop.
  useEffect(() => { if (drops) picker.current?.focus() }, [drops])

  function choose(picture: File | null) {
    setFile(picture)
    setPicks((n) => n + 1)
    setError(null)
    setEnded(false)
  }

  const over = useFileDrop(form, (data) => {
    try {
      const picture = droppedPicture(data)
      setKind('picture')
      choose(picture)
      setDrops((n) => n + 1)
    } catch (problem) {
      setEnded(false)
      setError((problem as Error).message)
    }
  }, busy)

  async function send(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setEnded(false)
    const missing = kind === 'text' ? (!text.trim() && 'Enter the words on the label.') || (text.length > MAX_TEXT && `This text is too long: ${text.length.toLocaleString('en-GB')} characters. Send at most ${MAX_TEXT.toLocaleString('en-GB')} at a time.`) : kind === 'url' ? !url.trim() && 'Enter the link of a product page.' : !file && 'Choose a picture of the label.'
    if (missing) return setError(missing)
    const mine = begin()
    setBusy(true)
    setError(null)
    try {
      const input: LabelInput = kind === 'text' ? { text } : kind === 'url' ? { url: url.trim() } : { picture: await preparePicture(file!) }
      const res = await startLabelCheck(input, market, mine.signal)
      if (mine.signal.aborted) return setError(STOPPED)
      if (!res.ok) { setEnded(res.status === 401); return setError(res.error) }
      if ('picture' in input) keepPicture(res.data.id, input.picture)
      onSent()
      void go(`/label-check/${res.data.id}`, { replace: res.data.id === id })
    } catch (problem) {
      setError(mine.signal.aborted ? STOPPED : problem instanceof Error ? problem.message : 'Something went wrong. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form ref={form} className="card label-form" aria-label="Check a label" onSubmit={(e) => void send(e)} noValidate>
      <div className="label-kinds" role="group" aria-label="What do you have?">
        {KINDS.map((k) => (
          <button key={k.kind} type="button" className={`btn${kind === k.kind ? ' on' : ''}`} aria-pressed={kind === k.kind} disabled={busy}
            onClick={() => { if (kind === k.kind) return; setKind(k.kind); setFile(null); setError(null) }}>{k.label}</button>
        ))}
      </div>
      {kind === 'text' && (
        <>
          <label className="field">Words on the label
            <textarea rows={5} value={text} disabled={busy} onChange={(e) => setText(e.target.value)} placeholder="For example: Our eco-friendly T-shirt, made with 60% recycled cotton." />
          </label>
          <InstantWording text={text} />
        </>
      )}
      {kind === 'url' && <label className="field">Link of the product page<input type="url" inputMode="url" value={url} disabled={busy} onChange={(e) => setUrl(e.target.value)} placeholder="https://" /></label>}
      {kind === 'picture' && (
        <div className="drop-area">
          <FilePicker ref={picker} label="Picture of the label" accept={PICTURE_TYPES.join()} button="Choose picture" chosen={file?.name ?? null} onPick={choose} disabled={busy} />
          <p className="form-hint drop-hint">Or drag a picture from your computer and drop it here. PNG, JPEG or WebP, up to 25 MB.</p>
        </div>
      )}
      <p className="sr-only" role="status">{file && <span key={picks}>{`Picture chosen: ${file.name}`}</span>}</p>
      {over && <div className="drop-over" aria-hidden="true">Drop the picture here</div>}
      <div className="label-send">
        <div className="field"><span id="label-market">Sold in</span><Select labelledBy="label-market" value={market} options={MARKETS} onChange={(v) => setMarket(v as Market)} disabled={busy} /></div>
        <button type="submit" className="btn primary" aria-disabled={busy}>{busy ? 'Sending…' : 'Check this label'}</button>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      {error && ended && <SignInAgain />}
    </form>
  )
}

/** Looks at the wording while the person types. It knows risky words only, so it never says that a text is fine. */
function InstantWording({ text }: { text: string }) {
  const [seen, setSeen] = useState<{ text: string; answer: WordingAnswer } | null>(null)
  useEffect(() => {
    if (!text.trim() || text.length > MAX_TEXT) return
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
          <p className="form-hint">{answer.note}{!answer.expertChecked && ' These rules have not yet been checked by an expert.'}</p>
        </>
      )}
    </div>
  )
}

const EVERY = 2000
const LONGEST = 10 * 60_000

type Seen = { view: LabelCheckView | null; stopped: string | null; ended?: boolean }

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
        if (res.status === 401) return setSeen((s) => ({ ...s, stopped: res.error, ended: true }))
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

type One = { id: string; editor: boolean; again: () => void; begin: () => AbortController; onDeleted: (id: string) => void }

function OneCheck({ id, editor, again, begin, onDeleted }: One) {
  const seen = useLabelCheck(id)
  const { view } = seen
  const n = view?.state === 'Done' ? view.answer?.claims.length : undefined
  const partial = view?.textCut || view?.answer?.notListed || view?.answer?.notSure.length || view?.answer?.leftOut
  // One region that is there from the start: screen readers often miss one that arrives together with its words.
  const said = !view || seen.stopped ? '' : n !== undefined ? `The check is done. ${n} ${n === 1 ? 'claim' : 'claims'} listed.${partial ? ' Not everything could be checked: read the notes with the result.' : ''}` : view.state === 'Failed' ? 'The check could not be finished.' : waiting(view.state)
  return <><p className="sr-only" role="status">{said}</p><CheckBody {...seen} id={id} editor={editor} again={again} begin={begin} onDeleted={onDeleted} /></>
}

const waiting = (state: LabelCheckView['state']) => (state === 'Queued' ? 'Waiting for its turn…' : 'Reading the label and checking each claim…')

function CheckBody({ view, stopped, ended, id, editor, again, begin, onDeleted }: One & Seen) {
  if (stopped) return <div className="empty" role="alert"><p>{stopped}</p>{ended && <SignInAgain />}<button type="button" className="btn" onClick={again}>Look again</button></div>
  if (!view) return <Loading label="Opening the check" />
  if (view.state === 'Queued' || view.state === 'Running') {
    return (
      <section className="card label-wait" aria-label="Progress">
        <p aria-hidden="true">{waiting(view.state)}</p>
        <p className="form-hint">This often takes less than a minute. You can leave this page and come back to its address.</p>
      </section>
    )
  }
  return <LabelResult view={view} picture={pictureOf(id)} editor={editor} again={again} begin={begin} onDeleted={onDeleted} />
}
