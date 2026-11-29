import type { ElementInfo } from '../../../preload/index.d'

const smoothstep = (a: number, b: number, x: number): number => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1)
  return t * t * (3 - 2 * t)
}

/**
 * Magnetism: pull the cursor target toward the centre of a nearby button.
 * d = 0 at the button centre, 1 at the edge of (button + margin).
 * Pull is strongest around the button and fades smoothly to nothing at the margin edge,
 * so there is no hard trap and moving away always works.
 */
export function applySticky(
  t: { x: number; y: number },
  el: ElementInfo | null,
  strength: number
): { x: number; y: number } {
  if (!el || strength <= 0) return t
  const cx = el.x + el.w / 2
  const cy = el.y + el.h / 2
  const d = Math.max(
    Math.abs(t.x - cx) / (el.w / 2 + el.mx),
    Math.abs(t.y - cy) / (el.h / 2 + el.my)
  )
  if (d >= 1) return t
  const p = strength * (1 - smoothstep(0.5, 1, d))
  return { x: t.x + (cx - t.x) * p, y: t.y + (cy - t.y) * p }
}

export const roleLabel = (role: string): string => role.replace(/^AX/, '')
