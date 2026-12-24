import { describe, expect, it } from 'vitest'
import { curve } from './proofTrail'

const box = (x: number, y: number) => ({ x, y, width: 0.2, height: 0.1 })

describe('the line from a claim to its evidence', () => {
  it('leaves from the edge that faces the evidence', () => {
    expect(curve(box(0.1, 0.1), box(0.5, 0.6), 100, 200)).toEqual({ d: 'M 20.0 40.0 C 20.0 75.5 60.0 75.5 60.0 111.0', tip: [60, 120], turn: 90, size: 9 }) // below: the head points down
    expect(curve(box(0.5, 0.6), box(0.1, 0.1), 100, 200)).toEqual({ d: 'M 60.0 120.0 C 60.0 84.5 20.0 84.5 20.0 49.0', tip: [20, 40], turn: -90, size: 9 }) // above: up
    expect(curve(box(0.1, 0.1), box(0.6, 0.1), 100, 200)).toEqual({ d: 'M 20.0 20.0 C 20.0 4.0 70.0 4.0 70.0 12.0', tip: [70, 20], turn: 90, size: 8 }) // beside it: over the row, not through its words
  })

  it('goes under two boxes at the top of the page, where nothing fits above them', () => {
    expect(curve(box(0.1, 0), box(0.6, 0), 100, 200)).toEqual({ d: 'M 20.0 20.0 C 20.0 38.0 70.0 38.0 70.0 29.0', tip: [70, 20], turn: -90, size: 9 })
  })

  it('keeps going forward in a small gap, and is left out when the boxes almost touch', () => {
    expect(curve(box(0.1, 0.1), box(0.1, 0.25), 100, 200)).toMatchObject({ d: 'M 20.0 40.0 C 20.0 42.5 20.0 42.5 20.0 45.0', size: 5 })
    expect(curve(box(0.1, 0.1), box(0.1, 0.21), 100, 200)).toBeNull()
  })

  it('still joins boxes that are far apart sideways and only a little apart in height', () => {
    expect(curve(box(0.1, 0.1), box(0.6, 0.21), 100, 200)).toMatchObject({ tip: [70, 42], turn: 90 })
  })

  it('is left out when the claim and the evidence are the same words', () => {
    expect(curve(box(0.1, 0.1), box(0.1, 0.1), 100, 200)).toBeNull()
  })
})
