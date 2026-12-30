/**
 * One look for the dates regulators publish in different ways ("2023-01-26", "31 August 2022").
 * Anything that is not a whole date is shown as it came.
 */
export function formatRulingDate(raw: string | null | undefined): string {
  if (!raw) return '—'
  const iso = /^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/.exec(raw)
  const words = /^\d{1,2} [A-Za-z]+ \d{4}$/.test(raw)
  const d = iso ? new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3])) : words ? new Date(raw) : null
  return !d || Number.isNaN(d.getTime()) ? raw : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

/** A moment, as the day and the time here. */
export const dateAndTime = (iso: string) => new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })
