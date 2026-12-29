import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useParams } from 'react-router'
import { api, type ApiResult } from '../api/client'
import { canEdit, useLoad } from '../api/companies'
import { formatRulingDate } from '../api/dates'
import {
  checkedOn, companiesHouseRecord, companyType, gleifRecord, noParentReason, notChecked, statusText, statusTone,
  type Suggestions, type SupplierCompany, type SupplierParent, type SupplierView,
} from '../api/suppliers'
import { useSession } from '../auth/session'
import { DataTable } from '../components/DataTable'
import { Loading } from '../components/Loading'
import { usePageTitle } from '../components/pageTitle'

type Action = 'confirm' | 'withdraw' | 'company' | 'parent'
type Failed = { action: Action; error: string; unchecked: boolean }

export function SupplierPage() {
  const { id = '' } = useParams()
  return <Supplier key={id} id={id} />
}

function Supplier({ id }: { id: string }) {
  const { session } = useSession()
  const editor = session.state === 'signed-in' && canEdit(session.me.roles)
  const base = `/api/v1/suppliers/${encodeURIComponent(id)}`
  const [load, reload] = useLoad<SupplierView>(base)
  const [changed, setChanged] = useState<SupplierView | null>(null)
  const [busy, setBusy] = useState<Action | null>(null)
  const [failed, setFailed] = useState<Failed | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)

  const loaded = load.state === 'ready' ? load.data : null
  // Whichever is newer: the page as it was loaded, or the answer to the last thing done here.
  const view = changed && (!loaded || changed.step >= loaded.step) ? changed : loaded

  const run = useCallback(async (action: Action, call: () => Promise<ApiResult<SupplierView>>) => {
    setBusy(action); setFailed(null)
    const res = await call()
    setBusy(null)
    if (res.ok) { setChanged(res.data); return true }
    setFailed({ action, error: res.error, unchecked: notChecked(res) })
    if (res.status === 409) { setChanged(null); reload() } // someone else decided first: show what they decided
    return false
  }, [reload])

  const askParent = useCallback(() => run('parent', () => api<SupplierView>(`${base}/parent`, { method: 'POST' })), [base, run])

  // The parent is part of the answer, so it is looked up without another click: once for each confirmation.
  const asked = useRef(0)
  const missing = editor && view?.company && !view.parent ? view.step : 0
  useEffect(() => {
    if (!missing || asked.current === missing) return
    asked.current = missing
    void askParent()
  }, [missing, askParent])

  usePageTitle(view ? view.name : 'Supplier')
  if (!view) {
    return load.state === 'error'
      ? <><h1 className="title">Supplier</h1><p className="form-error" role="alert">{load.error}</p></>
      : <Loading label="Loading the supplier…" lines={5} />
  }

  /** The button that was pressed goes away, so the keyboard moves to the part that changed. */
  async function decide(action: Action, call: () => Promise<ApiResult<SupplierView>>) {
    if (await run(action, call)) setTimeout(() => heading.current?.focus())
  }
  const confirm = (companyNumber: string) => decide('confirm', () => api<SupplierView>(`${base}/company`, { method: 'PUT', body: { companyNumber, step: view.step } }))
  const problem = (action: Action) => failed?.action === action && (
    <p className="form-error" role="alert">{failed.unchecked && action !== 'withdraw' ? 'Not checked. ' : ''}{failed.error}</p>
  )

  return (
    <>
      <p className="crumbs"><Link className="link" to="/suppliers">Suppliers</Link> / {view.name}</p>
      <h1 className="title">{view.name}</h1>
      <p className="lead">{view.company ? `Confirmed as ${view.company.legalName}, ${view.company.number}.` : 'Not confirmed yet: nobody has said which registered company this is.'}</p>
      {view.company ? (
        <>
          <section aria-label="Registered company">
            <h2 className="section-title" tabIndex={-1} ref={heading}>Registered company</h2>
            <Company company={view.company}>
              {editor && (
                <div className="cell-actions">
                  <button type="button" className="btn" disabled={busy !== null} onClick={() => void run('company', () => api<SupplierView>(`${base}/company/check`, { method: 'POST' }))}>
                    {busy === 'company' ? 'Checking…' : 'Check again'}
                  </button>
                  <button type="button" className="btn" disabled={busy !== null} onClick={() => void decide('withdraw', () => api<SupplierView>(`${base}/company?step=${view.step}`, { method: 'DELETE' }))}>
                    {busy === 'withdraw' ? 'Taking back…' : 'This is the wrong company'}
                  </button>
                </div>
              )}
              {problem('company')}{problem('withdraw')}{problem('confirm')}
            </Company>
          </section>
          <section aria-label="Parent company">
            <h2 className="section-title">Parent company</h2>
            <Parent parent={view.parent} busy={busy === 'parent'} error={failed?.action === 'parent' ? failed.error : null}
              retry={editor ? <button type="button" className="btn" disabled={busy !== null} onClick={() => void askParent()}>{view.parent ? 'Check again' : 'Try again'}</button> : null} />
          </section>
        </>
      ) : (
        <section aria-label="Which company is it?">
          <h2 className="section-title" tabIndex={-1} ref={heading}>Which company is it?</h2>
          {editor
            ? <Matches base={base} name={view.name} busy={busy !== null} onConfirm={(n) => void confirm(n)}>{problem('confirm')}{problem('withdraw')}{problem('company')}{problem('parent')}</Matches>
            : <div className="empty">An analyst or admin can look it up and confirm the company.</div>}
        </section>
      )}
    </>
  )
}

