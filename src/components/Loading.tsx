/** A loading placeholder shaped like the content that is coming; screen readers hear the label. */
export function Loading({ label, lines = 3, kind = 'block' }: { label: string; lines?: number; kind?: 'block' | 'table' | 'inline' }) {
  return (
    <div className={`loading loading-${kind}`} role="status" aria-live="polite">
      <span className="sr-only">{label}</span>
      {Array.from({ length: kind === 'inline' ? 1 : lines }, (_, i) => <span key={i} className="skeleton-line" aria-hidden="true" />)}
    </div>
  )
}

/** Shown while a page's file loads. */
export const PagePlaceholder = () => <Loading label="Opening the page" lines={6} />
