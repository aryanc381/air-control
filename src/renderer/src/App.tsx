import { useCallback, useEffect, useRef, useState } from 'react'
import { DrawingUtils, FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision'
import {
  DEFAULT_GRID,
  gridHeightRatio,
  setCamAspect,
  indexExtended,
  othersCurled,
  pinchRatio,
  toScreen,
  type Grid
} from './lib/gesture'
import { CursorSim } from './lib/cursor'
import { applySticky, roleLabel } from './lib/sticky'
import type { ElementInfo } from '../../preload/index.d'
import GridOverlay from './components/GridOverlay'

type Perms = { camera: string; accessibility: boolean }

// Pinch thresholds are thumb–index distance relative to hand size (with hysteresis).
const LOCK_ENTER = 0.55 // fingers approaching → freeze cursor
const LOCK_EXIT = 0.7
const CLICK_ENTER = 0.25 // touching → click
const CLICK_EXIT = 0.42
const LOOKBACK_MS = 120 // freeze at where the cursor was before the fingers started closing
const CLICK_COOLDOWN_MS = 350

type Mode = 'idle' | 'move' | 'lock' | 'click'

function App(): React.JSX.Element {
  const [perms, setPerms] = useState<Perms | null>(null)
  const [sensitivity, setSensitivity] = useState(1)
  const [grid, setGrid] = useState<Grid>(() => {
    try {
      return JSON.parse(localStorage.getItem('grid') ?? '') ?? DEFAULT_GRID
    } catch {
      return DEFAULT_GRID
    }
  })
  const [enabled, setEnabled] = useState(false)
  const [status, setStatus] = useState('Loading hand model…')
  const [camAspect, setCamAspectState] = useState(4 / 3)
  const [drag, setDrag] = useState(0.35)
  const [stickiness, setStickiness] = useState(0.6)
  const [margin, setMargin] = useState(20)
  const [overElement, setOverElement] = useState<string | null>(null)
  const [mode, setMode] = useState<Mode>('idle')

  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const landmarkerRef = useRef<HandLandmarker | null>(null)
  // Refs so the render loop always sees the latest values without restarting.
  const enabledRef = useRef(enabled)
  const sensitivityRef = useRef(sensitivity)
  const gridRef = useRef(grid)
  const dragRef = useRef(drag)
  const stickinessRef = useRef(stickiness)
  const marginRef = useRef(margin)
  const elementRef = useRef<ElementInfo | null>(null)
  const modeRef = useRef<Mode>('idle')
  const targetRef = useRef<{ x: number; y: number } | null>(null)
  const historyRef = useRef<{ t: number; x: number; y: number }[]>([])
  const snapRef = useRef<{ x: number; y: number } | null>(null)
  const lastClickRef = useRef(0)
  enabledRef.current = enabled
  sensitivityRef.current = sensitivity
  gridRef.current = grid
  dragRef.current = drag
  stickinessRef.current = stickiness
  marginRef.current = margin

  useEffect(() => {
    localStorage.setItem('grid', JSON.stringify(grid))
  }, [grid])

  const refreshPerms = useCallback(async () => setPerms(await window.api.getPermissions()), [])

  const allGranted = perms?.camera === 'granted' && perms.accessibility

  const togglePermissions = async (): Promise<void> => {
    setPerms(await window.api.requestPermissions())
  }

  // Re-check permissions when returning from System Settings.
  useEffect(() => {
    refreshPerms()
    window.addEventListener('focus', refreshPerms)
    return () => window.removeEventListener('focus', refreshPerms)
  }, [refreshPerms])

  // Load MediaPipe once.
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const fileset = await FilesetResolver.forVisionTasks('./mediapipe')
        const create = (delegate: 'GPU' | 'CPU'): Promise<HandLandmarker> =>
          HandLandmarker.createFromOptions(fileset, {
            baseOptions: { modelAssetPath: './mediapipe/hand_landmarker.task', delegate },
            runningMode: 'VIDEO',
            numHands: 1
          })
        const lm = await create('GPU').catch(() => create('CPU'))
        if (cancelled) return lm.close()
        landmarkerRef.current = lm
        setStatus('Ready')
      } catch (e) {
        setStatus(`Model failed to load: ${(e as Error).message}`)
      }
    })()
    return () => {
      cancelled = true
      landmarkerRef.current?.close()
      landmarkerRef.current = null
    }
  }, [])

  // Camera + detection loop. Runs once camera permission is granted.
  const cameraOk = perms?.camera === 'granted'
  useEffect(() => {
    if (!cameraOk) return
    let raf = 0
    let stream: MediaStream | null = null
    let stopped = false
    let lastTime = -1

    const loop = (): void => {
      if (stopped) return
      raf = requestAnimationFrame(loop)
      const video = videoRef.current
      const canvas = canvasRef.current
      const landmarker = landmarkerRef.current
      if (!video || !canvas || !landmarker || video.readyState < 2) return
      if (video.currentTime === lastTime) return
      lastTime = video.currentTime

      if (canvas.width !== video.videoWidth) {
        canvas.width = video.videoWidth
        canvas.height = video.videoHeight
      }
      const ctx = canvas.getContext('2d')!
      ctx.clearRect(0, 0, canvas.width, canvas.height)

      const result = landmarker.detectForVideo(video, performance.now())
      const hand = result.landmarks[0]
      if (!hand) {
        setMode('idle')
        modeRef.current = 'idle'
        targetRef.current = null
        historyRef.current = []
        return
      }

      // --- gesture state machine -------------------------------------------------
      const now = performance.now()
      const prev = modeRef.current
      let next: Mode = 'idle'
      if (othersCurled(hand)) {
        const r = pinchRatio(hand, video.videoWidth / video.videoHeight)
        const pointingNow = indexExtended(hand)
        if (prev === 'click') {
          next = r > CLICK_EXIT ? 'lock' : 'click'
        } else if (prev === 'lock') {
          next =
            r < CLICK_ENTER ? 'click' : r > LOCK_EXIT ? (pointingNow ? 'move' : 'idle') : 'lock'
        } else if (prev === 'move') {
          // Only a finger that was pointing can start a pinch (so a fist never clicks).
          next = r < CLICK_ENTER ? 'click' : r < LOCK_ENTER ? 'lock' : pointingNow ? 'move' : 'idle'
        } else {
          next = pointingNow && r >= LOCK_ENTER ? 'move' : 'idle'
        }
      }

      // Cursor target follows the fingertip only while moving; keep a short history.
      if (next === 'move') {
        const t = toScreen(hand[8], gridRef.current, sensitivityRef.current)
        targetRef.current = t
        const h = historyRef.current
        h.push({ t: now, ...t })
        while (h.length > 1 && now - h[0].t > 500) h.shift()
      }

      // Entering lock/click from move: freeze where the cursor was before the fingers closed in.
      if ((next === 'lock' || next === 'click') && prev === 'move') {
        const h = historyRef.current
        const cutoff = now - LOOKBACK_MS
        const hit = [...h].reverse().find((p) => p.t <= cutoff) ?? h[0]
        if (hit) snapRef.current = { x: hit.x, y: hit.y }
      }

      if (next === 'click' && prev !== 'click' && enabledRef.current) {
        if (now - lastClickRef.current > CLICK_COOLDOWN_MS) {
          lastClickRef.current = now
          window.api.clickCursor()
        }
      }

      if (next === 'idle' || next === 'move') {
        if (next === 'idle') historyRef.current = []
      }
      modeRef.current = next
      setMode((m) => (m === next ? m : next))

      const drawing = new DrawingUtils(ctx)
      const color =
        next === 'move'
          ? '#34d399'
          : next === 'lock'
            ? '#fbbf24'
            : next === 'click'
              ? '#f87171'
              : '#94a3b8'
      drawing.drawConnectors(hand, HandLandmarker.HAND_CONNECTIONS, { color, lineWidth: 3 })
      drawing.drawLandmarks(hand, { color: '#fff', fillColor: color, lineWidth: 1, radius: 3 })
    }

    navigator.mediaDevices
      .getUserMedia({ video: { width: 640, height: 480 } })
      .then((s) => {
        if (stopped) return s.getTracks().forEach((t) => t.stop())
        stream = s
        const video = videoRef.current!
        video.srcObject = s
        video.onloadedmetadata = () => {
          const a = video.videoWidth / video.videoHeight
          setCamAspect(a)
          setCamAspectState(a)
          // keep the saved grid inside the frame under the new aspect ratio
          setGrid((g) => ({
            ...g,
            x: Math.min(g.x, 1 - g.w),
            y: Math.min(g.y, 1 - g.w * gridHeightRatio())
          }))
        }
        video.play()
        loop()
      })
      .catch((e) => setStatus(`Camera error: ${e.message}`))

    return () => {
      stopped = true
      cancelAnimationFrame(raf)
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, [cameraOk])

  // Cursor physics runs at display rate, independent of the camera frame rate.
  useEffect(() => {
    const sim = new CursorSim()
    let raf = 0
    let last = performance.now()
    let active = false
    let querying = false
    let lastQuery = 0
    const tick = (now: number): void => {
      raf = requestAnimationFrame(tick)
      const dt = Math.min((now - last) / 1000, 0.05)
      last = now
      if (!enabledRef.current) {
        active = false
        snapRef.current = null
        return
      }
      const snap = snapRef.current
      if (snap) {
        snapRef.current = null
        const stuck = applySticky(snap, elementRef.current, stickinessRef.current)
        sim.snap(stuck.x, stuck.y)
        window.api.moveCursor(sim.x, sim.y)
        active = false
        return
      }
      const raw = targetRef.current
      if (modeRef.current !== 'move' || !raw) {
        active = false
        return
      }

      // Ask the helper what clickable element is near the finger (≈20 Hz, one at a time).
      if (stickinessRef.current > 0 && !querying && now - lastQuery > 50) {
        querying = true
        lastQuery = now
        window.api
          .queryElement(raw.x, raw.y, marginRef.current)
          .then((el) => {
            elementRef.current = el
            const label = el ? roleLabel(el.role) : null
            setOverElement((prev) => (prev === label ? prev : label))
          })
          .catch(() => (elementRef.current = null))
          .finally(() => (querying = false))
      } else if (stickinessRef.current <= 0) {
        elementRef.current = null
      }

      const target = applySticky(raw, elementRef.current, stickinessRef.current)
      if (!active) {
        sim.snap(target.x, target.y)
        active = true
      }
      if (sim.step(target.x, target.y, dt, dragRef.current)) window.api.moveCursor(sim.x, sim.y)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [])

  const canRun = allGranted && status === 'Ready'

  return (
    <div className="app">
      <div className="feed" style={{ aspectRatio: camAspect }}>
        <video ref={videoRef} muted playsInline />
        <canvas ref={canvasRef} />
        <GridOverlay grid={grid} onChange={setGrid} />
        {!cameraOk && <div className="overlay">Camera permission needed</div>}
        <div className={`badge ${enabled && mode !== 'idle' ? mode : ''}`}>
          {!enabled
            ? 'Off'
            : mode === 'move'
              ? 'Controlling cursor'
              : mode === 'lock'
                ? 'Locked'
                : mode === 'click'
                  ? 'Click'
                  : 'Show index finger'}
        </div>
      </div>

      <aside className="settings">
        <h1>Air Control</h1>

        <section>
          <div className="row">
            <div>
              <h2>Gesture control</h2>
              <p className="hint">
                {canRun ? status : allGranted ? status : 'Grant permissions first'}
              </p>
            </div>
            <label className="switch">
              <input
                type="checkbox"
                checked={enabled}
                disabled={!canRun}
                onChange={(e) => setEnabled(e.target.checked)}
              />
              <span />
            </label>
          </div>
        </section>

        <section>
          <h2>Sensitivity</h2>
          <input
            type="range"
            min={0.5}
            max={2}
            step={0.1}
            value={sensitivity}
            onChange={(e) => setSensitivity(Number(e.target.value))}
          />
          <p className="hint">
            {sensitivity.toFixed(1)}× — fine-tune on top of the grid. Higher = cursor travels
            further
          </p>
        </section>

        <section>
          <h2>Stickiness</h2>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={stickiness}
            onChange={(e) => setStickiness(Number(e.target.value))}
          />
          <p className="hint">
            {stickiness === 0 ? 'Off' : stickiness.toFixed(2)} — pulls the cursor onto nearby
            buttons and links
          </p>
          <h2 style={{ marginTop: 10 }}>Stickiness reach</h2>
          <input
            type="range"
            min={5}
            max={60}
            step={1}
            value={margin}
            onChange={(e) => setMargin(Number(e.target.value))}
          />
          <p className="hint">
            {margin}px around a button. Near: {overElement ?? 'nothing'}
          </p>
        </section>

        <section>
          <h2>Drag</h2>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={drag}
            onChange={(e) => setDrag(Number(e.target.value))}
          />
          <p className="hint">
            {drag === 0 ? 'Off' : drag.toFixed(2)} — higher = cursor eases in and glides to a stop
          </p>
        </section>

        <section>
          <div className="row">
            <div>
              <h2>Grid</h2>
              <p className="hint">
                Drag the green box on the camera to move it, drag its corners to resize. Its corners
                map to your screen&apos;s corners.
              </p>
            </div>
          </div>
          <button className="btn" onClick={() => setGrid(DEFAULT_GRID)}>
            Reset grid
          </button>
        </section>

        <section>
          <div className="row">
            <div>
              <h2>Permissions</h2>
              <p className="hint">
                Camera: {perms?.camera ?? '…'} · Accessibility:{' '}
                {perms?.accessibility ? 'granted' : 'not granted'}
              </p>
            </div>
            <label className="switch">
              <input
                type="checkbox"
                checked={!!allGranted}
                disabled={!!allGranted}
                onChange={togglePermissions}
              />
              <span />
            </label>
          </div>
          {!allGranted && (
            <p className="hint">
              Accessibility must be enabled manually in System Settings → Privacy &amp; Security.
            </p>
          )}
        </section>
      </aside>
    </div>
  )
}

export default App
