import { DataTable } from '../components/DataTable'
import { useLoad } from '../api/companies'
import { formatRulingDate } from '../api/dates'
import { Loading } from '../components/Loading'

type RuleView = { code: string; title: string; description: string }
type About = { shortName: string; where: string; kind: string; appliesFrom: string; latest: boolean; next: string; checkedOn: string }
type RuleSetView = { name: string; versionId: string; title: string; source: string; rules: RuleView[]; about?: About | null }

/** Each rule set keeps one colour across the page. A set without one is shown in grey. */
const COLOURS: Record<string, string> = { 'uk-cma-gcc': 'uk', 'eu-empco': 'eu', 'carbon-footprint': 'carbon' }
const colour = (s: RuleSetView) => `rs-${COLOURS[s.name] ?? 'other'}`

/** "2004-03" is a month without a day. */
const appliesFrom = (raw: string) => {
  const month = /^(\d{4})-(\d{2})$/.exec(raw)
  return month ? new Date(Number(month[1]), Number(month[2]) - 1, 1).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }) : formatRulingDate(raw)
}

const Latest = ({ about }: { about: About }) =>
  <span className={`pill ${about.latest ? 'tone-ok' : 'tone-warn'}`}>{about.latest ? 'Latest version' : 'Newer version exists'}</span>

export function RuleSets() {
  const [load] = useLoad<RuleSetView[]>('/api/v1/rule-sets')
  const described = load.state === 'ready' ? load.data.flatMap((s) => (s.about ? [{ ...s, about: s.about }] : [])) : []
  return (
    <>
      <h1 className="title">Rule sets</h1>
      <p className="lead">Every claim is tested against these rules. Each rule answers Met, Failed or Not testable, with a reason.</p>
      {load.state === 'loading' && <Loading label="Loading rule sets…" kind="table" />}
      {load.state === 'error' && <p className="form-error" role="alert">{load.error}</p>}
      {described.length > 0 && (
        <DataTable label="Rule sets at a glance" rows={described} rowKey={(s) => s.name} tools={false} columns={[
          { key: 'set', header: 'Rule set', value: (s) => s.about.shortName, cell: (s) => <a className={`rs-tag ${colour(s)}`} href={`#rs-${s.name}`}>{s.about.shortName}</a>, width: '190px' },
          { key: 'from', header: 'Applies from', value: (s) => s.about.appliesFrom, cell: (s) => appliesFrom(s.about.appliesFrom), width: '130px' },
          { key: 'latest', header: 'Latest?', value: (s) => (s.about.latest ? 'Latest version' : 'Newer version exists'), cell: (s) => <Latest about={s.about} />, width: '140px' },
          { key: 'where', header: 'Where', value: (s) => s.about.where, cell: (s) => s.about.where, width: '110px' },
          { key: 'kind', header: 'Type', value: (s) => s.about.kind, cell: (s) => s.about.kind, width: '170px' },
          { key: 'next', header: 'Good to know', cell: (s) => s.about.next },
        ]} />
      )}
      {load.state === 'ready' && load.data.map((s) => (
        <section key={s.versionId} className={`ruleset ${colour(s)}`} aria-labelledby={`rs-${s.name}`}>
          <h2 id={`rs-${s.name}`} className="section-title rs-title">{s.title}</h2>
          <p className="crumbs">
            {s.about && <>Applies from {appliesFrom(s.about.appliesFrom)} · {s.about.latest ? 'Latest version' : 'Newer version exists'}, checked {formatRulingDate(s.about.checkedOn)} · </>}
            <a className="link" href={s.source} target="_blank" rel="noopener noreferrer">Official source</a>
            {' · '}<span>Our rules: version {s.versionId.split('@')[1]?.split('+')[0] ?? s.versionId}</span>
          </p>
          <DataTable label={`Rules in this set (${s.about?.shortName ?? s.name})`} rows={s.rules} rowKey={(r) => r.code} columns={[
            { key: 'code', header: 'Code', value: (r) => r.code, cell: (r) => <span className={`rs-tag ${colour(s)}`}>{r.code}</span>, width: '90px' },
            { key: 'title', header: 'Rule', value: (r) => r.title, filter: 'text', cell: (r) => r.title, width: '30%' },
            { key: 'description', header: 'What it checks', value: (r) => r.description, filter: 'text', cell: (r) => r.description },
            ...(s.about ? [{ key: 'from', header: 'Applies from', cell: () => appliesFrom(s.about!.appliesFrom), width: '120px' }] : []),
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
