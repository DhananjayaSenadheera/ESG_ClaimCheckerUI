import { useEffect, useMemo, useRef, useState } from 'react'
import { useLoad } from '../api/companies'
import { addProof, checkAnswer, esgUrl, saveAnswers, uploadAnswers, type Answer, type AnswerInput, type CompanyForm, type ProofFile, type Question } from '../api/companyEsg'
import { DataTable } from '../components/DataTable'
import { FilePicker } from '../components/FilePicker'
import { Loading } from '../components/Loading'
import { Select, type Option } from '../components/Select'

type Draft = { value: string; certainty: string; source: string; fileId: string }

const NONE: Option = { value: '', label: 'No answer' }
const CHOICES: Partial<Record<Question['kind'], Option[]>> = {
  YesNo: [NONE, { value: '1', label: 'Yes' }, { value: '0.5', label: 'Partly' }, { value: '0', label: 'No' }],
  Assurance: [NONE, { value: '2', label: 'Yes, reasonable assurance' }, { value: '1', label: 'Yes, limited assurance' }, { value: '0', label: 'No' }],
}

const THIS_YEAR = new Date().getFullYear()
const blank: Draft = { value: '', certainty: '', source: '', fileId: '' }
const saved = (a?: Answer): Draft => (a ? { value: String(a.value), certainty: a.certainty, source: a.source ?? '', fileId: a.fileId ?? '' } : blank)
const same = (a: Draft, b: Draft) => a.value.trim() === b.value.trim() && (a.value.trim() === '' || (a.certainty === b.certainty && a.source.trim() === b.source.trim() && a.fileId === b.fileId))
/** "1,234.5" and "40%" as numbers; null when it is not a number. A comma is taken only where thousands are marked. */
const number = (s: string) => {
  const t = s.trim().replace(/\s*%$/, '')
  return /^-?(\d+|\d{1,3}(,\d{3})+)(\.\d+)?$/.test(t) ? Number(t.replace(/,/g, '')) : null
}

type Props = { companyId: string; form: CompanyForm; years: number[]; editor: boolean; reviewer: boolean; onSaved: () => void }

/** The company's data for one year: a table of questions per topic with the proof and a second person's check, and a spreadsheet file out and in. */
export function CompanyAnswers(props: Props) {
  const [year, setYear] = useState(props.years[0] ?? THIS_YEAR - 1)
  const [topic, setTopic] = useState(props.form.topics[0].key)
  // A fresh start for each year, so one year's answers are never shown or saved under another.
  return <YearAnswers key={year} {...props} year={year} setYear={setYear} topic={topic} setTopic={setTopic} />
}

