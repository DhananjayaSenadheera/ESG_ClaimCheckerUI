import { Link } from 'react-router'
import type { AwaitingSignOff } from '../api/checks'
import { useLoad } from '../api/companies'
import { DataTable } from '../components/DataTable'
import { Loading } from '../components/Loading'

/** Checks waiting for a reviewer, oldest first. */
export function SignOff() {
  const [load] = useLoad<AwaitingSignOff[]>('/api/v1/checks/awaiting-sign-off')
  return (
    <>
      <h1 className="title">Sign-off</h1>
      <p className="lead">Finished checks wait here for a reviewer. Someone other than the person who started a check signs it off, or sends it back with a note. Only signed-off checks can be exported.</p>
      {load.state === 'loading' && <Loading label="Loading checks waiting for a reviewer…" kind="table" />}
      {load.state === 'error' && <p className="form-error" role="alert">{load.error}</p>}
      {load.state === 'ready' && (
        <DataTable label="Checks waiting for a reviewer" rows={load.data} rowKey={(r) => r.checkId} initialSort={{ key: 'started', dir: 'asc' }}
          empty="No checks are waiting for sign-off." columns={[
            { key: 'company', header: 'Company', value: (r) => r.company, filter: 'select', cell: (r) => <Link className="link" to={`/companies/${r.companyId}`}>{r.company}</Link> },
            { key: 'report', header: 'Report', value: (r) => r.report, filter: 'text', cell: (r) => `${r.report} (${r.year})` },
            { key: 'claims', header: 'Claims', value: (r) => r.claims, align: 'right', width: '90px', cell: (r) => r.claims },
            { key: 'by', header: 'Started by', value: (r) => r.startedBy, filter: 'select', width: '220px', cell: (r) => r.startedBy },
            { key: 'started', header: 'Started', value: (r) => r.startedAt, width: '180px', cell: (r) => new Date(r.startedAt).toLocaleString() },
            { key: 'open', header: '', width: '120px', cell: (r) => <Link className="btn small" to={`/checks/${r.checkId}`}>Review</Link> },
          ]} />
      )}
    </>
  )
}
