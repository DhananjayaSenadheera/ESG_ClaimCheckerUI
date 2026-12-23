import file from '../deploy/nginx.conf?raw'
import { expect, it } from 'vitest'

const conf = file.replace(/^\s*#.*$/gm, '')

// A location with an add_header of its own gets none of the server's, so each must repeat the security headers.
it('sends the security headers with every page and file', () => {
  const [server, ...locations] = conf.split(/\blocation\b/)
  for (const block of [server, ...locations.filter((b) => b.includes('add_header'))]) {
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

// The API's container can come back at another address. A name in proxy_pass is looked up only once, when nginx starts.
it("keeps looking up the API's address", () => {
  expect(conf).toMatch(/^resolver 127\.0\.0\.11 valid=\d+s/m)
  expect(conf).toMatch(/^resolver_timeout \ds;/m) // by default a lookup that gets no answer blocks the next one for 30 s
  expect(conf).toMatch(/^upstream api \{[^}]*\bzone api [^}]*server api:8080 resolve;/m)
  expect(conf.match(/proxy_pass [^;]+/g)).toEqual(['proxy_pass http://api', 'proxy_pass http://api', 'proxy_pass http://api/health'])
})
