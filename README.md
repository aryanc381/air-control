# Air Control

Control your Mac's cursor with hand gestures. Camera → MediaPipe hand tracking → real mouse movement and clicks.

Electron + React + TypeScript. macOS only (Apple Silicon tested).

## Gestures

| Gesture | Action |
|---|---|
| Index finger out, other fingers curled | Move cursor |
| Index tip touches thumb | Click (cursor freezes first, so no wobble) |
| Anything else | Idle |

## Features

- **Live camera feed** with the MediaPipe hand skeleton
- **Grid**: draggable, resizable box on the feed (locked to screen aspect ratio). Its corners map to the screen corners
- **Sensitivity**: fine-tune on top of the grid
- **Drag**: inertia, the cursor eases in and glides to a stop
- **Stickiness**: cursor is pulled toward nearby buttons and links (macOS Accessibility API)
- **Permissions toggle**: asks macOS for Camera and Accessibility
- **On/off toggle** for gesture control

## Setup

**Requirements:** macOS, Node 20+, Xcode Command Line Tools (`xcode-select --install`, for the Swift helper), a webcam.

```bash
git clone https://github.com/aryanc381/air-control.git
cd air-control
npm install
npm run build:native    # compile the Swift Accessibility helper (once)
npm run dev
```

**Permissions** (flip the Permissions toggle in the app):
```
Camera         → Allow in the prompt
Accessibility  → System Settings → Privacy & Security → Accessibility → enable the app
                 (in dev: your terminal / Electron; packaged: "Air Control")
```
No Accessibility = the cursor won't move. Restart the app after granting it.

## Build the Mac app

```bash
npm run build:mac       # compiles helper, builds, packages to dist/
```
Output: `dist/mac-arm64/Air Control.app` (+ `.dmg`). Copy it to `/Applications`.

The build is ad-hoc signed. If macOS drops the Accessibility permission after a rebuild, remove and re-add the app in System Settings.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Dev mode with hot reload |
| `npm run build:native` | Compile `native/axhelper.swift` → `resources/axhelper` |
| `npm run build:mac` | Package the Mac app |
| `npm run typecheck` | Typecheck main + renderer |
| `npm run lint` / `format` | ESLint / Prettier |

## How it works

```
camera → MediaPipe → gesture state (move / lock / click)
       → grid mapping → stickiness → drag physics
       → IPC → main → nut-js moves / clicks the cursor
                    ↘ axhelper (Swift): "what button is here?"
```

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
      ├─ public/mediapipe/        hand model + WASM (bundled, works offline)
      └─ src/
         ├─ App.tsx               camera loop, gesture states, settings UI
         ├─ components/GridOverlay.tsx
         └─ lib/
            ├─ gesture.ts         finger checks, pinch, grid mapping
            ├─ cursor.ts          drag / inertia physics
            └─ sticky.ts          button magnetism
```

## Roadmap

- [ ] Slider axis-lock (cursor locks to a slider's track while hovering it)
- [ ] Drag and drop (hold pinch)
- [ ] More gestures → keyboard actions

## Tech debt / TODO

- [ ] **Eye-direction cursor (testing):** try pointing the cursor with eye/gaze direction instead of (or combined with) the index finger. Needs MediaPipe Face Landmarker (iris landmarks) + calibration; evaluate accuracy and latency before adopting.
- [ ] Bundled MediaPipe model/WASM (~37 MB) lives in git; consider a download script.
- [ ] Universal (Intel + Apple Silicon) build; the Swift helper is currently built for the host arch only.
