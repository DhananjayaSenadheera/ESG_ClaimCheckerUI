import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useParams } from 'react-router'
import { api, type ApiResult } from '../api/client'
import { canEdit, useLoad } from '../api/companies'
import { dateAndTime, formatRulingDate } from '../api/dates'
import {
  companiesHouseRecord, companyType, gleifRecord, leiNote, newest, noParentReason, parentText, searchWords, statusText, statusTone,
  type Suggestions, type SupplierCompany, type SupplierParent, type SupplierView,
} from '../api/suppliers'
import { useSession } from '../auth/session'
import { DataTable } from '../components/DataTable'
import { Loading } from '../components/Loading'
import { usePageTitle } from '../components/pageTitle'
import { SupplierDecisions, SupplierScreen } from './SupplierScreen'

type Action = 'confirm' | 'withdraw' | 'company'
/** Why something did not work. `step`: the decision it is about, or null when it still matters after another one. */
type Failed = { action: Action; error: string; silent: boolean; lost: boolean; step: number | null }

/** Someone else decided first, or nobody knows whether this was saved: what is there now must be read again. */
const unsure = (status: number) => status === 409 || status === 0 || status >= 500
/** No usable answer came back, so it may have been done all the same. */
const lost = (status: number) => status === 0 || (status >= 500 && status !== 503)

/** The register itself did not answer (our server's 503) or was not asked (429): nothing was saved. */
const registerSilent = (status: number) => status === 503 || status === 429

/**
 * What to say when a check failed. When no usable answer came back, nobody knows whether it was done, and facts that are newer now can
 * be someone else's check. So the page says that, and of when the facts are that it shows.
 */
const checkFailed = (f: { error: string; lost: boolean }, factsAt?: string) =>
  f.lost && factsAt ? `No usable answer came back. ${f.error} What you see is the check of ${dateAndTime(factsAt)}.` : `Not checked. ${f.error}`

const companySaid = (c: SupplierCompany) => `Companies House checked. Status: ${statusText(c.status, c.statusDetail)}.`
const parentSaid = (p: SupplierParent) => (p.outcome === 'Found' ? `Parent company found: ${p.name?.replace(/\.$/, '')}.` : `GLEIF checked. ${parentText(p.outcome, p.name)}.`)

export function SupplierPage() {
  const { id = '' } = useParams()
  return <Supplier key={id} id={id} />
}

