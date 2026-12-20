import { forwardRef, useState, type ChangeEvent } from 'react'

type Props = {
  label: string
  accept: string
  onPick: (file: File | null) => void
  disabled?: boolean
  required?: boolean
  /** The button's words, for example "Choose PDF". */
  button?: string
}

/**
 * A file field that looks like the rest of the app: a normal button and the chosen file's name, in place
 * of the browser's own "Choose file" control. The real file input stays in the label, so it is still
 * reached by keyboard, screen readers and tests.
 */
export const FilePicker = forwardRef<HTMLInputElement, Props>(function FilePicker({ label, accept, onPick, disabled, required, button = 'Choose file' }, ref) {
  const [name, setName] = useState<string | null>(null)

  function change(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0] ?? null
    setName(f?.name ?? null)
    onPick(f)
  }

  return (
    <label className={`field grow file-picker${disabled ? ' disabled' : ''}`}>
      {label}
      <span className="file-row">
        <input ref={ref} className="visually-hidden" type="file" accept={accept} onChange={change} disabled={disabled} aria-required={required ? 'true' : undefined} />
        <span className="btn" aria-hidden="true">{button}</span>
        <span className={name ? 'file-name' : 'file-name empty-name'}>{name ?? 'No file chosen'}</span>
      </span>
    </label>
  )
})
