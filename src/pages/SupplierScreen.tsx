import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { api, type ApiResult } from '../api/client'
import { useLoad } from '../api/companies'
import { dateAndTime, formatRulingDate } from '../api/dates'
import {
  answerText, choiceText, gapText, relationText, stateText, testName, whyText,
  type Choice, type Decision, type Relation, type Replay, type RuleAnswer, type RuleResult, type ScreenResult, type ScreenView, type State, type Test, type TestResult,
} from '../api/supplierScreen'
import { DataTable } from '../components/DataTable'
import { Loading } from '../components/Loading'
import { Select } from '../components/Select'

type Row = TestResult['records'][number] & { test: Test; id: string }
const idOf = (test: Test, key: string) => `${test}|${key}`
const lines = (s: string) => s.split('\n').map((n) => n.trim()).filter(Boolean)
const same = (a: string[], b: string[]) => a.length === b.length && a.every((n, i) => n === b[i])
/** All three look alike on purpose: a record is not good or bad news. */
const StatePill = ({ state }: { state: State }) => <span className="pill">{stateText[state]}</span>

type Props = { base: string; step: number; editor: boolean; parentAt?: string; onChanged: () => Promise<unknown> }

/** What public records say about a confirmed supplier, and what the customer decided. Never a score, a colour or a suggestion. */
export function SupplierScreen({ base, step, editor, parentAt, onChanged }: Props) {
  const [load, reload] = useLoad<ScreenView>(base)
  const [changed, setChanged] = useState<ScreenView | null>(null)
  const [decisions, reloadDecisions] = useLoad<Decision[]>(`${base}/decisions`)
  const [busy, setBusy] = useState<'search' | 'records' | 'decide' | null>(null)
  const [failed, setFailed] = useState<{ at: 'search' | 'records' | 'decide'; error: string } | null>(null)
  const [names, setNames] = useState<string | null>(null)
  const [said, setSaid] = useState<Record<string, Relation>>({})
  const [told, setTold] = useState('')
  const heading = useRef<HTMLHeadingElement>(null)

  // The parent is looked up by itself after a confirmation, and its name belongs to the search.
  const parentSeen = useRef(parentAt)
  useEffect(() => {
    if (parentSeen.current === parentAt) return
    parentSeen.current = parentAt
    setChanged(null)
    reload()
  }, [parentAt, reload])

  const view = changed ?? (load.state === 'ready' ? load.data : null)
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
    setFailed({ at, error: res.error })
    // Someone else changed it, or only the answer was lost: show what is there now.
    if (res.status === 409 || res.status === 0 || res.status >= 500) {
      const now = await api<ScreenView>(base)
      if (now.ok) setChanged(now.data)
      else if (now.status === 409) await onChanged()
      reloadDecisions()
    }
    setBusy(null)
    return null
  }

  const typed = names ?? view.names.join('\n')
  async function search(e: FormEvent) {
    e.preventDefault()
    const own = lines(typed)
    const now = await run('search', () => api<ScreenView>(base, { method: 'POST', body: { step, names: !view!.ownNames && same(own, view!.names) ? null : own } }))
    if (!now) return
    setChanged(now); setNames(null); setSaid({}); setTold('The public records were looked through.')
    heading.current?.focus()
  }

  const rows: Row[] = view.result?.tests.flatMap((t) => t.records.map((r) => ({ ...r, test: t.test, id: idOf(t.test, r.record.key) }))) ?? []
  const steps = new Map(view.links.map((l) => [idOf(l.test, l.key), l]))
  const open = rows.filter((r) => !r.relation && !said[r.id])
  const answers = rows.filter((r) => said[r.id] && said[r.id] !== r.relation)
  async function saveRecords() {
    const now = await run('records', () => api<ScreenView>(`${base}/records`, { method: 'PUT',
      body: { step, records: answers.map((r) => ({ test: r.test, key: r.record.key, relation: said[r.id], seen: steps.get(r.id)?.step ?? 0 })) } }))
    if (!now) return
    setChanged(now); setSaid({}); setTold('Your answers were saved.')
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
            <p className="form-hint" id="names-hint">Up to 6. Add the brand names it sells under: public records often use those and not the legal name.{parentAt ? '' : ' The parent was not looked up yet, so its name is missing here.'}</p>
            <button type="submit" className="btn primary" aria-disabled={busy !== null} disabled={lines(typed).length === 0} onClick={(e) => { if (busy) e.preventDefault() }}>{busy === 'search' ? 'Looking…' : view.search ? 'Look again' : 'Look for records'}</button>
            {busy === 'search' && <p className="form-hint" role="status">The sites are asked one question a second, so this can take up to two minutes.</p>}
            {problem('search')}
          </form>
        )}
        {!view.result || !view.search ? (
          <div className="empty">Nobody has looked for records yet.{editor ? '' : ' An analyst or admin can do it.'}</div>
        ) : (
          <>
            <Tests result={view.result} copyDays={view.copyDays} links={view.links} />
            <p className="form-hint">Looked up by {view.search.requestedBy}, {dateAndTime(view.search.requestedAt)}.{view.search.parentChecked ? '' : ' The parent was not known then, so its name was not searched.'} Companies with other names, such as subsidiaries, are not included.</p>
          </>
        )}
      </section>
      {rows.length > 0 && (
        <section aria-label="Possible records">
          <h2 className="section-title">Possible records</h2>
          <p className="form-hint">A similar name can be another company. A record counts only after a person says what it is about.</p>
          <DataTable label="Possible records" rows={rows} rowKey={(r) => r.id} columns={[
            { key: 'test', header: 'Source', value: (r) => testName[r.test], filter: 'select', cell: (r) => testName[r.test], width: '180px' },
            { key: 'title', header: 'Record', value: (r) => r.record.title, filter: 'text', cell: (r) => (
              <>
                {r.record.url ? <a className="link cell-words" href={r.record.url} target="_blank" rel="noopener noreferrer">{r.record.title}</a> : <span className="cell-words">{r.record.title}</span>}
                <span className="cell-source">{r.record.facts.map((f) => `${f.label}: ${f.value}`).join(' · ')}</span>
              </>
            ) },
            { key: 'date', header: 'Date of the record', width: '140px', cell: (r) => formatRulingDate(r.record.date) },
            { key: 'why', header: 'Why it is listed', width: '170px', cell: (r) => whyText[r.record.why] },
            { key: 'about', header: 'What it is about', width: '190px', cell: (r) => {
              const by = steps.get(r.id)
              return (
                <>
                  {editor ? <Select size="sm" ariaLabel={`What it is about: ${r.record.title}`} placeholder="Not answered" disabled={busy !== null} value={said[r.id] ?? r.relation ?? ''}
                    onChange={(v) => setSaid((s) => ({ ...s, [r.id]: v as Relation }))} options={(['Company', 'Parent', 'Neither'] as const).map((v) => ({ value: v, label: relationText[v] }))} />
                    : r.relation ? relationText[r.relation] : 'Not answered'}
                  {by && !(said[r.id] && said[r.id] !== r.relation) && <span className="cell-source">{by.decidedBy}, {dateAndTime(by.decidedAt)}</span>}
                </>
              )
            } },
          ]} />
          {editor && (
            <div className="cell-actions supplier-save">
              <button type="button" className="btn primary" aria-disabled={busy !== null || answers.length === 0} onClick={() => { if (!busy && answers.length) void saveRecords() }}>
                {busy === 'records' ? 'Saving…' : answers.length === 0 ? 'Save answers' : `Save ${answers.length} ${answers.length === 1 ? 'answer' : 'answers'}`}
              </button>
              {open.length > 0 && <button type="button" className="btn" aria-disabled={busy !== null} onClick={() => { if (!busy) setSaid((s) => ({ ...s, ...Object.fromEntries(open.map((r) => [r.id, 'Neither' as const])) })) }}>Set the other {open.length} to “Neither”</button>}
            </div>
          )}
          {problem('records')}
        </section>
      )}
      {view.result && editor && (
        <Decide key={view.seen} rules={view.result.rules} busy={busy === 'decide'} blocked={busy !== null} unsaved={answers.length > 0}
          onDecide={async (body) => {
            const made = await run('decide', () => api<Decision>(`${base}/decisions`, { method: 'POST', body: { step, seen: view.seen, ...body } }))
            if (made) { reloadDecisions(); setTold('Your decision was recorded.') }
            return made !== null
          }}>{problem('decide')}</Decide>
      )}
      <Decisions base={base} load={decisions} copyDays={view.copyDays} />
    </>
  )
}

