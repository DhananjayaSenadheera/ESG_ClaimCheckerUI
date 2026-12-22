import { useEffect } from 'react'

/** Names the browser tab, for example "Tesco PLC · ESG Claim Checker". */
export function usePageTitle(name: string) {
  useEffect(() => { document.title = `${name} · ESG Claim Checker` }, [name])
}
