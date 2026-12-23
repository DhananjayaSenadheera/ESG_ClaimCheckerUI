import { describe, expect, it } from 'vitest'
import { curve } from './proofTrail'

const box = (x: number, y: number) => ({ x, y, width: 0.2, height: 0.1 })

describe('the line from a claim to its evidence', () => {
  it('leaves from the edge that faces the evidence', () => {
    expect(curve(box(0.1, 0.1), box(0.5, 0.6), 100, 200)).toBe('M 20.0 40.0 C 20.0 80.0 60.0 80.0 60.0 120.0') // below
    expect(curve(box(0.5, 0.6), box(0.1, 0.1), 100, 200)).toBe('M 60.0 120.0 C 60.0 80.0 20.0 80.0 20.0 40.0') // above
    expect(curve(box(0.1, 0.1), box(0.6, 0.1), 100, 200)).toBe('M 20.0 20.0 C 20.0 10.0 70.0 10.0 70.0 20.0') // beside it: over the row, not through its words
  })

  it('is left out when the claim and the evidence are the same words', () => {
    expect(curve(box(0.1, 0.1), box(0.1, 0.1), 100, 200)).toBeNull()
  })
})