function Matches({ base, name, busy, onConfirm, children }: { base: string; name: string; busy: boolean; onConfirm: (number: string) => void; children: ReactNode }) {
  const [words, setWords] = useState(name.slice(0, 200))
  // The count makes "Search" ask again, even for the same words.
  const [search, setSearch] = useState({ words: name.trim().length < 2 ? '' : name.slice(0, 200), n: 0 })
  const ask = (w: string) => setSearch((s) => ({ words: w, n: s.n + 1 }))

  return (
    <>
      <p className="form-hint">These are suggestions from Companies House. A similar name can be another company, so compare the number and the address with an invoice or contract.</p>
      <form className="card inline-form registry-search" aria-label="Search Companies House" onSubmit={(e: FormEvent) => { e.preventDefault(); ask(words.trim()) }}>
        <label className="field grow">Company name or number<input value={words} onChange={(e) => setWords(e.target.value)} maxLength={200} /></label>
        <button type="submit" className="btn" disabled={words.trim().length < 2}>Search</button>
      </form>
      {children}
      {search.words && <Results key={search.n} url={`${base}/matches?q=${encodeURIComponent(search.words)}`} words={search.words} busy={busy} onConfirm={onConfirm} onRetry={() => ask(search.words)} />}
    </>
  )
}

function Results({ url, words, busy, onConfirm, onRetry }: { url: string; words: string; busy: boolean; onConfirm: (number: string) => void; onRetry: () => void }) {
  const [load] = useLoad<Suggestions>(url)
  if (load.state === 'loading') return <Loading label="Searching Companies House…" kind="table" />
  if (load.state === 'error') return <NotChecked error={load.error} retry={<button type="button" className="btn" onClick={onRetry}>Try again</button>} />
  const { companies, total, retrievedAt } = load.data
  const source = `Companies House, searched ${checkedOn(retrievedAt)}`
  if (companies.length === 0) return <div className="empty">Companies House has no match for “{words}”. Try the full legal name or the company number. A company from outside the UK is usually not in this register.<br />{source}</div>
  return (
    <>
      <DataTable label={total > companies.length ? `First ${companies.length} of ${total.toLocaleString('en-GB')} suggestions` : 'Suggestions'} rows={companies} rowKey={(c) => c.number} tools={false} columns={[
        { key: 'name', header: 'Registered name', cell: (c) => c.name },
        { key: 'number', header: 'Number', width: '120px', cell: (c) => <a className="link" href={companiesHouseRecord(c.number)} target="_blank" rel="noopener noreferrer">{c.number}</a> },
        { key: 'status', header: 'Status', cell: (c) => <span className={`pill ${statusTone(c.status)}`}>{statusText(c.status)}</span> },
        { key: 'since', header: 'Registered on', width: '130px', cell: (c) => formatRulingDate(c.incorporatedOn) },
        { key: 'address', header: 'Address', cell: (c) => c.address ?? '—' },
        { key: 'act', header: '', width: '190px', cell: (c) => <button type="button" className="btn small" disabled={busy} aria-label={`Confirm this company: ${c.name}, ${c.number}`} onClick={() => onConfirm(c.number)}>Confirm this company</button> },
      ]} />
      <p className="form-hint">{source}.{total > companies.length ? ' If the right one is not here, search with more of the name or with its number.' : ''}</p>
    </>
  )
}

