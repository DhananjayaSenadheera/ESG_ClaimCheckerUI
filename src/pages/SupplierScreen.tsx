import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { api, type ApiResult } from '../api/client'
import { useLoad } from '../api/companies'
import { dateAndTime, formatRulingDate } from '../api/dates'
import {
  MOST_NAMES, answerText, choiceText, gapText, relationText, stateText, testName, whyText,
  type Choice, type Decision, type Relation, type Replay, type RuleAnswer, type RuleResult, type ScreenResult, type ScreenView, type State, type Test, type TestResult,
} from '../api/supplierScreen'
import { useSession } from '../auth/session'
import { DataTable } from '../components/DataTable'
import { Loading } from '../components/Loading'
import { Select } from '../components/Select'

type Row = TestResult['records'][number] & { test: Test; id: string; gone?: boolean }
const idOf = (test: Test, key: string) => `${test}|${key}`
const lines = (s: string) => s.split('\n').map((n) => n.trim()).filter(Boolean)
const same = (a: string[], b: string[]) => a.length === b.length && a.every((n, i) => n === b[i])
/** All three look alike on purpose: a record is not good or bad news. */
const StatePill = ({ state }: { state: State }) => <span className="pill">{stateText[state]}</span>

const wordsOf = (name: string) => name.toLowerCase().replaceAll('&', ' and ').split(/[^\p{L}\p{N}]+/u).filter(Boolean)
/** Whether a search for this name also finds the longer one. */
const partOf = (name: string, whole: string) => { const all = new Set(wordsOf(whole)); const own = wordsOf(name); return own.length > 0 && own.every((w) => all.has(w)) }

/** What a person picked for a record and has not saved. It counts only for what they saw: `on` is that answer and reason. */
type Draft = { relation: Relation; on: string }
const lost = (status: number) => status === 0 || status >= 500