function Supplier({ id }: { id: string }) {
  const { session } = useSession()
  const editor = session.state === 'signed-in' && canEdit(session.me.roles)
  const base = `/api/v1/suppliers/${encodeURIComponent(id)}`
  const [load] = useLoad<SupplierView>(base)
  const [changed, setChanged] = useState<SupplierView | null>(null)
  const [busy, setBusy] = useState<Action | null>(null)
  const [failed, setFailed] = useState<Failed | null>(null)
  // Someone else decided after `step`. Kept apart from what failed, so neither hides the other.
  const [conflict, setConflict] = useState<{ step: number; error: string } | null>(null)
  // The last decision made here: what came too late because of it is no news.
  const [mine, setMine] = useState(0)
  /** The confirmation somebody is about to take back. */
  const [asking, setAsking] = useState(0)
  const [picked, setPicked] = useState<string | null>(null)
  // The parent has its own state: it is looked up by itself, and that must neither hide what else happened nor block taking a wrong company back.
  const [parentBusy, setParentBusy] = useState(0)
  const [parentError, setParentError] = useState<{ step: number; error: string; lost: boolean } | null>(null)
  // For a screen reader: which lookup ended, which otherwise only shows as changed text. Its words are made from what is shown, so
  // they never say anything else. Nothing about an earlier decision.
  const [said, setSaid] = useState<{ step: number; about: 'company' | 'parent' } | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const parentHeading = useRef<HTMLHeadingElement>(null)
  const alert = useRef<HTMLParagraphElement>(null)
  const conflictAlert = useRef<HTMLParagraphElement>(null)

  const loaded = load.state === 'ready' ? load.data : null
  // Whichever is newer: the page as it was loaded, or the answer to the last thing done here.
  const view = changed && (!loaded || changed.step >= loaded.step) ? changed : loaded

  const show = useCallback((next: SupplierView) => setChanged((now) => newest(now, next)), [])
  // One about an earlier decision never replaces one about a later one.
  const clash = useCallback((step: number, error: string) => setConflict((now) => (now && now.step > step ? now : { step, error })), [])

  /** Shows what is there now. When that cannot be read either, the page stays as it is. */
  const refresh = useCallback(async () => {
    const now = await api<SupplierView>(base)
    if (now.ok) show(now.data)
    return now.ok ? now.data : null
  }, [base, show])

  const run = useCallback(async (action: Action, seen: number, call: () => Promise<ApiResult<SupplierView>>, number: string | null = null) => {
    setBusy(action); setFailed(null); setSaid(null)
    if (action === 'company') setConflict(null) // a decision takes it away once it is made, see mine
    const res = await call()
    setBusy(null)
    if (res.ok) {
      show(res.data)
      if (action === 'company') setSaid({ step: seen, about: 'company' })
      else setMine(res.data.step)
      return true
    }
    // A check is about one company: once another is confirmed, its failure says nothing any more.
    const failure = { action, error: res.error, silent: registerSilent(res.status), lost: lost(res.status), step: action === 'company' ? seen : null }
    if (res.status === 409) clash(seen, res.error)
    else setFailed(failure)
    setTimeout(() => alert.current?.scrollIntoView?.({ block: 'nearest' }))
    const now = unsure(res.status) ? await refresh() : null
    // Only the answer was lost: what was wanted is there, so nothing went wrong.
    if (action === 'company' || !lost(res.status) || !now || now.step <= seen || (now.company?.number ?? null) !== number) return false
    setFailed((f) => (f === failure ? null : f)); setMine((m) => Math.max(m, now.step))
    return true
  }, [clash, refresh, show])

  const askParent = useCallback(async (step: number) => {
    setParentBusy(step); setSaid(null); setParentError((e) => (e && e.step > step ? e : null))
    const res = await api<SupplierView>(`${base}/parent?step=${step}`, { method: 'POST' })
    setParentBusy((now) => (now === step ? 0 : now))
    if (res.ok) {
      show(res.data)
      setSaid({ step, about: 'parent' })
      return
    }
    if (res.status === 409) clash(step, res.error)
    // A failure about an earlier decision never replaces one about a later one.
    else setParentError((e) => (e && e.step > step ? e : { step, error: res.error, lost: lost(res.status) }))
    if (unsure(res.status)) await refresh()
  }, [base, clash, refresh, show])

  useEffect(() => { if (conflict) conflictAlert.current?.scrollIntoView?.({ block: 'nearest' }) }, [conflict])

  // The parent is part of the answer, so it is looked up without another click: once for each confirmation.
  const asked = useRef(0)
  const missing = editor && view?.company && !view.parent ? view.step : 0
  useEffect(() => {
    if (!missing || asked.current === missing) return
    asked.current = missing
    void askParent(missing)
  }, [missing, askParent])

  usePageTitle(view ? view.name : 'Supplier')
  if (!view) {
    return load.state === 'error'
      ? <><h1 className="title">Supplier</h1><p className="form-error" role="alert">{load.error}</p></>
      : <Loading label="Loading the supplier…" lines={5} />
  }

  /** When the button that was pressed goes away, the keyboard moves to the part that changed. */
  async function decide(action: Action, seen: number, call: () => Promise<ApiResult<SupplierView>>, number: string | null = null) {
    const done = await run(action, seen, call, number)
    setTimeout(() => { if (done || document.activeElement === document.body) heading.current?.focus() })
  }
  const confirm = (companyNumber: string) => { setPicked(companyNumber); return decide('confirm', view.step, () => api<SupplierView>(`${base}/company`, { method: 'PUT', body: { companyNumber, step: view.step } }), companyNumber) }
  // While a decision made here is under way, nobody knows yet whether this comes from that one.
  const changedByOther = conflict && conflict.step >= mine && (busy === null || busy === 'company') ? conflict.error : null
  const problem = (action: Action) => failed?.action === action && (failed.step ?? view.step) === view.step && (
    <p className="form-error" role="alert" ref={alert}>
      {(failed.silent && action !== 'withdraw') || (failed.lost && action === 'company') ? checkFailed(failed, view.company?.retrievedAt) : failed.error}
    </p>
  )

  return (
    <>
      <p className="crumbs"><Link className="link" to="/suppliers">Suppliers</Link> / {view.name}</p>
      <h1 className="title">{view.name}</h1>
      <p className="lead">{view.company ? `Confirmed as ${view.company.legalName}, ${view.company.number}.` : view.step ? 'Not confirmed: the last choice was taken back.' : 'Not confirmed yet: nobody has said which registered company this is.'}</p>
      <p className="sr-only" role="status">{said?.step !== view.step ? '' : said.about === 'company' ? view.company && companySaid(view.company) : view.parent && parentSaid(view.parent)}</p>
      {changedByOther && <p className="form-error" role="alert" ref={conflictAlert}>{changedByOther}</p>}
      {view.company ? (
        <>
          <section aria-label="Registered company">
            <h2 className="section-title" tabIndex={-1} ref={heading}>Registered company</h2>
            <Company company={view.company}>
              {editor && (
                <div className="cell-actions">{/* They stay in place while one works, so the keyboard does not lose them. */}
                  <button type="button" className="btn" aria-disabled={busy !== null} onClick={() => void (busy ?? run('company', view.step, () => api<SupplierView>(`${base}/company/check?step=${view.step}`, { method: 'POST' })))}>
                    {busy === 'company' ? 'Checking…' : 'Check again'}
                  </button>
                  <button type="button" className="btn" aria-disabled={busy !== null} aria-expanded={asking === view.step} onClick={() => { if (!busy) setAsking((a) => (a === view.step ? 0 : view.step)) }}>
                    {busy === 'withdraw' ? 'Taking back…' : 'This is the wrong company'}
                  </button>
                </div>
              )}
              {editor && asking === view.step && (
                <div role="group" aria-label="Take this company back?">
                  <p>Take this company back? What was found and answered under “Public records” is about this company, so you would start again there. Decisions so far stay in the list.</p>
                  <div className="cell-actions supplier-ask">
                    <button type="button" className="btn primary" aria-disabled={busy !== null} onClick={() => { if (busy) return; setAsking(0); void decide('withdraw', view.step, () => api<SupplierView>(`${base}/company?step=${view.step}`, { method: 'DELETE' })) }}>Yes, take it back</button>
                    <button type="button" className="btn" onClick={() => setAsking(0)}>Keep it</button>
                  </div>
                </div>
              )}
              {problem('company')}{problem('withdraw')}{problem('confirm')}
            </Company>
          </section>
          <section aria-label="Parent company">
            <h2 className="section-title" tabIndex={-1} ref={parentHeading}>Parent company</h2>
            <p className="form-hint">From GLEIF, the global company ID register, by the company number.</p>
            <Parent parent={view.parent} busy={parentBusy === view.step} failed={parentError?.step === view.step ? parentError : null}
              onAsk={editor ? () => { if (!view.parent) parentHeading.current?.focus(); void askParent(view.step) } : null} />
          </section>
          <SupplierScreen key={view.step} base={`${base}/screen`} step={view.step} editor={editor} legalName={view.company.legalName} parentAt={view.parent?.retrievedAt} onChanged={refresh} />
        </>
      ) : (
        <section aria-label="Which company is it?">
          <h2 className="section-title" tabIndex={-1} ref={heading}>Which company is it?</h2>
          {editor
            ? <Matches base={base} name={view.name} busy={busy !== null} confirming={busy === 'confirm' ? picked : null} onConfirm={(n) => void confirm(n)}>{problem('confirm')}{problem('withdraw')}{problem('company')}</Matches>
            : <div className="empty">An analyst or admin can look it up and confirm the company.</div>}
        </section>
      )}
      {!view.company && <SupplierDecisions base={`${base}/screen`} />}
    </>
  )
}

