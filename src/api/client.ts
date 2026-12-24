/** Small JSON client for the API. Same-origin only; the session cookie rides along automatically. */
export type ApiResult<T> = { ok: true; status: number; data: T } | { ok: false; status: number; error: string; problems?: string[] }

const FALLBACK: Record<number, string> = {
  0: 'Could not reach the server. Check your connection and try again.',
  401: 'Please sign in again.',
  403: 'You do not have access to this.',
  404: 'Not found.',
  413: 'The file is too large. The limit is 50 MB.',
  423: 'Too many failed attempts. Try again in 15 minutes.',
  429: 'Too many attempts. Wait a minute and try again.',
}

/** It was done, so doing it again could do it twice. */
const CUT_OFF = 'The server did this, but its answer was cut off. Reload the page before you try again.'

export async function api<T = unknown>(path: string, init: { method?: string; body?: unknown; form?: FormData; signal?: AbortSignal } = {}): Promise<ApiResult<T>> {
  let res: Response
  let json: unknown = undefined
  try {
    res = await fetch(path, {
      method: init.method ?? 'GET',
      credentials: 'same-origin',
      signal: init.signal,
      // A form (file upload) sets its own multipart content type.
      headers: init.body === undefined ? { Accept: 'application/json' } : { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: init.form ?? (init.body === undefined ? undefined : JSON.stringify(init.body)),
    })
  } catch {
    return { ok: false, status: 0, error: FALLBACK[0] }
  }

  try {
    const text = await res.text()
    if (text || (res.ok && res.status !== 204)) json = JSON.parse(text) // only a 204 has nothing to say
  } catch {
    // The answer was cut off halfway. An error still says enough without its text, but half the data is no data.
    if (res.ok) return { ok: false, status: 0, error: (init.method ?? 'GET') === 'GET' ? FALLBACK[0] : CUT_OFF }
  }

  if (res.ok) return { ok: true, status: res.status, data: json as T }
  const { error: message, problems } = (json ?? {}) as { error?: unknown; problems?: unknown }
  return {
    ok: false,
    status: res.status,
    error: typeof message === 'string' && message.trim() ? message : FALLBACK[res.status] ?? `Something went wrong (${res.status}). Try again.`,
    // Several things to fix at once, such as the rows of an uploaded file.
    ...(Array.isArray(problems) && problems.length > 1 ? { problems: problems.map(String) } : {}),
  }
}