function Tests({ result, copyDays, links = [], label = 'What the sources say' }: { result: ScreenResult; copyDays: number; links?: ScreenView['links']; label?: string }) {
  return (
    <DataTable label={label} rows={result.tests} rowKey={(t) => t.test} tools={false} columns={[
      { key: 'test', header: 'Source', width: '200px', cell: (t) => testName[t.test] },
      { key: 'state', header: 'Result', width: '150px', cell: (t) => <StatePill state={t.state} /> },
      { key: 'more', header: 'What this rests on', cell: (t) => <Reasons test={t} copyDays={copyDays} links={links} /> },
      { key: 'names', header: 'Names searched', cell: (t) => <span className="cell-words">{t.names.length ? t.names.join(', ') : 'None'}</span> },
      { key: 'source', header: 'Looked at', width: '210px', cell: (t) => t.sources.map((s) => (
        <span className="source-line" key={s.name}>{s.lookedAt ? dateAndTime(s.lookedAt) : 'Never'}
          <span className="cell-source">{s.name}{s.dataTo ? `, its data goes to ${formatRulingDate(s.dataTo)}` : ''}{s.byHand ? ', file added by hand' : ''}</span></span>
      )) },
    ]} />
  )
}

function Reasons({ test: t, copyDays, links }: { test: TestResult; copyDays: number; links: ScreenView['links'] }) {
  const about = (relation: Relation) => t.records.filter((r) => r.relation === relation).map((r) => r.record.title)
  const [own, parent] = [about('Company'), about('Parent')]
  const said = [
    ...(own.length ? [`About this company: ${own.join('; ')}.`] : []),
    ...(parent.length ? [`About its parent: ${parent.join('; ')}.`] : []),
    ...t.gaps.map((g) => gapText(g, copyDays)),
    ...(t.waiting ? [`${t.waiting} possible ${t.waiting === 1 ? 'record waits' : 'records wait'} for an answer.`] : []),
    ...t.noLongerListed.map((key) => `Confirmed earlier, but not listed any more: ${links.find((l) => l.test === t.test && l.key === key)?.title ?? key}.`),
    ...(t.informal.length ? [`Not included: cases that the ASA settled informally (${t.informal.map((i) => `${i.count} for “${i.words}”`).join(', ')}). They have no page to open.`] : []),
  ]
  if (said.length === 0) said.push(t.records.length ? 'A person said that none of the possible records is about this company or its parent.' : 'Nothing fits these names.')
  return <ul className="plain-list cell-words">{said.map((s) => <li key={s}>{s}</li>)}</ul>
}

