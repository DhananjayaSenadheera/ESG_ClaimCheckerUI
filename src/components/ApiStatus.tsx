import { useApiHealth, type ApiHealth } from '../api/health'

const LABELS: Record<ApiHealth, string> = {
  checking: 'Checking API…',
  ok: 'API connected',
  down: 'API not reachable',
}

export function ApiStatusView({ health }: { health: ApiHealth }) {
  return (
    <span className={`status ${health}`} role="status">
      <span className="dot" aria-hidden="true" />
      {LABELS[health]}
    </span>
  )
}

export function ApiStatus() {
  return <ApiStatusView health={useApiHealth()} />
}
