import { useEffect, useState, type ComponentType } from 'react'
import { PagePlaceholder } from './Loading'

type Loaded = { page: ComponentType } | { error: unknown }

/**
 * A page in a file of its own, fetched the first time it is opened. Used instead of React's `lazy`, which keeps the
 * placeholder up for at least 0.3 seconds, however fast the file arrives.
 */
export function pageFile(load: () => Promise<ComponentType>): ComponentType {
  let known: Loaded | null = null
  let underway: Promise<Loaded> | null = null

  // Everyone who waits shares one load. A load that failed is forgotten, so the next visit asks again.
  const fetchPage = () => underway ??= load().then(
    (page) => known = { page },
    (error: unknown) => { underway = null; return { error } },
  )

  return function PageFile() {
    const [loaded, setLoaded] = useState(known)
    useEffect(() => {
      if (loaded) return
      let here = true
      void fetchPage().then((result) => { if (here) setLoaded(result) })
      return () => { here = false }
    }, [loaded])

    if (!loaded) return <PagePlaceholder />
    if ('error' in loaded) throw new Error('The page file did not load.', { cause: loaded.error })
    return <loaded.page />
  }
}
