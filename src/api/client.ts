/** Small JSON client for the API. Same-origin only; the session cookie rides along automatically. */
export type ApiResult<T> = { ok: true; status: number; data: T } | { ok: false; status: number; error: string }

const FALLBACK: Record<number, string> = {
  0: 'Could not reach the server. Check your connection and try again.',
  401: 'Please sign in again.',
  403: 'You do not have access to this.',
  404: 'Not found.',
  413: 'The file is too large. The limit is 50 MB.',
  423: 'Too many failed attempts. Try again in 15 minutes.',
  429: 'Too many attempts. Wait a minute and try again.',
}

export async function api<T = unknown>(path: string, init: { method?: string; body?: unknown; form?: FormData } = {}): Promise<ApiResult<T>> {
  let res: Response
  try {
    res = await fetch(path, {
      method: init.method ?? 'GET',
      credentials: 'same-origin',
      // A form (file upload) sets its own multipart content type.
      headers: init.body === undefined ? { Accept: 'application/json' } : { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: init.form ?? (init.body === undefined ? undefined : JSON.stringify(init.body)),
    })
  } catch {
    return { ok: false, status: 0, error: FALLBACK[0] }
  }

  const text = await res.text()
  let json: unknown = undefined
  try { json = text ? JSON.parse(text) : undefined } catch { /* not JSON */ }

  if (res.ok) return { ok: true, status: res.status, data: json as T }
  const message = (json as { error?: unknown } | undefined)?.error
  return {
    ok: false,
    status: res.status,
    error: typeof message === 'string' ? message : FALLBACK[res.status] ?? `Something went wrong (${res.status}). Try again.`,
  }
}
