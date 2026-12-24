const MAX_FILE = 25 * 1024 * 1024
const MAX_SENT = 5 * 1024 * 1024
const MAX_SIDE = 2576 // the server's own limit for what Claude can see

/**
 * The picture drawn again: upright, at most 2,576 pixels a side, as JPEG. This leaves out what a camera
 * writes into a file, such as the place, and a phone's photo becomes small enough to send.
 * Throws an Error whose message can be shown.
 */
export async function preparePicture(file: File): Promise<Blob> {
  if (file.size > MAX_FILE) throw new Error('This picture is larger than 25 MB. Choose a smaller one.')
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    throw new Error('Your browser cannot open this picture. Choose a PNG, JPEG or WebP picture.')
  }
  const canvas = document.createElement('canvas')
  try {
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const pen = canvas.getContext('2d')
    if (!pen) throw new Error(NOT_READY)
    pen.fillStyle = backdropFor(file, bitmap) // JPEG has no see-through parts; without this they turn black
    pen.fillRect(0, 0, canvas.width, canvas.height)
    pen.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    for (const quality of [0.9, 0.7]) {
      const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', quality))
      if (!blob) throw new Error(NOT_READY)
      if (blob.size <= MAX_SENT) return blob
    }
    throw new Error('This picture is too large to send. Cut it down to the label and try again.')
  } finally {
    bitmap.close()
    canvas.width = canvas.height = 0 // phones hold on to a canvas's memory otherwise
  }
}

/**
 * White, but middle grey behind see-through artwork with light parts: white letters on white would be gone,
 * and dark words beside them would be gone on a dark ground. On this grey both can be read.
 */
function backdropFor(file: File, bitmap: ImageBitmap): string {
  if (file.type === 'image/jpeg') return '#fff'
  const small = document.createElement('canvas')
  small.width = small.height = 256
  const pen = small.getContext('2d')
  if (!pen) return '#fff'
  pen.drawImage(bitmap, 0, 0, 256, 256)
  const { data } = pen.getImageData(0, 0, 256, 256)
  let [light, seeThrough] = [false, false]
  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3]
    if (alpha < 250) seeThrough = true
    if (alpha > 40 && 0.3 * data[i] + 0.6 * data[i + 1] + 0.1 * data[i + 2] > 180) light = true
  }
  return seeThrough && light ? '#777' : '#fff'
}

const NOT_READY = 'This picture could not be prepared. Try a smaller one.'

/** The server keeps no picture, so the last one sent stays here, in this tab only, for its own check only. */
let kept: { id: string; url: string } | null = null
export const pictureOf = (id: string) => (kept?.id === id ? kept.url : null)
export function keepPicture(id: string, picture: Blob) {
  forgetPicture()
  kept = { id, url: URL.createObjectURL(picture) }
}
/** Without an id, whichever picture is kept: it must not outlive the person's session. */
export function forgetPicture(id?: string) {
  if (id && kept?.id !== id) return
  if (kept) URL.revokeObjectURL(kept.url)
  kept = null
}
