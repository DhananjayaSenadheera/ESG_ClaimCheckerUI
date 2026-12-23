import conf from '../deploy/nginx.conf?raw'
import { expect, it } from 'vitest'

// A location with an add_header of its own gets none of the server's, so each must repeat the security headers.
it('sends the security headers with every page and file', () => {
  const blocks = conf.split(/\blocation\b/).slice(1).filter((b) => b.includes('add_header'))
  expect(blocks.length).toBeGreaterThan(0)
  for (const block of blocks) {
    for (const header of ['X-Content-Type-Options nosniff', 'Referrer-Policy same-origin', 'X-Frame-Options DENY']) {
      expect(block, `in location${block.split('{')[0]}`).toContain(`add_header ${header} always;`)
    }
  }
})
