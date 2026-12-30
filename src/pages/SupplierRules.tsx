import { useRef, useState, type FormEvent } from 'react'
import { api } from '../api/client'
import { useLoad } from '../api/companies'
import { dateAndTime } from '../api/dates'
import { TESTS, testName, type Rule, type Test } from '../api/supplierScreen'
import { DataTable } from '../components/DataTable'
import { Loading } from '../components/Loading'
import { Select } from '../components/Select'

/** The customer's own rules, in their words. The app shows facts beside them and never says whether one applies. */
export function SupplierRules({ editor }: { editor: boolean }) {
  const [load, reload] = useLoad<Rule[]>('/api/v1/supplier-rules')
  const [text, setText] = useState('')
  const [test, setTest] = useState<Test | ''>('')
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)

  async function send(what: string, path: string, init: { method: string; body?: unknown }) {
    setBusy(what); setError(null)
    const res = await api(path, init)
    setBusy(null)
    if (!res.ok) setError(res.error)
    reload() // also after a failure: only the answer may have been lost
    return res.ok
  }
  async function add(e: FormEvent) {
    e.preventDefault()
    if (await send('add', '/api/v1/supplier-rules', { method: 'POST', body: { text, test: test || null } })) { setText(''); setTest('') }
  }
  async function takeOut(rule: Rule) {
    await send(rule.id, `/api/v1/supplier-rules/${rule.id}`, { method: 'DELETE' })
    heading.current?.focus()
  }

  return (
    <section aria-label="Your rules">
      <h2 className="section-title" tabIndex={-1} ref={heading}>Your rules</h2>
      <p className="form-hint">Your own reasons not to use a supplier, or to look closer, in your words. You see them beside the facts when you decide about a supplier. The app never says whether one applies.</p>
      {editor && (
        <form className="card inline-form" onSubmit={(e) => void add(e)} aria-label="Add a rule">
          <label className="field grow">Rule<input value={text} onChange={(e) => setText(e.target.value)} readOnly={busy !== null} required minLength={3} maxLength={300} placeholder="For example: We do not buy from makers of tobacco products." /></label>
          <div className="field"><span id="rule-test">Show it beside</span>
            <Select labelledBy="rule-test" disabled={busy !== null} value={test} onChange={(v) => setTest(v as Test | '')} options={[{ value: '', label: 'No test: we answer it ourselves' }, ...TESTS.map((t) => ({ value: t, label: testName[t] }))]} /></div>
          <button type="submit" className="btn primary" disabled={busy !== null || text.trim().length < 3}>{busy === 'add' ? 'Adding…' : 'Add rule'}</button>
        </form>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
      {load.state === 'loading' && <Loading label="Loading your rules…" kind="table" />}
      {load.state === 'error' && <p className="form-error" role="alert">{load.error}</p>}
      {load.state === 'ready' && (load.data.length === 0 ? <div className="empty">No rules yet. You can decide about a supplier without them.</div> : (
        <DataTable label="Rules in use" rows={load.data} rowKey={(r) => r.id} tools={false} cards columns={[
          { key: 'text', header: 'Rule', cell: (r) => <span className="cell-words">{r.text}</span> },
          { key: 'test', header: 'Shown beside', cell: (r) => (r.test ? testName[r.test] : 'You answer it yourself') },
          { key: 'by', header: 'Added by', cell: (r) => <>{r.createdBy}<span className="cell-source">{dateAndTime(r.createdAt)}</span></> },
          ...(editor ? [{ key: 'act', header: '', width: '120px', cell: (r: Rule) => <button type="button" className="btn small" disabled={busy !== null} aria-label={`Take out: ${r.text}`} onClick={() => void takeOut(r)}>{busy === r.id ? 'Taking out…' : 'Take out'}</button> }] : []),
        ]} />
      ))}
    </section>
  )
}
