import { useState } from 'react'
import { useLoad } from '../api/companies'
import { calculate, esgUrl, replayScore, type CompanyEsg, type CompanyScore, type ScoreSummary, type TopicScore } from '../api/companyEsg'
import { DataTable } from '../components/DataTable'
import { Loading } from '../components/Loading'
import { Select } from '../components/Select'

const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })
const range = (s: { score: number; upper: number | null }) => (s.upper === null ? '—' : s.score === s.upper ? String(s.score) : `${s.score} to ${s.upper}`)
const tone: Record<string, string> = { Strong: 'tone-ok', Fair: 'tone-warn', Weak: 'tone-bad' }

export function CompanyScoreCard({ companyId, view, editor, onScored }: { companyId: string; view: CompanyEsg; editor: boolean; onScored: () => void }) {
  const [picked, setPicked] = useState('')
  const [opened, setOpened] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const year = picked || String(view.years[0] ?? '')
  const blocked = !view.profile ? 'Choose the industry first.' : !view.profile.ownCompany ? 'Confirm that this is your own company first.' : view.years.length === 0 ? 'Enter some company data first.' : null

  async function run() {
    setBusy(true); setError(null)
    const res = await calculate(companyId, Number(year))
    setBusy(false)
    if (!res.ok) { setError(res.error); return }
    setOpened(null)
    onScored()
  }

  return (
    <section aria-label="Score">
      <h2 className="section-title">Score</h2>
      {editor && (
        <div className="card inline-form">
          <div className="field esg-year"><span id="score-year">Year to score</span>
            <Select labelledBy="score-year" value={year} onChange={setPicked} placeholder="No data yet" disabled={view.years.length === 0} options={view.years.map((y) => ({ value: String(y), label: String(y) }))} /></div>
          <button type="button" className="btn primary" onClick={() => void run()} disabled={busy || !!blocked}>{busy ? 'Working it out…' : 'Work out the score'}</button>
          {blocked && <p className="form-hint esg-why">{blocked}</p>}
          {error && <p className="form-error full" role="alert">{error}</p>}
        </div>
      )}
      {!view.latest ? <div className="empty">No score yet.</div>
        : opened && opened !== view.latest.id ? <Earlier key={opened} companyId={companyId} scoreId={opened} onBack={() => setOpened(null)} />
          : <Score companyId={companyId} s={view.latest} editor={editor} />}
      {view.history.length > 1 && (
        <DataTable label="Scores so far" rows={view.history} rowKey={(h) => h.id} tools={false} columns={[
          { key: 'at', header: 'Worked out', cell: (h: ScoreSummary) => when(h.at) },
          { key: 'year', header: 'Year', align: 'right', cell: (h) => h.year, width: '90px' },
          { key: 'score', header: 'Score', align: 'right', cell: (h) => h.score, width: '90px' },
          { key: 'range', header: 'Could be', align: 'right', cell: (h) => range(h), width: '120px' },
          { key: 'proven', header: 'Proven', align: 'right', cell: (h) => `${h.confidence}%`, width: '100px' },
          { key: 'level', header: 'Level', cell: (h) => h.level, width: '130px' },
          { key: 'open', header: '', width: '110px', cell: (h) => h.id === (opened ?? view.latest?.id) ? <span className="form-hint">Shown</span> : <button type="button" className="btn small" onClick={() => setOpened(h.id)}>Show</button> },
        ]} />
      )}
    </section>
  )
}

function Earlier({ companyId, scoreId, onBack }: { companyId: string; scoreId: string; onBack: () => void }) {
  const [load] = useLoad<CompanyScore>(`${esgUrl(companyId)}/scores/${encodeURIComponent(scoreId)}`)
  if (load.state === 'loading') return <Loading label="Loading the score…" lines={4} />
  if (load.state === 'error') return <p className="form-error" role="alert">{load.error}</p>
  return (
    <>
      <p className="form-notice esg-earlier">This is an earlier score. <button type="button" className="btn small" onClick={onBack}>Show the newest</button></p>
      <Score key={scoreId} companyId={companyId} s={load.data} editor={false} />
    </>
  )
}

