const MAX_FILE = 25 * 1024 * 1024
const MAX_SENT = 5 * 1024 * 1024
const MAX_SIDE = 2576 // the server's own limit for what Claude can see

const TOO_LARGE = 'This picture is larger than 25 MB. Choose a smaller one.'

export const PICTURE_TYPES = ['image/png', 'image/jpeg', 'image/webp']

/** The one picture in what was dropped. Throws an Error whose message can be shown. */
export function droppedPicture(data: DataTransfer): File {
  if (data.files.length > 1) throw new Error('Drop one picture at a time.')
  const file = data.files[0]
  const folder = Array.from(data.items ?? []).some((i) => i.kind === 'file' && i.webkitGetAsEntry?.()?.isDirectory)
  // Some systems give no type; then the name decides, and preparePicture finds out whether it is true.
  if (!file || folder || !(file.type ? PICTURE_TYPES.includes(file.type) : /\.(png|jpe?g|webp)$/i.test(file.name))) {
    throw new Error('This file cannot be used. Drop a PNG, JPEG or WebP picture.')
  }
  if (file.size > MAX_FILE) throw new Error(TOO_LARGE)
  return file
}

/**
 * The picture drawn again: upright, at most 2,576 pixels a side, as JPEG. This leaves out what a camera
 * writes into a file, such as the place, and a phone's photo becomes small enough to send.
 * Throws an Error whose message can be shown.
 */
export async function preparePicture(file: File): Promise<Blob> {
  if (file.size > MAX_FILE) throw new Error(TOO_LARGE)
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
    pen.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    pen.fillStyle = file.type === 'image/jpeg' ? '#fff' : groundFor(pen, canvas.width, canvas.height)
    pen.globalCompositeOperation = 'destination-over' // behind what is drawn
    pen.fillRect(0, 0, canvas.width, canvas.height)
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

/** What can stand behind see-through artwork, by brightness: white first, as on paper. */
const GROUNDS = [255, 119, 34]

/** JPEG has no see-through parts, so they get the ground that hides the least of the artwork: white letters on white would be gone. */
function groundFor(pen: CanvasRenderingContext2D, width: number, height: number): string {
  const { data } = pen.getImageData(0, 0, width, height)
  const hidden = GROUNDS.map(() => 0)
  for (let i = 0; i < data.length; i += 4) {
    const bright = 0.3 * data[i] + 0.6 * data[i + 1] + 0.1 * data[i + 2]
    GROUNDS.forEach((g, n) => { if (Math.abs(g - bright) < 60) hidden[n] += data[i + 3] })
  }
  const g = GROUNDS[hidden.indexOf(Math.min(...hidden))]
  return `rgb(${g} ${g} ${g})`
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
