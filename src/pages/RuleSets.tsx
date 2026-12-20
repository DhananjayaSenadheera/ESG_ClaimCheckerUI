import { useLoad } from '../api/companies'

type RuleView = { code: string; title: string; description: string }
type RuleSetView = { name: string; versionId: string; title: string; source: string; rules: RuleView[] }

export function RuleSets() {
  const [load] = useLoad<RuleSetView[]>('/api/v1/rule-sets')
  return (
    <>
      <h1 className="title">Rule sets</h1>
      <p className="lead">Every claim is tested against these rules. Each rule answers Met, Failed or Not testable, with a reason.</p>
      {load.state === 'loading' && <p className="lead" role="status">Loading rule sets…</p>}
      {load.state === 'error' && <p className="form-error" role="alert">{load.error}</p>}
      {load.state === 'ready' && load.data.map((s) => (
        <section key={s.versionId} className="ruleset" aria-labelledby={`rs-${s.name}`}>
          <h2 id={`rs-${s.name}`} className="section-title">{s.title}</h2>
          <p className="crumbs">
            <span className="hash" title="Version, with a fingerprint of the rule file">{s.versionId}</span>
            {' · '}<a className="link" href={s.source} target="_blank" rel="noopener noreferrer">Source</a>
          </p>
          <table className="table">
            <thead><tr><th>Rule</th><th>What it checks</th></tr></thead>
            <tbody>
              {s.rules.map((r) => (
                <tr key={r.code}>
                  <td className="rule-code"><span className="hash">{r.code}</span><div>{r.title}</div></td>
                  <td>{r.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
    </>
  )
}