function Score({ companyId, s, editor }: { companyId: string; s: CompanyScore; editor: boolean }) {
  return (
    <>
      <div className="card esg-score">
        <div className="esg-number"><span className="tally-n">{s.score}</span><span className="form-hint">out of 100, for {s.year}</span></div>
        <div className="esg-body">
          <p className="esg-level"><strong>{s.level}</strong>{s.provisional && <span className="pill tone-warn">Provisional</span>}</p>
          <div className="esg-bar" role="img" aria-label={`Score ${s.score}${s.upper === null ? '' : `, could be up to ${s.upper}`} out of 100`}>
            <span className="esg-could" style={{ width: `${s.upper ?? s.score}%` }} /><span className="esg-is" style={{ width: `${s.score}%` }} />
          </div>
          <p className="form-hint">
            {s.upper !== null && s.upper > s.score ? `It could be up to ${s.upper} if everything not yet proven turned out well. ` : ''}
            {s.confidence}% of it is proven, from {s.answered} of {s.questions} questions answered.
            {s.provisional && ' Too little is proven to rely on it yet.'}
          </p>
          <p className="esg-checked">
            <span className="pill tone-ok">{s.checked} checked by a second person</span>
            <span className="pill tone-warn">{s.answered - s.checked} only the company’s word</span>
            {s.sentBack > 0 && <span className="pill tone-bad">{s.sentBack} sent back, not counted</span>}
          </p>
          <p className="form-hint">{s.pillars.map((p) => `${p.name} ${p.score}`).join(' · ')}. Worked out {when(s.at)}.</p>
          {editor && <Replay key={s.id} companyId={companyId} scoreId={s.id} />}
        </div>
      </div>
      {s.heldBackBy.length > 0 && (
        <div className="card notice-bad" role="note"><p><strong>The score is held back, whatever the other answers say.</strong></p>
          {s.heldBackBy.map((r) => <p key={r}>{r}</p>)}</div>
      )}
      <DataTable label="Score by topic" rows={s.topics} rowKey={(t) => t.name} tools={false} columns={[
        { key: 'topic', header: 'Topic', cell: (t: TopicScore) => <><span className="claim-text">{t.name}</span>{t.note && <span className="claim-explain">{t.note}</span>}</> },
        { key: 'score', header: 'Score', align: 'right', cell: (t) => t.score, width: '80px' },
        { key: 'range', header: 'Could be', align: 'right', cell: (t) => range(t), width: '110px' },
        { key: 'proven', header: 'Proven', align: 'right', cell: (t) => `${t.confidence}%`, width: '90px' },
        { key: 'checked', header: 'Checked', align: 'right', cell: (t) => (t.answered === 0 ? '—' : `${t.checked} of ${t.answered}`), width: '100px' },
        ...(s.topics[0]?.parts ?? []).map((p, i) => ({ key: `part${i}`, header: p.name, width: '130px', cell: (t: TopicScore) => <span className={`pill ${tone[t.parts[i].strength] ?? 'tone-none'}`}>{t.parts[i].strength}</span> })),
      ]} />
      <div className="esg-next">
        <Steps title="Prove first" hint="Missing answers, better proof or a second person’s check here change the score most." items={s.proveFirst} none="Everything is proven." />
        <Steps title="Improve first" hint="Better results here change the score most." items={s.improveFirst} none="Results are as good as they can be." />
      </div>
    </>
  )
}

function Steps({ title, hint, items, none }: { title: string; hint: string; items: string[]; none: string }) {
  return (
    <div className="card esg-steps">
      <h3 className="card-title">{title}</h3>
      {items.length === 0 ? <p className="form-hint">{none}</p> : <><p className="form-hint">{hint}</p><ol>{items.slice(0, 3).map((i) => <li key={i}>{i}</li>)}</ol></>}
    </div>
  )
}

function Replay({ companyId, scoreId }: { companyId: string; scoreId: string }) {
  const [says, setSays] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function run() {
    setBusy(true)
    const res = await replayScore(companyId, scoreId)
    setBusy(false)
    setSays(!res.ok ? res.error
      : res.data.same ? 'Worked out again from the saved data: the same score.'
        : res.data.parametersChanged ? 'The scoring settings have changed since, so it now comes out differently. The saved score stays as it was.'
          : 'It did not come out the same. Tell an admin.')
  }

  return <p className="esg-replay"><button type="button" className="btn small" onClick={() => void run()} disabled={busy}>{busy ? 'Checking…' : 'Check this score'}</button> {says && <span className="form-hint" role="status">{says}</span>}</p>
}
