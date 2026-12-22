import { useEffect } from 'react'

/** Names the browser tab, for example "Tesco PLC · ESG Claim Checker". Does nothing until there is a name. */
export function usePageTitle(name: string | null | undefined) {
  useEffect(() => { if (name) document.title = `${name} · ESG Claim Checker` }, [name])
}
