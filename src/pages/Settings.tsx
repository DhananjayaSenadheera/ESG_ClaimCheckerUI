import { useLoad } from '../api/companies'
import { useSession } from '../auth/session'
import { DataTable } from '../components/DataTable'
import { Loading } from '../components/Loading'

/** setting: where it is changed, for whoever runs the app; null for everyone else. */
type LimitView = { name: string; limit: string; inUse: string | null; setting: string | null }
type LimitsView = { limits: LimitView[]; spendCap: string }

/** Settings: for now, the limits in force and how much of each is used. Admins only. */
export function Settings() {
  const { session } = useSession()
  const admin = session.state === 'signed-in' && session.me.roles.includes('Admin')
  return (
    <>
      <h1 className="title">Settings</h1>
      {admin ? <Limits /> : <p className="lead">Only admins can see the settings.</p>}
    </>
  )
}

function Limits() {
  const [load] = useLoad<LimitsView>('/api/v1/limits')
  const runsTheApp = load.state === 'ready' && load.data.limits.some((l) => l.setting)
  return (
    <section aria-labelledby="limits-title">
      <h2 id="limits-title" className="section-title">Limits</h2>
      <p className="lead">The limits for your workspace, and how much of each is in use now.{load.state === 'ready' && (runsTheApp
        ? ' They are the same for every workspace, and are changed in the server configuration, under the setting shown.'
        : ' To change one, ask whoever provides this app to you.')}</p>
      {load.state === 'loading' && <Loading label="Loading limits…" kind="table" />}
      {load.state === 'error' && <p className="form-error" role="alert">{load.error}</p>}
      {load.state === 'ready' && (
        <>
          <DataTable label="Limits in force" rows={load.data.limits} rowKey={(l) => l.name} tools={false} columns={[
            { key: 'name', header: 'Limit', value: (l) => l.name, cell: (l) => l.name },
            { key: 'limit', header: 'Allowed', width: '110px', align: 'right', cell: (l) => l.limit },
            { key: 'inUse', header: 'In use now', width: '110px', align: 'right', cell: (l) => l.inUse ?? <span className="form-hint">—</span> },
            ...(runsTheApp ? [{ key: 'setting', header: 'Setting', width: '260px', cell: (l: LimitView) => <span className="hash">{l.setting}</span> }] : []),
          ]} />
          <p className="form-hint">{load.data.spendCap}</p>
        </>
      )}
    </section>
  )
}