function YearAnswers({ companyId, form, years, editor, reviewer, onSaved, year, setYear, topic, setTopic }: Props & { year: number; setYear: (y: number) => void; topic: string; setTopic: (t: string) => void }) {
  const [load, reload] = useLoad<Answer[]>(`${esgUrl(companyId)}/answers?year=${year}`)
  const [files, reloadFiles] = useLoad<ProofFile[]>(`${esgUrl(companyId)}/files`)
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const [busy, setBusy] = useState(false)
  const [problems, setProblems] = useState<string[]>([])
  const [done, setDone] = useState<string | null>(null)

  const stored = useMemo(() => Object.fromEntries((load.state === 'ready' ? load.data : []).map((a) => [a.key, a])), [load])
  const questions = form.topics.flatMap((t) => t.groups.flatMap((g) => g.questions))
  const changed = Object.entries(drafts).filter(([k, d]) => !same(d, saved(stored[k]))).map(([k]) => k)

  // Leaving with unsaved answers would lose them, so the browser asks first.
  const unsaved = changed.length > 0
  useEffect(() => {
    if (!unsaved) return
    const ask = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [unsaved])

  const edit = (q: Question, part: Partial<Draft>) => {
    setDone(null)
    setDrafts((all) => {
      const next = { ...(all[q.key] ?? saved(stored[q.key])), ...part }
      // A new answer starts as the least certain kind, so nobody claims proof by accident.
      if (next.value && !next.certainty) next.certainty = form.sureness[form.sureness.length - 1].value
      return { ...all, [q.key]: next }
    })
  }

  async function save() {
    const answers: AnswerInput[] = []
    const bad: string[] = []
    for (const key of changed) {
      const q = questions.find((x) => x.key === key)!
      const d = drafts[key]
      const value = d.value.trim() === '' ? null : number(d.value)
      if (value === null && d.value.trim() !== '') bad.push(`${q.text}: “${d.value}” is not a number.`)
      answers.push({ key, value, certainty: value === null ? null : d.certainty, source: value === null ? null : d.source.trim() || null, fileId: value === null ? null : d.fileId || null })
    }
    setProblems(bad); setDone(null)
    if (bad.length > 0) return
    setBusy(true)
    const res = await saveAnswers(companyId, year, answers)
    setBusy(false)
    if (!res.ok) { setProblems(res.problems ?? [res.error]); return }
    finished(res.data.changed)
  }

  function finished(n: number) {
    setDrafts({}); setProblems([])
    setDone(n === 0 ? 'Nothing was different, so nothing changed.' : `Saved ${n} ${n === 1 ? 'answer' : 'answers'} for ${year}.`)
    reload(); onSaved()
  }

  async function check(a: Answer, decision: 'Confirmed' | 'SentBack', note: string | null) {
    const res = await checkAnswer(companyId, a.id, decision, note)
    if (res.ok) reload()
    return res.ok ? null : res.error
  }

  const proofs = [{ value: '', label: 'No file' }, ...(files.state === 'ready' ? files.data : []).map((f) => ({ value: f.id, label: f.name }))]
  const all = Object.values(stored)
  const waiting = all.filter((a) => a.check === null).length
  const t = form.topics.find((x) => x.key === topic)!
  const rows = t.groups.flatMap((g) => g.questions.map((q) => ({ q, group: g.name })))
  const draft = (q: Question) => drafts[q.key] ?? saved(stored[q.key])
  const yearOptions = [...new Set([...years, ...Array.from({ length: 11 }, (_, i) => THIS_YEAR - i)])].sort((a, b) => b - a)
    .map((y) => ({ value: String(y), label: years.includes(y) ? `${y} (has data)` : String(y) }))

  return (
    <section aria-label="Company data">
      <h2 className="section-title">Company data</h2>
      <p className="form-hint">Leave a question empty when you do not know. Add the file that proves an answer and say where in it to look, so a second person can check it. An answer nobody has checked counts for less.</p>
      <div className="card inline-form esg-data-bar">
        <div className="field esg-year"><span id="data-year">Year</span>
          <Select labelledBy="data-year" value={String(year)} onChange={(y) => setYear(Number(y))} options={yearOptions} disabled={unsaved} /></div>
        <a className="btn" href={`${esgUrl(companyId)}/file?year=${year}`} download>Download as a spreadsheet file</a>
        {editor && <Upload disabled={unsaved} onUpload={async (f) => {
          setProblems([]); setDone(null)
          const res = await uploadAnswers(companyId, year, f)
          if (res.ok) finished(res.data.changed)
          else setProblems(res.problems ?? [res.error])
        }} />}
        {unsaved && <p className="form-hint full">Save or discard your changes to pick another year or upload a file.</p>}
      </div>

      {editor && <AddProof companyId={companyId} onAdded={reloadFiles} />}
      {all.length > 0 && <p className="form-hint" role="status">{waiting === 0 ? `Every answer for ${year} has been looked at by a second person.` : `${waiting} of ${all.length} answers for ${year} wait for a second person’s check.`}</p>}

      <div className="tabs" role="tablist" aria-label="Topics">
        {form.topics.map((x) => {
          const all = x.groups.flatMap((g) => g.questions)
          return <button key={x.key} type="button" role="tab" aria-selected={x.key === topic} className={`tab${x.key === topic ? ' active' : ''}`} onClick={() => setTopic(x.key)}>
            {x.name}<span className="tab-n">{all.filter((q) => draft(q).value.trim() !== '').length}/{all.length}</span></button>
        })}
      </div>
      {load.state === 'loading' && <Loading label="Loading the answers…" lines={5} />}
      {load.state === 'error' && <p className="form-error" role="alert">{load.error}</p>}
      {load.state === 'ready' && (
        <DataTable label={`${t.name}, ${year}`} rows={rows} rowKey={(r) => r.q.key} tools={false} columns={[
          { key: 'group', header: 'About', cell: (r) => r.group, width: '120px' },
          { key: 'question', header: 'Question', cell: (r) => <><span className="claim-text">{r.q.text}</span>{r.q.note && <span className="claim-explain">{r.q.note}</span>}</> },
          { key: 'answer', header: 'Answer', width: '190px', cell: (r) => editor ? <Control q={r.q} value={draft(r.q).value} onChange={(value) => edit(r.q, { value })} /> : shown(r.q, stored[r.q.key]) },
          { key: 'sure', header: 'How sure', width: '200px', cell: (r) => {
            const d = draft(r.q)
            if (!editor) return form.sureness.find((s) => s.value === d.certainty)?.label ?? ''
            return <Select ariaLabel={`How sure: ${r.q.text}`} size="sm" value={d.value.trim() ? d.certainty : ''} placeholder="" disabled={!d.value.trim()} options={form.sureness} onChange={(certainty) => edit(r.q, { certainty })} />
          } },
          { key: 'proof', header: 'Proof', width: '230px', cell: (r) => {
            const [d, answered] = [draft(r.q), draft(r.q).value.trim() !== '']
            const file = d.fileId && <a className="link" href={`${esgUrl(companyId)}/files/${encodeURIComponent(d.fileId)}`} target="_blank" rel="noreferrer">{editor ? 'Open the file' : proofs.find((f) => f.value === d.fileId)?.label ?? 'Open the file'}</a>
            if (!editor) return <span className="esg-proof">{file}{d.source && <span>{d.source}</span>}</span>
            const needs = answered ? form.sureness.find((s) => s.value === d.certainty)?.needs : null
            return (
              <span className="esg-proof">
                <Select ariaLabel={`File: ${r.q.text}`} size="sm" value={answered ? d.fileId : ''} placeholder="" disabled={!answered} options={proofs} onChange={(fileId) => edit(r.q, { fileId })} />
                <input className="cell-input" aria-label={`Source: ${r.q.text}`} value={d.source} maxLength={500} disabled={!answered} placeholder={answered ? 'Page, or the register' : ''} onChange={(e) => edit(r.q, { source: e.target.value })} />
                {needs === 'file' && !d.fileId ? <span className="form-hint">This choice needs a file.</span> : file}
              </span>
            )
          } },
          { key: 'check', header: 'Checked', width: '190px', cell: (r) => {
            const a = stored[r.q.key]
            if (!same(draft(r.q), saved(a))) return <span className="form-hint">Save it first</span>
            return a ? <CheckCell key={a.id} a={a} about={r.q.text} reviewer={reviewer} onCheck={(decision, note) => check(a, decision, note)} /> : null
          } },
        ]} />
      )}
      {editor && (
        <div className="signoff-actions esg-save">
          <button type="button" className="btn primary" onClick={() => void save()} disabled={busy || !unsaved}>{busy ? 'Saving…' : unsaved ? `Save ${changed.length} ${changed.length === 1 ? 'change' : 'changes'}` : 'Save changes'}</button>
          {unsaved && <button type="button" className="btn" onClick={() => { setDrafts({}); setProblems([]) }} disabled={busy}>Discard changes</button>}
        </div>
      )}
      {done && <p className="form-notice" role="status">{done}</p>}
      {problems.length > 0 && (
        <div className="card notice-bad" role="alert"><p><strong>Nothing was saved.</strong></p>{problems.slice(0, 20).map((p) => <p key={p}>{p}</p>)}{problems.length > 20 && <p>And {problems.length - 20} more.</p>}</div>
      )}
    </section>
  )
}

const shown = (q: Question, a?: Answer) =>
  !a ? <span className="form-hint">No answer</span> : CHOICES[q.kind]?.find((o) => o.value === String(a.value))?.label ?? `${q.kind === 'Year' ? a.value : a.value.toLocaleString('en-GB')}${q.unit === '%' ? '%' : q.unit ? ` ${q.unit}` : ''}`

function Control({ q, value, onChange }: { q: Question; value: string; onChange: (v: string) => void }) {
  const options = CHOICES[q.kind]
  if (options) return <Select ariaLabel={q.text} size="sm" value={value} options={options} placeholder="No answer" onChange={onChange} />
  return <span className="cell-number"><input className="cell-input" aria-label={q.text} inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)} /><span className="form-hint">{q.unit}</span></span>
}