type Confirming = { busy: boolean; confirming: string | null; onConfirm: (number: string) => void }

function Matches({ base, name, children, ...confirming }: Confirming & { base: string; name: string; children: ReactNode }) {
  const [words, setWords] = useState(searchWords(name))
  // The count makes "Search" ask again, even for the same words.
  const [search, setSearch] = useState({ words: searchWords(name).length < 2 ? '' : searchWords(name), n: 0 })
  const [said, setSaid] = useState('')
  const field = useRef<HTMLInputElement>(null)
  const ask = (w: string) => { setSaid(''); setSearch((s) => ({ words: searchWords(w), n: s.n + 1 })) }

  return (
    <>
      <p className="form-hint">These are suggestions from Companies House. A similar name can be another company, so compare the number and the address with an invoice or contract.</p>
      <form className="card inline-form registry-search" aria-label="Search Companies House" onSubmit={(e: FormEvent) => { e.preventDefault(); ask(words) }}>
        <label className="field grow">Company name or number<input ref={field} value={words} onChange={(e) => setWords(e.target.value)} maxLength={200} /></label>
        <button type="submit" className="btn" disabled={words.trim().length < 2}>Search</button>
      </form>
      {children}
      {!search.words && <p className="form-hint">Not looked up yet: type at least two characters.</p>}
      <p className="sr-only" role="status">{said}</p>
      {search.words && <Results key={search.n} url={`${base}/matches?q=${encodeURIComponent(search.words)}`} words={search.words} onSaid={setSaid}
        onRetry={() => { field.current?.focus(); ask(search.words) }} {...confirming} />}
    </>
  )
}

