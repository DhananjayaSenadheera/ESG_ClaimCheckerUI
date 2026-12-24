import { useId } from 'react'
import { TIP, type Flow } from './flow'

/**
 * Dots that flow along a line, with an arrow head at its end. While covered, a mask uncovers them once in that direction.
 * The colour comes from --flow. Anything that keeps moving must be stoppable: put a button near it that sets `still` on the svg.
 */
export function FlowLine({ line: { d, tip: [x, y], turn, size = TIP }, className, delay, covered, onDrawn }: {
  line: Flow; className: string; delay: number; covered: boolean; onDrawn: () => void
}) {
  const id = useId()
  return (
    <g className={className} mask={covered ? `url(#${id})` : undefined}>
      {covered && (
        <mask id={id} maskUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%">
          <path className="flow-draw" d={`${d} L ${x} ${y}`} pathLength={1} style={{ animationDelay: `${delay}s` }} onAnimationEnd={onDrawn} />
        </mask>
      )}
      <path className="flow-under" d={d} />
      <path className="flow-dots" d={d} />
      <path className="flow-tip" d={`M ${-TIP} -5 L 0 0 L ${-TIP} 5 Z`} transform={`translate(${x} ${y}) rotate(${turn}) scale(${size / TIP})`} />
    </g>
  )
}