/** What a second person said about an answer, and the buttons to say it. Nobody checks their own answer. */
function CheckCell({ a, about, reviewer, onCheck }: { a: Answer; about: string; reviewer: boolean; onCheck: (decision: 'Confirmed' | 'SentBack', note: string | null) => Promise<string | null> }) {
  const [note, setNote] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function decide(decision: 'Confirmed' | 'SentBack') {
    setBusy(true); setError(null)
    const problem = await onCheck(decision, decision === 'SentBack' ? note : null)
    setBusy(false); setError(problem)
    if (!problem) setNote(null)
  }

  return (
    <span className="esg-check">
      {a.check === 'Confirmed' ? <span className="pill tone-ok">Checked</span> : a.check === 'SentBack' ? <span className="pill tone-bad">Sent back</span> : <span className="pill tone-warn">Company’s word</span>}
      {a.checkNote && <span className="claim-explain">{a.checkNote}</span>}
      {a.checkedBy && <span className="form-hint esg-by">by {a.checkedBy}</span>}
      {reviewer && a.mine && a.check === null && <span className="form-hint">You entered it, so someone else must check it.</span>}
      {reviewer && !a.mine && (note === null ? (
        <span className="esg-check-buttons">
          {a.check !== 'Confirmed' && <button type="button" className="btn small" aria-label={`Confirm: ${about}`} disabled={busy} onClick={() => void decide('Confirmed')}>Confirm</button>}
          {a.check !== 'SentBack' && <button type="button" className="btn small" aria-label={`Send back: ${about}`} disabled={busy} onClick={() => setNote('')}>Send back</button>}
        </span>
      ) : (
        <>
          <input className="cell-input" aria-label={`What is wrong: ${about}`} placeholder="What is wrong?" value={note} maxLength={1000} autoFocus onChange={(e) => setNote(e.target.value)} />
          <span className="esg-check-buttons">
            <button type="button" className="btn small" disabled={busy || !note.trim()} onClick={() => void decide('SentBack')}>Send back</button>
            <button type="button" className="btn small" disabled={busy} onClick={() => setNote(null)}>Cancel</button>
          </span>
        </>
      ))}
      {error && <span className="form-error" role="alert">{error}</span>}
    </span>
  )
}