function Results({ url, words, busy, confirming, onConfirm, onRetry, onSaid }: Confirming & { url: string; words: string; onRetry: () => void; onSaid: (text: string) => void }) {
  const [load] = useLoad<Suggestions>(url)
  const found = load.state === 'ready' ? load.data.total : null
  useEffect(() => { if (found !== null) onSaid(found === 0 ? 'No match found.' : `${found.toLocaleString('en-GB')} ${found === 1 ? 'suggestion' : 'suggestions'} found.`) }, [found, onSaid])
  if (load.state === 'loading') return <Loading label="Searching Companies House…" kind="table" />
  if (load.state === 'error') return <NotChecked error={load.error} retry={<button type="button" className="btn" onClick={onRetry}>Try again</button>} />
  const { companies, total, retrievedAt } = load.data
  const source = `Companies House, searched ${dateAndTime(retrievedAt)}`
  if (companies.length === 0) return <div className="empty">Companies House has no match for “{words}”. Try the full legal name or the company number. A company from outside the UK is usually not in this register.<br />{source}</div>
  return (
    <>
      <DataTable label={total > companies.length ? `First ${companies.length} of ${total.toLocaleString('en-GB')} suggestions` : 'Suggestions'} rows={companies} rowKey={(c) => c.number} tools={false} columns={[
        { key: 'name', header: 'Registered name', cell: (c) => c.name },
        { key: 'number', header: 'Number', width: '120px', cell: (c) => <a className="link" href={companiesHouseRecord(c.number)} target="_blank" rel="noopener noreferrer">{c.number}</a> },
        { key: 'status', header: 'Status', cell: (c) => <span className={`pill ${statusTone(c.status, c.statusDetail)}`}>{statusText(c.status, c.statusDetail)}</span> },
        { key: 'since', header: 'Registered on', width: '130px', cell: (c) => formatRulingDate(c.incorporatedOn) },
        { key: 'address', header: 'Address', cell: (c) => (c.address ? <span className="cell-address">{c.address}</span> : '—') },
        { key: 'act', header: '', width: '190px', cell: (c) => <button type="button" className="btn small" aria-disabled={busy} aria-label={`${confirming === c.number ? 'Confirming…' : 'Confirm this company:'} ${c.name}, ${c.number}`} onClick={() => { if (!busy) onConfirm(c.number) }}>{confirming === c.number ? 'Confirming…' : 'Confirm this company'}</button> },
      ]} />
      <p className="form-hint">{source}.{total > companies.length ? ' If the right one is not here, search with more of the name or with its number.' : ''}</p>
    </>
  )
}

function NotChecked({ error, retry }: { error: string | null; retry: ReactNode }) {
  return (
    <div className="card supplier-card">
      <span className="pill tone-warn">Not checked</span>
      <p role={error ? 'alert' : undefined}>{error ?? (retry ? 'This was not looked up yet.' : 'Nobody has looked this up yet. An analyst or admin can do it.')}</p>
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
        <dt>Source</dt><dd>Companies House, checked {dateAndTime(c.retrievedAt)}</dd>
        <dt>Confirmed by</dt><dd>{c.confirmedBy}, {dateAndTime(c.confirmedAt)}</dd>
      </dl>
      {children}
    </div>
  )
}

function Parent({ parent: p, busy, failed, onAsk }: { parent: SupplierParent | null; busy: boolean; failed: { error: string; lost: boolean } | null; onAsk: (() => void) | null }) {
  if (!p) return busy ? <Loading label="Looking up the parent in GLEIF…" /> : <NotChecked error={failed?.error ?? null} retry={onAsk && <button type="button" className="btn" onClick={onAsk}>Try again</button>} />
  return (
    <div className="card supplier-card">
      {p.outcome === 'NoRecord' && <p>GLEIF has no record with this company number. Many companies have none, so it may still have a parent.</p>}
      {p.outcome === 'NoneNamed' && <p>GLEIF names no parent. {noParentReason(p.reason)}</p>}
      <dl className="coverage-facts">
        {p.outcome === 'Found' && (
          <>
            <dt>{p.kind === 'Ultimate' ? 'Top parent' : 'Direct parent'}</dt>
            <dd>{p.parentLei ? <a className="link" href={gleifRecord(p.parentLei)} target="_blank" rel="noopener noreferrer">{p.name}</a> : p.name}{p.country ? ` (${p.country})` : ''}</dd>
          </>
        )}
        {p.lei && <><dt>The supplier’s own GLEIF record</dt><dd><a className="link" href={gleifRecord(p.lei)} target="_blank" rel="noopener noreferrer">{p.lei}</a>{leiNote(p.leiStatus)}</dd></>}
        <dt>Source</dt><dd>GLEIF, checked {dateAndTime(p.retrievedAt)}</dd>
      </dl>
      {onAsk && <div className="cell-actions"><button type="button" className="btn" aria-disabled={busy} onClick={() => { if (!busy) onAsk() }}>{busy ? 'Checking…' : 'Check again'}</button></div>}
      {failed && <p className="form-error" role="alert">{checkFailed(failed, p.retrievedAt)}</p>}
    </div>
  )
}
