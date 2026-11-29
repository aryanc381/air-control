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

## File structure

```
air-control/
├─ package.json
├─ electron.vite.config.ts
├─ electron-builder.yml
├─ eslint.config.mjs
├─ tsconfig.json
├─ tsconfig.node.json      (main + preload)
├─ tsconfig.web.json       (renderer)
├─ .editorconfig
├─ .prettierrc.yaml
├─ .vscode/                (launch, settings, extensions)
├─ build/                  (app icons, mac entitlements)
├─ resources/              (static assets bundled with app)
└─ src/
   ├─ main/                ← Electron main process
   │   └─ index.ts
   ├─ preload/             ← secure bridge
   │   ├─ index.ts
   │   └─ index.d.ts
   └─ renderer/            ← Vite + React app
       ├─ index.html
       └─ src/
           ├─ main.tsx
           ├─ App.tsx
           ├─ assets/
           ├─ components/
           └─ env.d.ts
```

## Process flow

```
renderer (React)  ⇄  preload (contextBridge)  ⇄  main (Node/OS access)
```
