import { useState } from 'react'
import { useLoad } from '../api/companies'
import { importEu, importOffsets, importSbti, importUk, type RegistrySource, type SbtiSnapshot } from '../api/evidence'
import { useSession } from '../auth/session'
import { DataTable } from '../components/DataTable'
import { FilePicker } from '../components/FilePicker'
import { Loading } from '../components/Loading'

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString() : '—')

type Row = { key: string; name: string; what: string; latest: SbtiSnapshot | null; unit: string }

/** Outside sources the checks use, how fresh each is, and (for admins) fetching a new copy. */
export function Evidence() {
  const { session } = useSession()
  const admin = session.state === 'signed-in' && session.me.roles.includes('Admin')
  const [sbti, reloadSbti] = useLoad<{ latest: SbtiSnapshot | null }>('/api/v1/evidence/sbti')
  const [offsets, reloadOffsets] = useLoad<{ latest: SbtiSnapshot | null }>('/api/v1/evidence/offsets')
  const [registries, reloadRegistries] = useLoad<RegistrySource[]>('/api/v1/evidence/registries')

  const reg = (source: string) => (registries.state === 'ready' ? registries.data.find((r) => r.source === source)?.latest ?? null : null)
  const rows: Row[] = sbti.state === 'ready' ? [
    { key: 'sbti', name: 'SBTi target dashboard', what: 'Company targets: validated, committed or removed', latest: sbti.data.latest, unit: 'companies' },
    ...(registries.state === 'ready' ? [
      { key: 'eu-em', name: 'EU ETS verified emissions', what: 'Verified emissions per installation, by year', latest: reg('EU ETS verified emissions'), unit: 'figures' },
      { key: 'eu-op', name: 'EU ETS operators', what: 'Each installation and the company that holds its account', latest: reg('EU ETS operators'), unit: 'installations' },
      { key: 'uk', name: 'UK ETS compliance report', what: 'Installations, account holders and verified emissions, by year', latest: reg('UK ETS compliance report'), unit: 'installations' },
    ] : []),
    ...(offsets.state === 'ready' ? [{ key: 'offsets', name: 'Carbon offset registries', what: 'Carbon credits retired in Verra, Gold Standard and five other registries, collected by CarbonPlan (OffsetsDB)', latest: offsets.data.latest, unit: 'retirements' }] : []),
  ] : []

  return (
    <>
      <h1 className="title">Evidence</h1>
      <p className="lead">Outside sources each check compares claims against. Every download is kept whole with its date and fingerprint, so a check can always show exactly which data it used.</p>
      {sbti.state === 'loading' && <Loading label="Loading the evidence sources…" kind="table" />}
      {sbti.state === 'error' && <p className="form-error" role="alert">{sbti.error}</p>}
      {sbti.state === 'ready' && (
        <DataTable label="Outside evidence sources" tools={false} rows={rows} rowKey={(r) => r.key} columns={[
          { key: 'name', header: 'Source', cell: (r) => <><strong>{r.name}</strong><span className="claim-meta">{r.what}</span></> },
          { key: 'fetched', header: 'Fetched', cell: (r) => (r.latest ? when(r.latest.retrievedAt) : 'Not fetched yet'), width: '190px' },
          { key: 'updated', header: 'Source data of', cell: (r) => when(r.latest?.sourceUpdatedAt ?? null), width: '190px' },
          { key: 'rows', header: 'Rows', align: 'right', cell: (r) => r.latest ? `${r.latest.rows.toLocaleString()} ${r.unit}` : '—', width: '170px' },
        ]} />
      )}
      {offsets.state === 'error' && <p className="form-error" role="alert">{offsets.error}</p>}
      {registries.state === 'error' && <p className="form-error" role="alert">{registries.error}</p>}
      {admin && (
        <>
          <UpdateCard title="Update the SBTi data" fetchLabel="Fetch the latest SBTi file" onDone={reloadSbti}
            fetch={async () => { const r = await importSbti(); return r.ok ? { ok: true, msg: `Stored ${r.data.rows.toLocaleString()} companies from the SBTi file.` } : { ok: false, msg: r.error } }}
            uploads={[{ label: 'Or upload the SBTi “data by company” file (.xlsx)', accept: '.xlsx', button: 'Choose .xlsx' }]}
            upload={async ([f]) => { const r = await importSbti(f); return r.ok ? { ok: true, msg: `Stored ${r.data.rows.toLocaleString()} companies from the SBTi file.` } : { ok: false, msg: r.error } }}
            empty={sbti.state === 'ready' && sbti.data.latest === null ? 'No SBTi data yet. Fetch it once, then match each company on its page.' : null} />
          <UpdateCard title="Update the EU ETS registry" fetchLabel="Fetch the EU registry files" onDone={reloadRegistries}
            fetch={async () => { const r = await importEu(); return r.ok ? { ok: true, msg: 'Stored the EU verified emissions and operators files.' } : { ok: false, msg: r.error } }}
            uploads={[
              { label: 'Or upload verified emissions (.xlsx)', accept: '.xlsx', button: 'Choose .xlsx' },
              { label: 'and operators (.csv or .csv.gz)', accept: '.csv,.gz', button: 'Choose file' },
            ]}
            upload={async ([e, o]) => { const r = await importEu(e, o); return r.ok ? { ok: true, msg: 'Stored the EU registry files.' } : { ok: false, msg: r.error } }}
            empty={null} />
          <UpdateCard title="Update the UK ETS registry" fetchLabel="Fetch the UK compliance report" onDone={reloadRegistries}
            fetch={async () => { const r = await importUk(); return r.ok ? { ok: true, msg: `Stored ${r.data.rows.toLocaleString()} UK installations.` } : { ok: false, msg: r.error } }}
            uploads={[{ label: 'Or upload the UK compliance report (.xlsx)', accept: '.xlsx', button: 'Choose .xlsx' }]}
            upload={async ([f]) => { const r = await importUk(f); return r.ok ? { ok: true, msg: `Stored ${r.data.rows.toLocaleString()} UK installations.` } : { ok: false, msg: r.error } }}
            empty={null} />
          <UpdateCard title="Update the carbon offset registries" fetchLabel="Fetch the offsets file" onDone={reloadOffsets}
            fetch={async () => { const r = await importOffsets(); return r.ok ? { ok: true, msg: `Stored ${r.data.rows.toLocaleString()} retirements.` } : { ok: false, msg: r.error } }}
            uploads={[{ label: 'Or upload the OffsetsDB file (.zip)', accept: '.zip', button: 'Choose .zip' }]}
            upload={async ([f]) => { const r = await importOffsets(f); return r.ok ? { ok: true, msg: `Stored ${r.data.rows.toLocaleString()} retirements.` } : { ok: false, msg: r.error } }}
            empty={null} />
        </>
      )}
    </>
  )
}

