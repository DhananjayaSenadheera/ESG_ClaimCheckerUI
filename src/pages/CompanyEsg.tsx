import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { canSignOff } from '../api/checks'
import { canEdit, useLoad, type CompanyDetail } from '../api/companies'
import { esgUrl, saveProfile, type CompanyEsg as View, type CompanyForm } from '../api/companyEsg'
import { useSession } from '../auth/session'
import { Loading } from '../components/Loading'
import { usePageTitle } from '../components/pageTitle'
import { Select } from '../components/Select'
import { CompanyAnswers } from './CompanyAnswers'
import { CompanyControversies } from './CompanyControversies'
import { CompanyScoreCard } from './CompanyScoreCard'

/** A company's own ESG data, and the self-assessment made from it. */
export function CompanyEsg() {
  const { id = '' } = useParams()
  const { session } = useSession()
  const editor = session.state === 'signed-in' && canEdit(session.me.roles)
  const [company] = useLoad<CompanyDetail>(`/api/v1/companies/${encodeURIComponent(id)}`)
  const reviewer = session.state === 'signed-in' && canSignOff(session.me.roles)
  // The questions depend on the company's industry.
  const [form, reloadForm] = useLoad<CompanyForm>(`/api/v1/company-data/questions?companyId=${encodeURIComponent(id)}`)
  const [load, reload] = useLoad<View>(esgUrl(id))
  const name = company.state === 'ready' ? company.data.name : ''
  usePageTitle(name ? `ESG score: ${name}` : 'ESG score')

  for (const l of [company, form, load])
    if (l.state === 'error') return <><h1 className="title">ESG score</h1><p className="form-error" role="alert">{l.error}</p></>
  if (company.state !== 'ready' || form.state !== 'ready' || load.state !== 'ready') return <Loading label="Loading the ESG score…" lines={6} />
  const v = load.data

  return (
    <>
      <p className="crumbs"><Link className="link" to="/companies">Companies</Link> / <Link className="link" to={`/companies/${id}`}>{name}</Link> / ESG score</p>
      <h1 className="title">ESG score</h1>
      <p className="lead">A self-assessment of your own company, from the data you enter. It is not an ESG rating, and it is not for scoring other companies.</p>
      {!v.ready && <div className="empty">Scores are not set up on this server yet. You can still enter the data.</div>}
      {v.ready && editor && <Setup key={v.profile?.decidedAt ?? 'new'} companyId={id} view={v} onSaved={() => { reload(); reloadForm() }} />}
      {v.ready && <CompanyScoreCard companyId={id} view={v} editor={editor} onScored={reload} />}
      <CompanyAnswers companyId={id} form={form.data} years={v.years} editor={editor} reviewer={reviewer} onSaved={reload} />
      <CompanyControversies companyId={id} form={form.data} items={v.controversies} editor={editor} onSaved={reload} />
    </>
  )
}

function Setup({ companyId, view, onSaved }: { companyId: string; view: View; onSaved: () => void }) {
  const [industry, setIndustry] = useState(view.profile?.industry ?? '')
  const [own, setOwn] = useState(view.profile?.ownCompany ?? false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const changed = industry !== (view.profile?.industry ?? '') || own !== (view.profile?.ownCompany ?? false)

  async function save() {
    setBusy(true); setError(null)
    const res = await saveProfile(companyId, industry, own)
    setBusy(false)
    if (!res.ok) { setError(res.error); return }
    onSaved()
  }

  return (
    <form className="card inline-form" aria-label="About the company" onSubmit={(e) => { e.preventDefault(); void save() }}>
      <h2 className="card-title">About the company</h2>
      <div className="field grow"><span id="esg-industry">Industry</span>
        <Select labelledBy="esg-industry" value={industry} onChange={setIndustry} placeholder="Choose the closest one" options={view.industries} /></div>
      <label className="esg-own"><input type="checkbox" checked={own} onChange={(e) => setOwn(e.target.checked)} /> This is my own company, or I act for it</label>
      <button type="submit" className="btn primary" disabled={busy || !industry || !changed}>{busy ? 'Saving…' : 'Save'}</button>
      {error && <p className="form-error full" role="alert">{error}</p>}
    </form>
  )
}