/** The browser asks before the page is closed or loaded again. */
function useAskBeforeLeaving(unsaved: boolean) {
  useEffect(() => {
    if (!unsaved) return
    const ask = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [unsaved])
}

type Props = { base: string; step: number; editor: boolean; legalName: string; parentAt?: string; onChanged: () => Promise<unknown> }

/** What public records say about a confirmed supplier, and what the customer decided. Never a score, a colour or a suggestion. */
export function SupplierScreen({ base, step, editor, legalName, parentAt, onChanged }: Props) {
  const { session } = useSession()
  const me = session.state === 'signed-in' ? session.me.email : null
  const [load] = useLoad<ScreenView>(base)
  const [changed, setChanged] = useState<ScreenView | null>(null)
  const [decisions, reloadDecisions] = useLoad<Decision[]>(`${base}/decisions`)
  const [busy, setBusy] = useState<'search' | 'records' | 'decide' | null>(null)
  const [failed, setFailed] = useState<{ at: 'search' | 'records' | 'decide'; error: string } | null>(null)
  const [names, setNames] = useState<string | null>(null)
  const [said, setSaid] = useState<Record<string, Draft>>({})
  const [note, setNote] = useState('')
  const [told, setTold] = useState('')
  const heading = useRef<HTMLHeadingElement>(null)
  /** The last decision seen when one was sent whose answer got lost. */
  const unsure = useRef<number | null>(null)

  // The parent is looked up by itself after a confirmation, and its name belongs to the search.
  const parentSeen = useRef(parentAt)
  /** Counts what was read or saved, so that an older answer that comes late never replaces a newer one. */
  const turn = useRef(0)
  /** Shows what a save gave back; when something was read meanwhile, nobody knows which is newer, so it is read once more. */
  const show = async (now: ScreenView, mine: number) => { if (mine === turn.current) setChanged(now); else await read(base) }
  const read = async (from: string) => {
    const mine = ++turn.current
    const now = await api<ScreenView>(from)
    if (now.ok && mine === turn.current) setChanged(now.data)
    return now
  }
  useEffect(() => {
    if (parentSeen.current === parentAt) return
    parentSeen.current = parentAt
    void read(base)
  }, [parentAt, base])

  const newest = changed ?? (load.state === 'ready' ? load.data : null)
  // Someone confirmed another company meanwhile: its records must not stand under the old one.
  const other = newest && newest.step !== step ? newest.step : null
  useEffect(() => { if (other !== null) void onChanged() }, [other, onChanged])
  const view = other === null ? newest : null
  const unsaved = note.trim() !== '' || names !== null || Object.keys(said).length > 0
  useAskBeforeLeaving(unsaved)
  if (!view) {
    return (
      <section aria-label="Public records">
        <h2 className="section-title">Public records</h2>
        {load.state === 'error' ? <p className="form-error" role="alert">{load.error}</p> : <Loading label="Loading the public records…" kind="table" />}
      </section>
    )
  }

  async function run<T>(at: 'search' | 'records' | 'decide', call: () => Promise<ApiResult<T>>): Promise<T | null> {
    setBusy(at); setFailed(null); setTold('')
    const res = await call()
    if (res.ok) { setBusy(null); return res.data }
    setFailed({ at, error: at === 'decide' && lost(res.status) ? `${res.error} It may have been recorded: look at “Decisions so far” before you try again.` : res.error })
    // Someone else changed it, or only the answer was lost: show what is there now.
    if (res.status === 409 || lost(res.status)) {
      const now = await read(base)
      if (!now.ok && now.status === 409) await onChanged()
      reloadDecisions()
    }
    setBusy(null)
    return null
  }

  const typed = names ?? view.names.join('\n')
  async function search(e: FormEvent) {
    e.preventDefault()
    const own = lines(typed)
    const mine = ++turn.current
    const now = await run('search', () => api<ScreenView>(base, { method: 'POST', body: { step, names: !view!.ownNames && same(own, view!.names) ? null : own } }))
    if (!now) return
    await show(now, mine); setNames(null); setSaid({}); setTold('The public records were looked through.')
    heading.current?.focus()
  }

  const rows: Row[] = view.result?.tests.flatMap((t) => t.records.map((r) => ({ ...r, test: t.test, id: idOf(t.test, r.record.key) }))) ?? []
  // Confirmed earlier and missing from this search: a person can take it back, but not confirm what no source shows.
  for (const t of view.result?.tests ?? []) for (const key of t.noLongerListed) {
    const link = view.links.find((l) => l.test === t.test && l.key === key)
    if (link) rows.push({ test: t.test, id: idOf(t.test, key), relation: link.relation, gone: true, record: { key, title: link.title, why: 'FoundBySearch', url: null, date: null, facts: [] } })
  }
  const steps = new Map(view.links.map((l) => [idOf(l.test, l.key), l]))
  const seenOf = (r: Row) => `${view.search?.step}|${steps.get(r.id)?.step ?? 0}|${r.relation}|${r.record.why}|${r.record.title}`
  const draft = (r: Row) => { const d = said[r.id]; return d && d.on === seenOf(r) && d.relation !== r.relation ? d.relation : null }
  const answers = rows.filter((r) => draft(r))
  const tooMany = lines(typed).length > MOST_NAMES
  const farOff = lines(typed).length > 0 && !lines(typed).some((n) => partOf(n, legalName))
  const past = decisions.state === 'ready' ? decisions.data : null
  async function saveRecords() {
    const mine = ++turn.current
    const now = await run('records', () => api<ScreenView>(`${base}/records`, { method: 'PUT',
      body: { step, search: view!.search!.step, records: answers.map((r) => ({ test: r.test, key: r.record.key, relation: draft(r), seen: steps.get(r.id)?.step ?? 0 })) } }))
    if (!now) return
    await show(now, mine); setSaid({}); setTold('Your answers were saved.')
  }
  async function decide(body: { choice: Choice; note: string; answers: Record<string, RuleAnswer> }) {
    // After a lost answer the same one goes out again, so the server refuses it when the first did arrive.
    const last = unsure.current ?? past?.[0]?.step ?? 0
    const made = await run<Decision>('decide', async () => {
      const res = await api<Decision>(`${base}/decisions`, { method: 'POST', body: { step, last, seen: view!.seen, ...body } })
      const again = unsure.current !== null
      unsure.current = res.ok || res.status === 409 ? null : unsure.current ?? (lost(res.status) ? last : null)
      if (again && !res.ok && res.status === 409) return { ...res, error: 'Something changed since, and perhaps your decision was recorded: look at “Decisions so far” before you try again.' }
      if (res.ok || !lost(res.status)) return res
      const all = await api<Decision[]>(`${base}/decisions`) // perhaps only the answer was lost
      const mine = all.ok && all.data.find((d) => d.step === last + 1 && d.choice === body.choice && d.note === body.note.trim() && d.decidedBy === me
        && d.result.rules.every((r) => r.test || r.answer === body.answers[r.id])
        && Object.keys(body.answers).every((id) => d.result.rules.some((r) => r.id === id)))
      if (mine) unsure.current = null
      return mine ? { ok: true, status: 200, data: mine } : res
    })
    if (made) { reloadDecisions(); setTold('Your decision was recorded.') }
    return made !== null
  }
  const problem = (at: 'search' | 'records' | 'decide') => failed?.at === at && <p className="form-error" role="alert">{failed.error}</p>

  return (
    <>
      <p className="sr-only" role="status">{told}</p>
      <section aria-label="Public records">
        <h2 className="section-title" tabIndex={-1} ref={heading}>Public records</h2>
        <p className="form-hint">Facts from six public sources, never a score. “No record found” only means that this source had nothing under these names on that day.</p>
        {editor && (
          <form className="card supplier-card supplier-names" aria-label="Look for records" onSubmit={(e) => void search(e)}>
            <label className="field">Names to search with, one on each line
              <textarea rows={Math.min(6, Math.max(3, lines(typed).length + 1))} value={typed} onChange={(e) => setNames(e.target.value)} readOnly={busy !== null} aria-describedby="names-hint" /></label>
            <p className="form-hint" id="names-hint">Up to {MOST_NAMES}. Add the brand names it sells under: public records often use those and not the legal name.{parentAt ? '' : ' The parent was not looked up yet, so its name is missing here.'}</p>
            <button type="submit" className="btn primary" aria-disabled={busy !== null} disabled={lines(typed).length === 0 || tooMany || answers.length > 0} onClick={(e) => { if (busy) e.preventDefault() }}>{busy === 'search' ? 'Looking…' : view.search ? 'Look again' : 'Look for records'}</button>
            {tooMany && <p className="form-hint" role="status">These are {lines(typed).length} names. Take out {lines(typed).length - MOST_NAMES}.</p>}
            {lines(typed).length === 0 && <p className="form-hint">Write at least one name.</p>}
            {farOff && <p className="form-hint">None of these names is part of the registered name, {legalName}. Sources that are searched by name only may then miss it.</p>}
            {answers.length > 0 && <p className="form-hint">Save or clear your answers about the possible records first.</p>}
            {busy === 'search' && <p className="form-hint" role="status">The sites are asked one question a second, so this can take up to two minutes.</p>}
            {problem('search')}
          </form>
        )}
        {!view.result || !view.search ? (
          <div className="empty">Nobody has looked for records yet.{editor ? '' : ' An analyst or admin can do it.'}</div>
        ) : (
          <>
            <Tests result={view.result} links={view.links} editor={editor} />
            <p className="form-hint">Looked up by {view.search.requestedBy}, {dateAndTime(view.search.requestedAt)}.{view.search.parentChecked ? '' : ' The parent as it is known now was not part of this search.' + (editor ? ' Look again to include it.' : '')} Companies with other names, such as subsidiaries, are not included.</p>
          </>
        )}
      </section>
      {rows.length > 0 && (
        <section aria-label="Possible records">
          <h2 className="section-title">Possible records</h2>
          <p className="form-hint">A similar name can be another company. A record counts only after a person says what it is about.</p>
          <DataTable label="Possible records" cards rows={rows} rowKey={(r) => r.id} columns={[
            { key: 'test', header: 'Source', value: (r) => testName[r.test], filter: 'select', cell: (r) => testName[r.test], width: '180px' },
            { key: 'title', header: 'Record', value: (r) => r.record.title, filter: 'text', cell: (r) => (
              <>
                {r.record.url ? <a className="link cell-words" href={r.record.url} target="_blank" rel="noopener noreferrer">{r.record.title}</a> : <span className="cell-words">{r.record.title}</span>}
                <span className="cell-source">{r.record.facts.map((f) => `${f.label}: ${f.value}`).join(' · ')}</span>
              </>
            ) },
            { key: 'date', header: 'Date of the record', width: '140px', cell: (r) => formatRulingDate(r.record.date) },
            { key: 'why', header: 'Why it is listed', width: '170px', cell: (r) => (r.gone ? 'Confirmed earlier, not found by this search' : whyText[r.record.why]) },
            { key: 'about', header: 'What it is about', width: '190px', cell: (r) => {
              const by = steps.get(r.id)
              return (
                <>
                  {editor ? <Select size="sm" ariaLabel={`What it is about: ${r.record.title} (${testName[r.test]})`} placeholder="Not answered" disabled={busy !== null} value={draft(r) ?? r.relation ?? ''}
                    onChange={(v) => setSaid((s) => ({ ...s, [r.id]: { relation: v as Relation, on: seenOf(r) } }))} options={(r.gone ? [r.relation!, 'Neither' as const] : (['Company', 'Parent', 'Neither'] as const)).map((v) => ({ value: v, label: relationText[v] }))} />
                    : r.relation ? relationText[r.relation] : 'Not answered'}
                  {by && r.relation && !draft(r) && <span className="cell-source">{by.decidedBy}, {dateAndTime(by.decidedAt)}</span>}
                </>
              )
            } },
          ]} footer={(visible) => {
            const open = visible.filter((r) => !r.relation && !draft(r))
            return editor && (
            <div className="cell-actions supplier-save">
              <button type="button" className="btn primary" aria-disabled={busy !== null || answers.length === 0} onClick={() => { if (!busy && answers.length) void saveRecords() }}>
                {busy === 'records' ? 'Saving…' : answers.length === 0 ? 'Save answers' : `Save ${answers.length} ${answers.length === 1 ? 'answer' : 'answers'}`}
              </button>
              {open.length > 0 && <button type="button" className="btn" aria-disabled={busy !== null} onClick={() => { if (!busy) setSaid((s) => ({ ...s, ...Object.fromEntries(open.map((r) => [r.id, { relation: 'Neither' as const, on: seenOf(r) }])) })) }}>Set the other {open.length} {visible.length < rows.length ? 'shown here ' : ''}to “Neither”</button>}
              {answers.length > 0 && <button type="button" className="btn" aria-disabled={busy !== null} onClick={() => { if (!busy) setSaid({}) }}>Clear unsaved answers</button>}
            </div>
            )
          }} />
          {problem('records')}
        </section>
      )}
      {view.result && editor && (
        <Decide key={view.seen} rules={view.result.rules} busy={busy === 'decide'} blocked={busy !== null || !past} unsaved={answers.length > 0} oldParent={!!parentAt && !view.search?.parentChecked} waiting={rows.filter((r) => !r.relation).length} note={note} setNote={setNote} onDecide={decide}>{problem('decide')}</Decide>
      )}
      <Decisions base={base} load={decisions} onRetry={reloadDecisions} />
    </>
  )
}

function Tests({ result, links = [], editor = false, label = 'What the sources say' }: { result: ScreenResult; links?: ScreenView['links']; editor?: boolean; label?: string }) {
  return (
    <DataTable label={label} rows={result.tests} rowKey={(t) => t.test} tools={false} cards columns={[
      { key: 'test', header: 'Source', width: '200px', cell: (t) => testName[t.test] },
      { key: 'state', header: 'Result', width: '150px', cell: (t) => <StatePill state={t.state} /> },
      { key: 'more', header: 'What this rests on', cell: (t) => <Reasons test={t} copyDays={result.copyDays} links={links} editor={editor} /> },
      { key: 'names', header: 'Names searched', cell: (t) => <span className="cell-words">{t.names.length ? t.names.join(', ') : 'None'}</span> },
      { key: 'source', header: 'Looked at', width: '210px', cell: (t) => t.sources.map((s) => (
        <span className="source-line" key={s.name}>{s.lookedAt ? dateAndTime(s.lookedAt) : 'Never'}
          <span className="cell-source">{s.name}{s.dataTo ? `, its data goes to ${formatRulingDate(s.dataTo)}` : ''}{s.byHand ? ', file added by hand' : ''}</span></span>
      )) },
    ]} />
  )
}

function Reasons({ test: t, copyDays, links, editor }: { test: TestResult; copyDays: number; links: ScreenView['links']; editor: boolean }) {
  const about = (relation: Relation) => t.records.filter((r) => r.relation === relation).map((r) => r.record.title)
  const [own, parent] = [about('Company'), about('Parent')]
  const said = [
    ...(own.length ? [`About this company: ${own.join('; ')}.`] : []),
    ...(parent.length ? [`About its parent: ${parent.join('; ')}.`] : []),
    ...t.gaps.map((g) => gapText(g, copyDays)),
    ...(t.waiting ? [`${t.waiting} possible ${t.waiting === 1 ? 'record waits' : 'records wait'} for an answer.`] : []),
    ...t.noLongerListed.map((key) => `Confirmed earlier, but not found by this search: ${links.find((l) => l.test === t.test && l.key === key)?.title ?? key}.${editor ? ' Search with more names, or say below that it is about neither.' : ''}`),
  ]
  if (said.length === 0) said.push(t.records.length ? 'A person said that none of the possible records is about this company or its parent.' : 'Nothing fits these names.')
  return <ul className="plain-list cell-words">{said.map((s) => <li key={s}>{s}</li>)}</ul>
}

type DecideProps = { rules: RuleResult[]; busy: boolean; blocked: boolean; unsaved: boolean; oldParent: boolean; waiting: number; note: string; setNote: (note: string) => void; onDecide: (body: { choice: Choice; note: string; answers: Record<string, RuleAnswer> }) => Promise<boolean>; children: ReactNode }

function Decide({ rules, busy, blocked, unsaved, oldParent, waiting, note, setNote, onDecide, children }: DecideProps) {
  const [choice, setChoice] = useState<Choice | null>(null)
  const [answers, setAnswers] = useState<Record<string, RuleAnswer>>({})
  const heading = useRef<HTMLHeadingElement>(null)
  const missing = rules.some((r) => !r.test && !answers[r.id])
  const ready = choice !== null && note.trim() !== '' && !missing && !unsaved && !oldParent
  useAskBeforeLeaving(choice !== null || Object.keys(answers).length > 0)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (blocked || !ready || !choice) return
    if (await onDecide({ choice, note, answers })) { setChoice(null); setNote(''); setAnswers({}); heading.current?.focus() }
  }

  return (
    <section aria-label="Your decision">
      <h2 className="section-title" tabIndex={-1} ref={heading}>Your decision</h2>
      <p className="form-hint">The decision is yours: the app does not suggest one. It is kept with your name, the facts above and your rules, and cannot be changed later. You can always record a new one.</p>
      {rules.length > 0 && (
        <DataTable label="Your rules" rows={rules} rowKey={(r) => r.id} tools={false} cards columns={[
          { key: 'rule', header: 'Rule', cell: (r) => <span className="cell-words">{r.text}</span> },
          { key: 'fact', header: 'Beside it', width: '340px', cell: (r) => (r.test ? <>{testName[r.test]}: {r.fact && stateText[r.fact]}</> : (
            <Select size="sm" ariaLabel={`Your answer: ${r.text}`} placeholder="Does it apply?" disabled={blocked} value={answers[r.id] ?? ''} onChange={(v) => setAnswers((a) => ({ ...a, [r.id]: v as RuleAnswer }))}
              options={(['Yes', 'No', 'NotKnown'] as const).map((v) => ({ value: v, label: answerText[v] }))} />
          )) },
        ]} />
      )}
      <form className="card supplier-card supplier-decide" aria-label="Record your decision" onSubmit={(e) => void submit(e)}>
        <fieldset className="choices" disabled={blocked}><legend>What did you decide?</legend>
          {(Object.keys(choiceText) as Choice[]).map((c) => <label key={c}><input type="radio" name="choice" checked={choice === c} onChange={() => setChoice(c)} /> {choiceText[c]}</label>)}
        </fieldset>
        <label className="field">Why?<textarea rows={3} maxLength={2000} value={note} readOnly={blocked} onChange={(e) => setNote(e.target.value)} /></label>
        <button type="submit" className="btn primary" aria-disabled={blocked} disabled={!ready}>{busy ? 'Recording…' : 'Record decision'}</button>
        {oldParent ? <p className="form-hint">The parent was looked up after the last search. Look for records again first.</p> : unsaved ? <p className="form-hint">Save your answers about the possible records first.</p> : missing && <p className="form-hint">Say for each of your own rules whether it applies. “Not known” is an answer too.</p>}
        {!oldParent && !unsaved && !missing && !ready && <p className="form-hint">Choose what you decided and write why.</p>}
        {waiting > 0 && !oldParent && <p className="form-hint">{waiting} possible {waiting === 1 ? 'record is' : 'records are'} not answered yet. You can still record a decision; it keeps that they were open.</p>}
        {children}
      </form>
    </section>
  )
}