/** Adds a PDF that can then be chosen as the proof of any answer. */
function AddProof({ companyId, onAdded }: { companyId: string; onAdded: () => void }) {
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [round, setRound] = useState(0)
  const [says, setSays] = useState<{ ok: boolean; text: string } | null>(null)

  async function add() {
    setBusy(true); setSays(null)
    const res = await addProof(companyId, file!)
    setBusy(false)
    setSays(res.ok ? { ok: true, text: `Added “${res.data.name}”. You can now choose it as proof.` } : { ok: false, text: res.error })
    if (!res.ok) return
    setFile(null); setRound((r) => r + 1)
    onAdded()
  }

  return (
    <form className="card inline-form" aria-label="Add a file as proof" onSubmit={(e) => { e.preventDefault(); void add() }}>
      <FilePicker key={round} label="Add a file as proof (PDF)" accept=".pdf,application/pdf" button="Choose PDF" onPick={(f) => { setFile(f); setSays(null) }} />
      <button type="submit" className="btn" disabled={!file || busy}>{busy ? 'Adding…' : 'Add'}</button>
      <p className="form-hint full">Reports already uploaded for the company can be chosen too, without adding them here.</p>
      {says && <p className={says.ok ? 'form-notice full' : 'form-error full'} role={says.ok ? 'status' : 'alert'}>{says.text}</p>}
    </form>
  )
}

function Upload({ onUpload, disabled }: { onUpload: (f: File) => Promise<void>; disabled: boolean }) {
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [round, setRound] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <FilePicker key={round} ref={input} label="Filled-in file (CSV)" accept=".csv,text/csv" button="Choose file" onPick={setFile} disabled={disabled} />
      <button type="button" className="btn" disabled={!file || busy || disabled} onClick={() => { setBusy(true); void onUpload(file!).finally(() => { setBusy(false); setFile(null); setRound((r) => r + 1) }) }}>{busy ? 'Uploading…' : 'Upload'}</button>
    </>
  )
}
