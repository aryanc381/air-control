export interface Landmark {
  x: number
  y: number
  z: number
}

const WRIST = 0
// [pip, tip] indices per finger
const INDEX: [number, number] = [6, 8]
const OTHERS: [number, number][] = [
  [10, 12], // middle
  [14, 16], // ring
  [18, 20] // pinky
]

const dist = (a: Landmark, b: Landmark): number => Math.hypot(a.x - b.x, a.y - b.y)

// A finger is "out" when its tip is clearly farther from the wrist than its PIP joint.
// Distance-based, so it works at any hand rotation.
const isExtended = (lm: Landmark[], [pip, tip]: [number, number]): boolean =>
  dist(lm[tip], lm[WRIST]) > dist(lm[pip], lm[WRIST]) * 1.15

const isCurled = (lm: Landmark[], [pip, tip]: [number, number]): boolean =>
  dist(lm[tip], lm[WRIST]) < dist(lm[pip], lm[WRIST]) * 1.05

/** Middle, ring and pinky all curled (thumb and index are free). */
export const othersCurled = (lm: Landmark[]): boolean => OTHERS.every((f) => isCurled(lm, f))

export const indexExtended = (lm: Landmark[]): boolean => isExtended(lm, INDEX)

/**
 * Thumb-tip to index-tip distance relative to hand size (wrist → middle knuckle).
 * ~0 = touching, ~1+ = clearly apart. `aspect` = video width / height, so distances are not skewed.
 */
export function pinchRatio(lm: Landmark[], aspect: number): number {
  const d = (a: Landmark, b: Landmark): number => Math.hypot((a.x - b.x) * aspect, a.y - b.y)
  return d(lm[4], lm[8]) / d(lm[0], lm[9])
}

export interface Grid {
  /** left / top / width as fractions of the (mirrored) camera view; height is derived. */
  x: number
  y: number
  w: number
}

/** Real camera aspect (width / height); updated once the video reports its size. */
let camAspect = 4 / 3
export const setCamAspect = (a: number): void => {
  camAspect = a
}

/** grid height (as a view fraction) = w * gridHeightRatio(), so the grid has the screen's aspect. */
export const gridHeightRatio = (): number =>
  camAspect / (window.screen.width / window.screen.height)

export const DEFAULT_GRID: Grid = { x: 0.2, y: 0.2, w: 0.6 }

/**
 * Map the index fingertip to a normalized screen position.
 * The grid's corners map to the screen's corners; `sensitivity` then scales
 * movement around the screen centre as a fine-tune (1 = exact grid mapping).
 */
export function toScreen(tip: Landmark, grid: Grid, sensitivity: number): { x: number; y: number } {
  const h = grid.w * gridHeightRatio()
  const u = (1 - tip.x - grid.x) / grid.w // camera is mirrored
  const v = (tip.y - grid.y) / h
  const x = 0.5 + (u - 0.5) * sensitivity
  const y = 0.5 + (v - 0.5) * sensitivity
  return { x: Math.min(Math.max(x, 0), 1), y: Math.min(Math.max(y, 0), 1) }
}