type Result = { ok: boolean; msg: string }

/** One source's update box: fetch from the website, or upload the file(s) by hand. */
function UpdateCard({ title, fetchLabel, fetch, uploads, upload, onDone, empty }: {
  title: string; fetchLabel: string; fetch: () => Promise<Result>
  uploads: { label: string; accept: string; button: string }[]; upload: (files: (File | undefined)[]) => Promise<Result>
  onDone: () => void; empty: string | null
}) {
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<Result | null>(null)
  const [files, setFiles] = useState<(File | undefined)[]>([])

  async function run(job: () => Promise<Result>) {
    setBusy(true); setResult(null)
    const r = await job()
    setBusy(false); setResult(r)
    if (r.ok) { setFiles([]); onDone() }
  }

  const single = uploads.length === 1
  return (
    <section className="card inline-form" aria-label={title}>
      <h2 className="card-title">{title}</h2>
      <button type="button" className="btn primary" disabled={busy} onClick={() => void run(fetch)}>{busy ? 'Working…' : fetchLabel}</button>
      {uploads.map((u, i) => (
        <FilePicker key={u.label} label={u.label} accept={u.accept} button={u.button} disabled={busy}
          onPick={(f) => {
            const next = [...files]; next[i] = f ?? undefined; setFiles(next)
            if (single && f) void run(() => upload([f]))
          }} />
      ))}
      {!single && <button type="button" className="btn" disabled={busy || files.filter(Boolean).length === 0} onClick={() => void run(() => upload(files))}>Upload</button>}
      {empty && <p className="form-hint full">{empty}</p>}
      {result && <p className={result.ok ? 'form-notice full' : 'form-error full'} role={result.ok ? 'status' : 'alert'}>{result.msg}</p>}
    </section>
  )
}
