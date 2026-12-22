import { useMemo } from 'react'
import { Link, useSearchParams } from 'react-router'
import { stateLabel, VERDICTS, type CheckView } from '../api/checks'
import { compareClaims, type ChangeKind, type ClaimChange } from '../api/compare'
import { useLoad } from '../api/companies'
import { DataTable } from '../components/DataTable'
import { Select } from '../components/Select'

type CompanySummary = { id: string; name: string }
type CompanyCheck = { checkId: string; reportId: string; report: string; year: number; state: string; startedAt: string; claims: number }

const verdictLabel = (v: string) => VERDICTS.find((x) => x.verdict === v)?.label ?? v
const BANDS = ['High', 'Medium', 'Low'] as const
const KIND_ORDER: ChangeKind[] = ['Verdict changed', 'Score changed', 'New', 'Dropped', 'Same']
const when = (iso: string) => new Date(iso).toLocaleDateString()

/** Two checks of the same company side by side: how the verdicts and scores moved, and which claims are new or gone. */
export function Compare() {
  const [params, setParams] = useSearchParams()
  const company = params.get('company') ?? ''
  const [companies] = useLoad<CompanySummary[]>('/api/v1/companies')
  const [checks] = useLoad<CompanyCheck[]>(company ? `/api/v1/companies/${encodeURIComponent(company)}/checks` : '')
  const list = checks.state === 'ready' && company ? checks.data : []
  // Defaults: the newest check against the one before it.
  const b = params.get('b') ?? list[0]?.checkId ?? ''
  const a = params.get('a') ?? list.find((c) => c.checkId !== b)?.checkId ?? ''
  const set = (k: string, v: string) => { const n = new URLSearchParams(params); n.set(k, v); if (k === 'company') { n.delete('a'); n.delete('b') } setParams(n) }
  const option = (c: CompanyCheck) => ({ value: c.checkId, label: `${c.report} (${c.year}) · ${when(c.startedAt)} · ${c.claims} claims` })

  return (
    <>
      <h1 className="title">Compare checks</h1>
      <p className="lead">Two checks of the same company side by side, for example last year's report against this year's.</p>
      <section className="card compare-pick" aria-label="Choose the checks">
        <div className="field grow"><span id="cmp-company">Company</span>
          <Select labelledBy="cmp-company" value={company} placeholder="Choose a company…" onChange={(v) => set('company', v)}
            options={companies.state === 'ready' ? companies.data.map((c) => ({ value: c.id, label: c.name })) : []} />
        </div>
        <div className="field grow"><span id="cmp-a" className="side-label earlier">Earlier check</span>
          <Select labelledBy="cmp-a" value={a} placeholder="Choose…" disabled={list.length < 2} onChange={(v) => set('a', v)} options={list.filter((c) => c.checkId !== b).map(option)} />
        </div>
        <div className="field grow"><span id="cmp-b" className="side-label later">Later check</span>
          <Select labelledBy="cmp-b" value={b} placeholder="Choose…" disabled={list.length < 1} onChange={(v) => set('b', v)} options={list.filter((c) => c.checkId !== a).map(option)} />
        </div>
      </section>
      {company && checks.state === 'ready' && list.length < 2 && (
        <div className="empty">This company has {list.length === 0 ? 'no finished checks' : 'one finished check'}. Run another check, for example on a newer report, to compare.</div>
      )}
      {a && b && <Comparison a={a} b={b} />}
    </>
  )
}

