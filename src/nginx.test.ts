import file from '../deploy/nginx.conf?raw'
import { expect, it } from 'vitest'

const conf = file.replace(/^\s*#.*$/gm, '')

// A location with an add_header of its own gets none of the server's, so each must repeat the security headers. The first block is the server itself.
it('sends the security headers with every page and file', () => {
  const blocks = conf.split(/\blocation\b/).filter((b) => b.includes('add_header'))
  expect(blocks.length).toBeGreaterThan(0)
  for (const block of blocks) {
    for (const header of ['X-Content-Type-Options nosniff', 'Referrer-Policy same-origin', 'X-Frame-Options DENY']) {
      expect(block, `in ${block.split('{')[0]}`).toContain(`add_header ${header} always;`)
    }
  }
})

it("compresses the app's own files, but not API answers", () => {
  expect(conf).toMatch(/^\s*gzip on;/m)
  const types = /^\s*gzip_types ([^;]+);/m.exec(conf)?.[1].split(/\s+/) ?? []
  expect(types).toEqual(expect.arrayContaining(['text/css', 'application/javascript']))
  const proxied = conf.split(/\blocation\b/).filter((b) => b.includes('proxy_pass'))
  expect(proxied).toHaveLength(3)
  for (const block of proxied) expect(block).toContain('gzip off;')
})
