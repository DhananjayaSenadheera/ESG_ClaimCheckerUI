// Fails when the script a first visit downloads (the app plus one page) grows past the limit. Run after `npm run build`.
import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'

const LIMIT_KB = 200
const manifest = JSON.parse(readFileSync('dist/.vite/manifest.json', 'utf8'))

/** A built file and everything it needs at once. */
const needs = (key, seen = new Set()) => {
  if (!seen.has(key)) {
    seen.add(key)
    for (const next of manifest[key].imports ?? []) needs(next, seen)
  }
  return seen
}
const kb = (keys) => [...keys].reduce((sum, k) => sum + gzipSync(readFileSync(`dist/${manifest[k].file}`)).length, 0) / 1024

const pages = Object.keys(manifest).filter((k) => k.startsWith('src/pages/') && manifest[k].isDynamicEntry)
if (pages.length === 0) throw new Error('No pages found in the build: every page should load on demand.')

const sizes = pages.map((p) => [p, kb(needs(p, needs('index.html')))]).sort((a, b) => b[1] - a[1])
for (const [page, size] of sizes) console.log(`${size.toFixed(0).padStart(5)} KB  ${page}`)
if (sizes[0][1] > LIMIT_KB) {
  console.error(`The largest first visit is over ${LIMIT_KB} KB of compressed script.`)
  process.exit(1)
}
