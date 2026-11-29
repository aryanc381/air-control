# air-control

Electron + Vite + React (TypeScript) app, scaffolded with electron-vite.

## Setup

```bash
git clone https://github.com/aryanc381/air-control.git
cd air-control
npm install
npm run dev
```

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Start app in dev mode (hot reload) |
| `npm run start` | Preview the built app |
| `npm run typecheck` | Typecheck main + renderer |
| `npm run build` | Typecheck + build |
| `npm run build:unpack` | Build unpackaged app dir |
| `npm run build:mac` | Package for macOS |
| `npm run build:win` | Package for Windows |
| `npm run build:linux` | Package for Linux |
| `npm run lint` | Run ESLint |
| `npm run format` | Run Prettier |

## What it does

Control the Mac cursor with your index finger, using MediaPipe hand tracking.

- **Move**: index finger out, other fingers curled
- **Click**: touch index to thumb (cursor freezes first so it doesn't wobble)
- **Grid**: a draggable, resizable box on the camera feed (screen aspect ratio); its corners map to the screen corners
- **Sensitivity**: fine-tune on top of the grid
- **Drag**: inertia, the cursor eases in and glides to a stop
- **Stickiness**: cursor is pulled toward nearby buttons and links (uses the macOS Accessibility API)

Needs Camera and Accessibility permission (System Settings → Privacy & Security).

## File structure

```
air-control/
├─ build/entitlements.mac.plist   camera entitlement
├─ native/axhelper.swift          Accessibility helper (finds buttons near a point)
├─ resources/                     icon, compiled axhelper (gitignored)
└─ src/
   ├─ main/index.ts               permissions, cursor move/click, helper process
   ├─ preload/                    window.api bridge + types
   └─ renderer/
      ├─ public/mediapipe/        hand model + WASM (bundled offline)
      └─ src/
         ├─ App.tsx               camera loop, gesture states, settings UI
         ├─ components/GridOverlay.tsx
         └─ lib/
            ├─ gesture.ts         finger checks, pinch, grid mapping
            ├─ cursor.ts          drag / inertia physics
            └─ sticky.ts          button magnetism
```

## Process flow

```
camera → MediaPipe → gesture state (move / lock / click)
       → grid mapping → stickiness → drag physics
       → IPC → main → nut-js moves/clicks the cursor
                    ↘ axhelper (Swift): "what button is here?"
```

## Build the Mac app

```bash
npm run build:mac     # compiles the Swift helper, builds, packages to dist/
```

## Tech debt / TODO

- [ ] **Eye-direction cursor (testing):** try pointing the cursor with eye/gaze direction instead of (or combined with) the index finger. Needs MediaPipe Face Landmarker (iris landmarks) + calibration; evaluate accuracy and latency before adopting.
