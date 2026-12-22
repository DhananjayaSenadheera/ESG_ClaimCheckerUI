import { DataTable } from '../components/DataTable'
import { useLoad } from '../api/companies'
import { Loading } from '../components/Loading'

type RuleView = { code: string; title: string; description: string }
type RuleSetView = { name: string; versionId: string; title: string; source: string; rules: RuleView[] }

export function RuleSets() {
  const [load] = useLoad<RuleSetView[]>('/api/v1/rule-sets')
  return (
    <>
      <h1 className="title">Rule sets</h1>
      <p className="lead">Every claim is tested against these rules. Each rule answers Met, Failed or Not testable, with a reason.</p>
      {load.state === 'loading' && <Loading label="Loading rule sets…" kind="table" />}
      {load.state === 'error' && <p className="form-error" role="alert">{load.error}</p>}
      {load.state === 'ready' && load.data.map((s) => (
        <section key={s.versionId} className="ruleset" aria-labelledby={`rs-${s.name}`}>
          <h2 id={`rs-${s.name}`} className="section-title">{s.title}</h2>
          <p className="crumbs">
            <span>Version {s.versionId.split('@')[1]?.split('+')[0] ?? s.versionId}</span>
            {' · '}<a className="link" href={s.source} target="_blank" rel="noopener noreferrer">Source</a>
          </p>
          <DataTable label={`Rules in this set (${s.name})`} rows={s.rules} rowKey={(r) => r.code} columns={[
            { key: 'code', header: 'Code', value: (r) => r.code, cell: (r) => <span className="hash">{r.code}</span>, width: '90px' },
            { key: 'title', header: 'Rule', value: (r) => r.title, filter: 'text', cell: (r) => r.title, width: '30%' },
            { key: 'description', header: 'What it checks', value: (r) => r.description, filter: 'text', cell: (r) => r.description },
          ]} />
        </section>
      ))}
      {load.state === 'ready' && (
        <section className="card ruleset-note" aria-labelledby="rs-not-included">
          <div className="card-head"><span id="rs-not-included">Not a rule set: the EU Green Claims Directive</span></div>
          <p className="ruleset-note-body">
            The proposed directive (COM(2023) 166) was never adopted. The Commission's 2027 work programme of 4 November 2026
            lists it among the proposals it intends to withdraw. Green claims in the EU are tested against the EmpCo Directive
            2024/825 above.{' '}
            <a className="link" href="https://commission.europa.eu/strategy-and-policy/strategy-documents/commission-work-programme/commission-work-programme-2027_en" target="_blank" rel="noopener noreferrer">Work programme 2027</a>
          </p>
        </section>
      )}
    </>
  )
}
