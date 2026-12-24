/** The person asked their device for less motion. */
export const calm = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

/** How long an arrow head is, in pixels. */
export const TIP = 9

/** A line for FlowLine: the path stops where the arrow head begins, and must arrive there in the direction the head points. */
export type Flow = {
  d: string
  tip: [x: number, y: number]
  /** Where the head points, in degrees: 0 right, 90 down, -90 up. */
  turn: number
  /** Shorter than TIP where there is little room. */
  size?: number
}