/** The decisions alone, for a supplier whose company is not confirmed at the moment. */
export function SupplierDecisions({ base }: { base: string }) {
  const [load, reload] = useLoad<Decision[]>(`${base}/decisions`)
  return <Decisions base={base} load={load} onRetry={reload} />
}

function Decisions({ base, load, onRetry }: { base: string; load: ReturnType<typeof useLoad<Decision[]>>[0]; onRetry: () => void }) {
  const [checked, setChecked] = useState<Record<string, string>>({})
  async function check(id: string) {
    setChecked((c) => ({ ...c, [id]: 'Checking…' }))
    const res = await api<Replay>(`${base}/decisions/${id}/replay`, { method: 'POST' })
    setChecked((c) => ({ ...c, [id]: !res.ok ? `Not checked. ${res.error}` : res.data.same ? 'The same result again: nothing was changed.'
      : `Not the same any more: ${res.data.parts.filter((p) => !p.same).map((p) => p.name.toLowerCase()).join(', ')}.` }))
  }
  if (load.state === 'loading') return null
  if (load.state === 'error') {
    return <div className="cell-actions"><p className="form-error" role="alert">The earlier decisions could not be read, and without them no new one can be recorded. {load.error}</p><button type="button" className="btn small" onClick={onRetry}>Try again</button></div>
  }
  if (load.data.length === 0) return null
  return (
    <section aria-label="Decisions so far">
      <h2 className="section-title">Decisions so far</h2>
      <DataTable label="Decisions so far" rows={load.data} rowKey={(d) => d.id} tools={false} cards expandLabel={(d) => `Show what the decision of ${dateAndTime(d.decidedAt)} rests on`} expand={(d) => (
        <>
          <p className="form-hint">About {d.result.legalName}, {d.result.companyNumber}, as the sources were then.</p>
          <Tests result={d.result} label="What the sources said then" />
          {d.result.rules.length > 0 && <ul className="plain-list cell-words">{d.result.rules.map((r) => <li key={r.id}>{r.text} {r.test ? `(${testName[r.test]}: ${r.fact && stateText[r.fact]})` : `(your answer: ${r.answer && answerText[r.answer]})`}</li>)}</ul>}
        </>
      )} columns={[
        { key: 'choice', header: 'Decision', width: '130px', cell: (d) => choiceText[d.choice] },
        { key: 'about', header: 'About', width: '180px', cell: (d) => <span className="cell-words">{d.result.legalName}<span className="cell-source">{d.result.companyNumber}</span></span> },
        { key: 'note', header: 'Why', cell: (d) => <span className="cell-words">{d.note}</span> },
        { key: 'by', header: 'Decided by', width: '190px', cell: (d) => <>{d.decidedBy}<span className="cell-source">{dateAndTime(d.decidedAt)}</span></> },
        { key: 'seal', header: 'Seal', width: '170px', cell: (d) => (
          <><button type="button" className="btn small" aria-disabled={checked[d.id] === 'Checking…'} aria-label={`Check the seal of the decision of ${dateAndTime(d.decidedAt)}`} onClick={() => { if (checked[d.id] !== 'Checking…') void check(d.id) }}>Check the seal</button>
            <span className="cell-source" role="status">{checked[d.id] ?? `${d.seal.slice(0, 12)}…`}</span></>
        ) },
      ]} />
    </section>
  )
}
