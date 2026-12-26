import { useEffect, useEffectEvent, useState, type RefObject } from 'react'

/**
 * Files dragged onto the page. Those dropped in the area go to `onDrop`; dropped anywhere else they do nothing,
 * where the browser would open the file and leave the page. Dragged text is left to the browser.
 * Returns whether files are over the area now.
 */
export function useFileDrop(area: RefObject<HTMLElement | null>, onDrop: (data: DataTransfer) => void, off: boolean): boolean {
  const [over, setOver] = useState(false)
  const takes = useEffectEvent((e: DragEvent) => !off && e.target instanceof Node && !!area.current?.contains(e.target))
  const drop = useEffectEvent(onDrop)
  useEffect(() => {
    // The files themselves can be read on drop only; until then the browser says no more than that there are some.
    const files = (e: DragEvent) => (e.dataTransfer?.types.includes('Files') ? e.dataTransfer : null)
    let last: EventTarget | null = null // the element the drag came into last
    function onOver(e: DragEvent) {
      const data = files(e)
      if (!data) return
      e.preventDefault()
      last = e.target
      const mine = takes(e)
      data.dropEffect = mine ? 'copy' : 'none'
      setOver(mine)
    }
    function onLeave(e: DragEvent) {
      // Between two elements the new one is entered first. Some browsers do not name it here, so relatedTarget is no help.
      if (e.target === last) setOver(false)
    }
    function onEnd(e: DragEvent) {
      setOver(false)
      const data = files(e)
      if (!data) return
      e.preventDefault()
      if (takes(e)) drop(data)
    }
    window.addEventListener('dragenter', onOver)
    window.addEventListener('dragover', onOver)
    window.addEventListener('dragleave', onLeave)
    window.addEventListener('drop', onEnd)
    return () => {
      window.removeEventListener('dragenter', onOver)
      window.removeEventListener('dragover', onOver)
      window.removeEventListener('dragleave', onLeave)
      window.removeEventListener('drop', onEnd)
    }
  }, [])
  // A cancelled drag can end without a word, but the pointer moves again only once it is over.
  useEffect(() => {
    if (!over) return
    const end = () => setOver(false)
    window.addEventListener('pointermove', end)
    return () => window.removeEventListener('pointermove', end)
  }, [over])
  return over && !off
}