function NotChecked({ error, retry }: { error: string | null; retry: ReactNode }) {
  return (
    <div className="card supplier-card">
      <span className="pill tone-warn">Not checked</span>
      <p role={error ? 'alert' : undefined}>{error ?? 'Nobody has looked this up yet. An analyst or admin can do it.'}</p>
      {retry}
    </div>
  )
}

function Company({ company: c, children }: { company: SupplierCompany; children: ReactNode }) {
  return (
    <div className="card supplier-card">
      <dl className="coverage-facts">
        <dt>Legal name</dt><dd>{c.legalName}</dd>
        <dt>Company number</dt><dd><a className="link" href={companiesHouseRecord(c.number)} target="_blank" rel="noopener noreferrer">{c.number}</a></dd>
        <dt>Status</dt><dd><span className={`pill ${statusTone(c.status, c.statusDetail)}`}>{statusText(c.status, c.statusDetail)}</span></dd>
        {c.type && <><dt>Type</dt><dd>{companyType(c.type)}</dd></>}
        {c.incorporatedOn && <><dt>Registered on</dt><dd>{formatRulingDate(c.incorporatedOn)}</dd></>}
        {c.ceasedOn && <><dt>Ended on</dt><dd>{formatRulingDate(c.ceasedOn)}</dd></>}
        {c.address && <><dt>Address</dt><dd>{c.address}</dd></>}
        <dt>Source</dt><dd>Companies House, checked {checkedOn(c.retrievedAt)}</dd>
        <dt>Confirmed by</dt><dd>{c.confirmedBy}, {checkedOn(c.confirmedAt)}</dd>
      </dl>
      {children}
    </div>
  )
}

function Parent({ parent: p, busy, error, retry }: { parent: SupplierParent | null; busy: boolean; error: string | null; retry: ReactNode }) {
  if (!p) return busy ? <Loading label="Looking up the parent in GLEIF…" /> : <NotChecked error={error} retry={retry} />
  return (
    <div className="card supplier-card">
      {p.outcome === 'NoRecord' && <p>GLEIF, the global company ID register, has no record with this company number. Many companies have none, so it may still have a parent.</p>}
      {p.outcome === 'NoneNamed' && <p>GLEIF names no parent. {noParentReason(p.reason)}</p>}
      <dl className="coverage-facts">
        {p.outcome === 'Found' && (
          <>
            <dt>{p.kind === 'Ultimate' ? 'Top parent' : 'Direct parent'}</dt>
            <dd>{p.parentLei ? <a className="link" href={gleifRecord(p.parentLei)} target="_blank" rel="noopener noreferrer">{p.name}</a> : p.name}{p.country ? ` (${p.country})` : ''}</dd>
          </>
        )}
        {p.lei && <><dt>GLEIF record</dt><dd><a className="link" href={gleifRecord(p.lei)} target="_blank" rel="noopener noreferrer">{p.lei}</a>{p.leiStatus === 'LAPSED' ? ', not renewed, so it may be out of date' : ''}</dd></>}
        <dt>Source</dt><dd>GLEIF, checked {checkedOn(p.retrievedAt)}</dd>
      </dl>
      {retry && <div className="cell-actions">{busy ? <span className="form-hint" role="status">Checking…</span> : retry}</div>}
      {error && <p className="form-error" role="alert">Not checked. {error}</p>}
    </div>
  )
}
