import { useState } from 'react'
import { addControversy, removeControversy, updateControversy, type CompanyForm, type Controversy } from '../api/companyEsg'
import { formatRulingDate } from '../api/dates'
import { DataTable } from '../components/DataTable'
import { Select } from '../components/Select'

const empty = { topic: '', severity: '', title: '', date: '', remediatedPercent: '0', source: '' }

/** Things that went wrong at the company, how serious they were and how far they have been put right. */
export function CompanyControversies({ companyId, form, items, editor, onSaved }: { companyId: string; form: CompanyForm; items: Controversy[]; editor: boolean; onSaved: () => void }) {
  const [editing, setEditing] = useState<string | null>(null)
  const [d, setD] = useState(empty)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const topics = form.topics.map((t) => ({ value: t.key, label: t.name }))
  const label = (list: { value: string; label: string }[], v: string) => list.find((x) => x.value === v)?.label ?? v

  function open(c: Controversy | null) {
    setError(null)
    setEditing(c?.id ?? null)
    setD(c ? { ...c, remediatedPercent: String(c.remediatedPercent), source: c.source ?? '' } : empty)
  }

  async function save() {
    setBusy(true); setError(null)
    const body = { topic: d.topic, severity: d.severity, title: d.title.trim(), date: d.date, remediatedPercent: Number(d.remediatedPercent), source: d.source.trim() || null }
    const res = await (editing ? updateControversy(companyId, { id: editing, ...body }) : addControversy(companyId, body))
    setBusy(false)
    if (!res.ok) { setError(res.error); return }
    open(null); onSaved()
  }

  async function remove(c: Controversy) {
    setError(null)
    const res = await removeControversy(companyId, c.id)
    if (!res.ok) { setError(res.error); return }
    if (editing === c.id) open(null)
    onSaved()
  }

  return (
    <section aria-label="Controversies">
      <h2 className="section-title">Controversies</h2>
      <p className="form-hint">Incidents, fines and findings against the company. Upheld advertising rulings linked on the company page are already counted.</p>
      {items.length === 0 ? <div className="empty">None recorded.</div> : (
        <DataTable label="Recorded controversies" rows={items} rowKey={(c) => c.id} tools={false} columns={[
          { key: 'title', header: 'What happened', cell: (c) => <><span className="claim-text">{c.title}</span>{c.source && <span className="claim-explain">{c.source}</span>}</> },
          { key: 'topic', header: 'Topic', cell: (c) => label(topics, c.topic), width: '190px' },
          { key: 'severity', header: 'How serious', cell: (c) => label(form.severities, c.severity), width: '120px' },
          { key: 'date', header: 'Date', cell: (c) => formatRulingDate(c.date), width: '120px' },
          { key: 'done', header: 'Put right', align: 'right', cell: (c) => `${c.remediatedPercent}%`, width: '100px' },
          ...(editor ? [{ key: 'act', header: '', width: '160px', cell: (c: Controversy) => <span className="cell-actions"><button type="button" className="btn small" onClick={() => open(c)}>Edit</button><button type="button" className="btn small" onClick={() => void remove(c)}>Remove</button></span> }] : []),
        ]} />
      )}
      {editor && (
        <form className="card inline-form" aria-label={editing ? 'Edit the controversy' : 'Add a controversy'} onSubmit={(e) => { e.preventDefault(); void save() }}>
          <h3 className="card-title">{editing ? 'Edit the controversy' : 'Add a controversy'}</h3>
          <label className="field grow">What happened<input value={d.title} maxLength={300} onChange={(e) => setD({ ...d, title: e.target.value })} /></label>
          <div className="field esg-pick"><span id="con-topic">Topic</span><Select labelledBy="con-topic" value={d.topic} options={topics} onChange={(topic) => setD({ ...d, topic })} /></div>
          <div className="field esg-pick"><span id="con-severity">How serious</span><Select labelledBy="con-severity" value={d.severity} options={form.severities} onChange={(severity) => setD({ ...d, severity })} /></div>
          <label className="field">Date<input type="date" value={d.date} onChange={(e) => setD({ ...d, date: e.target.value })} /></label>
          <label className="field narrow">Put right, %<input inputMode="numeric" value={d.remediatedPercent} onChange={(e) => setD({ ...d, remediatedPercent: e.target.value.replace(/\D/g, '').slice(0, 3) })} /></label>
          <label className="field grow">Source<input value={d.source} maxLength={500} placeholder="Article, ruling or report" onChange={(e) => setD({ ...d, source: e.target.value })} /></label>
          <button type="submit" className="btn primary" disabled={busy || !d.title.trim() || !d.topic || !d.severity || !d.date || d.remediatedPercent === ''}>{busy ? 'Saving…' : editing ? 'Save' : 'Add'}</button>
          {editing && <button type="button" className="btn" onClick={() => open(null)}>Cancel</button>}
          {error && <p className="form-error full" role="alert">{error}</p>}
        </form>
      )}
    </section>
  )
}