type DecideProps = { rules: RuleResult[]; busy: boolean; blocked: boolean; unsaved: boolean; onDecide: (body: { choice: Choice; note: string; answers: Record<string, RuleAnswer> }) => Promise<boolean>; children: ReactNode }

function Decide({ rules, busy, blocked, unsaved, onDecide, children }: DecideProps) {
  const [choice, setChoice] = useState<Choice | null>(null)
  const [note, setNote] = useState('')
  const [answers, setAnswers] = useState<Record<string, RuleAnswer>>({})
  const missing = rules.some((r) => !r.test && !answers[r.id])
  const ready = choice !== null && note.trim() !== '' && !missing && !unsaved

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (blocked || !ready || !choice) return
    if (await onDecide({ choice, note, answers })) { setChoice(null); setNote(''); setAnswers({}) }
  }

  return (
    <section aria-label="Your decision">
      <h2 className="section-title">Your decision</h2>
      <p className="form-hint">The decision is yours: the app does not suggest one. It is kept with your name, the facts above and your rules, and cannot be changed later. You can always record a new one.</p>
      {rules.length > 0 && (
        <DataTable label="Your rules" rows={rules} rowKey={(r) => r.id} tools={false} columns={[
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
        {unsaved ? <p className="form-hint">Save your answers about the possible records first.</p> : missing && <p className="form-hint">Say for each of your own rules whether it applies. “Not known” is an answer too.</p>}
        {children}
      </form>
    </section>
  )
}

function Decisions({ base, load, copyDays }: { base: string; load: ReturnType<typeof useLoad<Decision[]>>[0]; copyDays: number }) {
  const [checked, setChecked] = useState<Record<string, string>>({})
  async function check(id: string) {
    setChecked((c) => ({ ...c, [id]: 'Checking…' }))
    const res = await api<Replay>(`${base}/decisions/${id}/replay`, { method: 'POST' })
    setChecked((c) => ({ ...c, [id]: !res.ok ? `Not checked. ${res.error}` : res.data.same ? 'The same result again: nothing was changed.'
      : `Not the same any more: ${res.data.parts.filter((p) => !p.same).map((p) => p.name.toLowerCase()).join(', ')}.` }))
  }
  if (load.state === 'loading') return null
  if (load.state === 'error') return <p className="form-error" role="alert">{load.error}</p>
  if (load.data.length === 0) return null
  return (
    <section aria-label="Decisions so far">
      <h2 className="section-title">Decisions so far</h2>
      <DataTable label="Decisions so far" rows={load.data} rowKey={(d) => d.id} tools={false} expandLabel={(d) => `Show what the decision of ${dateAndTime(d.decidedAt)} rests on`} expand={(d) => (
        <>
          <p className="form-hint">About {d.result.legalName}, {d.result.companyNumber}, as the sources were then.</p>
          <Tests result={d.result} copyDays={copyDays} label="What the sources said then" />
          {d.result.rules.length > 0 && <ul className="plain-list cell-words">{d.result.rules.map((r) => <li key={r.id}>{r.text} {r.test ? `(${testName[r.test]}: ${r.fact && stateText[r.fact]})` : `(your answer: ${r.answer && answerText[r.answer]})`}</li>)}</ul>}
        </>
      )} columns={[
        { key: 'choice', header: 'Decision', width: '130px', cell: (d) => choiceText[d.choice] },
        { key: 'note', header: 'Why', cell: (d) => <span className="cell-words">{d.note}</span> },
        { key: 'by', header: 'Decided by', width: '230px', cell: (d) => <>{d.decidedBy}<span className="cell-source">{dateAndTime(d.decidedAt)}</span></> },
        { key: 'seal', header: 'Seal', width: '260px', cell: (d) => (
          <><button type="button" className="btn small" aria-disabled={checked[d.id] === 'Checking…'} aria-label={`Check the seal of the decision of ${dateAndTime(d.decidedAt)}`} onClick={() => { if (checked[d.id] !== 'Checking…') void check(d.id) }}>Check the seal</button>
            <span className="cell-source" role="status">{checked[d.id] ?? `${d.seal.slice(0, 12)}…`}</span></>
        ) },
      ]} />
    </section>
  )
}