function Comparison({ a, b }: { a: string; b: string }) {
  const [la] = useLoad<CheckView>(`/api/v1/checks/${encodeURIComponent(a)}`)
  const [lb] = useLoad<CheckView>(`/api/v1/checks/${encodeURIComponent(b)}`)
  const changes = useMemo(() => (la.state === 'ready' && lb.state === 'ready' ? compareClaims(la.data.claims, lb.data.claims) : []), [la, lb])
  if (la.state === 'error' || lb.state === 'error') return <p className="form-error" role="alert">{la.state === 'error' ? la.error : lb.state === 'error' ? lb.error : ''}</p>
  if (la.state !== 'ready' || lb.state !== 'ready') return <div className="card skeleton tall" role="status" aria-label="Loading the two checks" />
  const A = la.data, B = lb.data
  const count = (c: CheckView, v: string) => c.claims.filter((x) => x.verdict === v).length
  const band = (c: CheckView, x: string) => c.claims.filter((y) => y.score?.band === x).length
  const scored = (c: CheckView) => c.claims.some((y) => y.score)
  const unscored = [!scored(A) && A.claims.length > 0 && 'earlier', !scored(B) && B.claims.length > 0 && 'later'].filter(Boolean)
  const kinds = Object.fromEntries(KIND_ORDER.map((k) => [k, changes.filter((c) => c.kind === k).length])) as Record<ChangeKind, number>
  const rows = [...changes].sort((x, y) => KIND_ORDER.indexOf(x.kind) - KIND_ORDER.indexOf(y.kind))
  return (
    <>
      <div className="compare-heads">
        <CheckHead label="Earlier" c={A} />
        <CheckHead label="Later" c={B} />
      </div>
      <ul className="kpis compare-kinds" aria-label="What changed">
        {KIND_ORDER.map((k) => (
          <li key={k} className={`kpi${k === 'Verdict changed' && kinds[k] > 0 ? ' warn' : ''}`}><div className="kpi-body"><span className="kpi-n">{kinds[k]}</span><span className="kpi-label">{k}</span></div></li>
        ))}
      </ul>
      <section className="card" aria-labelledby="cmp-verdicts">
        <div className="card-head"><span id="cmp-verdicts">Verdicts and risk bands, earlier against later</span></div>
        <table className="compare-table">
          <thead><tr><th scope="col">Measure</th><th scope="col"><span className="side-label earlier">Earlier</span></th><th scope="col"><span className="side-label later">Later</span></th><th scope="col">Change</th></tr></thead>
          <tbody>
            <tr><th scope="row">Claims</th><td className="side-earlier">{A.claims.length}</td><td className="side-later">{B.claims.length}</td><Delta d={B.claims.length - A.claims.length} /></tr>
            {VERDICTS.map((v) => (
              <tr key={v.verdict}><th scope="row">{v.label}</th><td className="side-earlier">{count(A, v.verdict)}</td><td className="side-later">{count(B, v.verdict)}</td>
                <Delta d={count(B, v.verdict) - count(A, v.verdict)} good={v.verdict === 'Supported' ? 'up' : v.verdict === 'Contradicted' || v.verdict === 'NotSupported' ? 'down' : undefined} /></tr>
            ))}
            {BANDS.map((x) => (
              <tr key={x}><th scope="row">Risk band: {x}</th><td className="side-earlier">{scored(A) ? band(A, x) : '—'}</td><td className="side-later">{scored(B) ? band(B, x) : '—'}</td>
                {scored(A) && scored(B) ? <Delta d={band(B, x) - band(A, x)} good={x === 'Low' ? 'up' : 'down'} /> : <td className="delta">—</td>}</tr>
            ))}
          </tbody>
        </table>
        {unscored.length > 0 && <p className="form-hint compare-note">{unscored.length === 2 ? 'Neither check has scores' : `The ${unscored[0]} check has no scores`}, so scores and risk bands are not compared.</p>}
      </section>
      <DataTable<ClaimChange>
        label="How each claim changed"
        rows={rows}
        rowKey={(r) => `${r.a?.key ?? ''}|${r.b?.key ?? ''}`}
        empty="Neither check has claims."
        columns={[
          { key: 'kind', header: 'Change', value: (r) => r.kind, filter: 'select', width: '150px', cell: (r) => <span className={`pill change-${r.kind.replace(' ', '-')}`}>{r.kind}</span> },
          { key: 'claim', header: 'Claim', value: (r) => (r.b ?? r.a)!.claim, filter: 'text', cell: (r) => (r.b ?? r.a)!.claim },
          { key: 'verdict', header: 'Verdict, earlier → later', width: '260px', cell: (r) => <><span className="side-earlier">{r.a ? verdictLabel(r.a.verdict) : '—'}</span> → <span className="side-later">{r.b ? verdictLabel(r.b.verdict) : '—'}</span></> },
          { key: 'score', header: 'Score, earlier → later', width: '170px', cell: (r) => <><span className="side-earlier">{r.a?.score?.value ?? '—'}</span> → <span className="side-later">{r.b?.score?.value ?? '—'}</span></> },
          { key: 'pages', header: 'Pages', width: '110px', cell: (r) => <><span className="side-earlier">{r.a?.page ?? '—'}</span> / <span className="side-later">{r.b?.page ?? '—'}</span></> },
        ]}
      />
    </>
  )
}

function CheckHead({ label, c }: { label: string; c: CheckView }) {
  return (
    <section className={`card compare-head ${label.toLowerCase()}`} aria-label={`${label} check`}>
      <div className="card-head"><span className={`side-label ${label.toLowerCase()}`}>{label}</span><span className={`pill check-state s-${c.state}`}>{stateLabel(c.state)}</span></div>
      <div className="compare-head-body">
        <Link className="link" to={`/checks/${c.id}`}>{c.subject ? `${c.subject.report} (${c.subject.year})` : 'Open the check'}</Link>
        <span className="form-hint">Checked {new Date(c.startedAt).toLocaleString()} · {c.claims.length} claims</span>
      </div>
    </section>
  )
}

function Delta({ d, good }: { d: number; good?: 'up' | 'down' }) {
  const tone = d === 0 || !good ? '' : (d > 0) === (good === 'up') ? ' better' : ' worse'
  return <td className={`delta${tone}`}>{d > 0 ? `+${d}` : d === 0 ? '0' : `${d}`}</td>
}
