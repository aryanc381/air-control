import { useRef } from 'react'
import { gridHeightRatio, type Grid } from '../lib/gesture'

type Corner = 'nw' | 'ne' | 'sw' | 'se'
const MIN_W = 0.12

const clamp = (v: number, lo: number, hi: number): number => Math.min(Math.max(v, lo), hi)

interface Props {
  grid: Grid
  onChange: (g: Grid) => void
}

/** Draggable / resizable rectangle (screen aspect ratio) drawn over the camera feed. */
function GridOverlay({ grid, onChange }: Props): React.JSX.Element {
  const ref = useRef<HTMLDivElement>(null)
  const ratio = gridHeightRatio()
  const h = grid.w * ratio

  // Pointer position as a 0..1 fraction of the feed (the overlay's parent).
  const frac = (e: React.PointerEvent): { x: number; y: number } => {
    const r = ref.current!.parentElement!.getBoundingClientRect()
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }
  }

  const startMove = (e: React.PointerEvent): void => {
    e.currentTarget.setPointerCapture(e.pointerId)
    const start = frac(e)
    const origin = grid
    const move = (ev: PointerEvent): void => {
      const r = ref.current!.parentElement!.getBoundingClientRect()
      const dx = (ev.clientX - r.left) / r.width - start.x
      const dy = (ev.clientY - r.top) / r.height - start.y
      onChange({
        ...origin,
        x: clamp(origin.x + dx, 0, 1 - origin.w),
        y: clamp(origin.y + dy, 0, 1 - origin.w * ratio)
      })
    }
    const up = (): void => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  const startResize = (corner: Corner) => (e: React.PointerEvent) => {
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    const origin = grid
    const left = corner.includes('w')
    const top = corner.includes('n')
    // The opposite corner stays fixed.
    const ax = left ? origin.x + origin.w : origin.x
    const ay = top ? origin.y + origin.w * ratio : origin.y

    const move = (ev: PointerEvent): void => {
      const r = ref.current!.parentElement!.getBoundingClientRect()
      const px = (ev.clientX - r.left) / r.width
      const py = (ev.clientY - r.top) / r.height
      const maxW = Math.min(left ? ax : 1 - ax, (top ? ay : 1 - ay) / ratio)
      const w = clamp(Math.max(Math.abs(px - ax), Math.abs(py - ay) / ratio), MIN_W, maxW)
      onChange({ x: left ? ax - w : ax, y: top ? ay - w * ratio : ay, w })
    }
    const up = (): void => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  return (
    <div
      ref={ref}
      className="grid"
      onPointerDown={startMove}
      style={{
        left: `${grid.x * 100}%`,
        top: `${grid.y * 100}%`,
        width: `${grid.w * 100}%`,
        height: `${h * 100}%`
      }}
    >
      {(['nw', 'ne', 'sw', 'se'] as Corner[]).map((c) => (
        <div key={c} className={`handle ${c}`} onPointerDown={startResize(c)} />
      ))}
    </div>
  )
}

export default GridOverlay
