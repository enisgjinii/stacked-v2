# STACKED Configurator

3D charm configurator built with React, Vite, MUI, and Three.js (`@react-three/fiber` + `@react-three/drei`).

This app renders a bracelet scene, lets users assign up to 6 charms, previews products in a catalog grid, and builds a local cart-ready configuration flow.

---

## Features

- **Interactive 3D scene** with orbit controls and lighting tuned for product display
- **6-slot configuration** with add/remove/reset interactions
- **Catalog with search + style tags**
- **Animated UI transitions** via Framer Motion
- **Fallback-safe image rendering** with `/images/logo.png` as the global fallback
- **Theme alignment** with Shopify-like typography and neutral palette

---

## Tech Stack

- **Runtime:** React 18 + TypeScript
- **Build Tool:** Vite 5
- **UI:** MUI 7 + Tailwind utilities
- **3D:** Three.js, `@react-three/fiber`, `@react-three/drei`
- **Motion:** Framer Motion
- **Linting/Types:** ESLint 9 + TypeScript (`tsc --noEmit`)

---

## Requirements

- Node.js 18+
- pnpm 8+

Check versions:

```bash
node -v
pnpm -v
```

---

## Getting Started

```bash
pnpm install
pnpm dev
```

App runs at the URL printed by Vite (typically `http://localhost:5173`).

---

## Scripts

| Command | Description |
| --- | --- |
| `pnpm dev` | Start local dev server |
| `pnpm build` | Create production build in `dist/` |
| `pnpm preview` | Preview built app locally |
| `pnpm lint` | Run ESLint |
| `pnpm typecheck` | Run TypeScript checks (no emit) |

---

## Project Structure

```text
stacked-v2/
├─ public/
│  ├─ images/
│  │  └─ logo.png
│  └─ models/
│     ├─ shapr3d-export-feb-23-2026.glb
│     ├─ basketball-final-1.glb
│     └─ Final Charms/*.glb
├─ src/
│  ├─ App.tsx
│  ├─ main.tsx
│  ├─ data/charms.ts
│  ├─ hooks/
│  │  ├─ useCharms.ts
│  │  └─ useCart.ts
│  ├─ components/
│  │  ├─ MaterialConfigurator.tsx
│  │  ├─ Scene3D.tsx
│  │  ├─ CharmModelThumbnail.tsx
│  │  ├─ RenderErrorBoundary.tsx
│  │  └─ (legacy components kept for reference)
│  └─ types/database.ts
└─ shopify.app.toml
```

---

## Architecture Overview

### UI Composition

- `App.tsx` sets up MUI theme and mounts `MaterialConfigurator`
- `MaterialConfigurator.tsx` is the main screen
  - left panel: 3D bracelet + slot controls + total/CTA
  - right panel: searchable charm catalog

### Data Flow

1. `useCharms` loads and sorts `charmsData`
2. User assigns charm to selected slot (`slots` state)
3. Derived totals update via `useMemo`
4. `addAllToCart` pushes selected charms into `useCart`

### 3D Rendering Flow

- `Scene3D` chooses between:
  - base fallback model (`basketball-final-1.glb`) when empty
  - main stacked model (`shapr3d-export-feb-23-2026.glb`) once at least one charm is selected
- `ConfiguratorModel` normalizes mesh transforms/material response for consistent lighting

---

## Asset Conventions

- Public model paths are absolute (`/models/...`)
- Charm thumbnail source is standardized to:

```text
/images/logo.png
```

- Fallback image behavior in UI also uses `/images/logo.png`

If replacing assets, keep file names stable or update corresponding constants/paths in:

- `src/data/charms.ts`
- `src/components/Scene3D.tsx`
- `src/components/MaterialConfigurator.tsx`

---

## Customization Guide

### 1) Update Catalog Data

Edit `src/data/charms.ts`:

- `name`, `description`, `price`, `category`
- `model_url` for each charm `.glb`
- `in_stock` flag to control visibility

### 2) Update Theme

Edit `src/App.tsx` MUI `createTheme` config:

- palette colors
- typography families/weights
- component overrides

### 3) Tune 3D Scene

Edit `src/components/Scene3D.tsx`:

- camera position / FOV
- light intensity and direction
- control constraints (`minDistance`, `maxDistance`, etc.)

### 4) Tune Catalog Performance

Edit in `MaterialConfigurator.tsx`:

```ts
const MAX_ACTIVE_3D_THUMBNAILS = 8;
```

Lower value for weaker devices, raise only if GPU/headroom allows.

---

## Shopify Notes

`shopify.app.toml` is present with embedded app metadata and broad access scopes.

Important:

- `client_id` and scopes are environment-sensitive
- avoid committing production credentials or unnecessary scopes

---

## Troubleshooting

### Black/blank 3D area or missing product previews

- Hard refresh (`Cmd + Shift + R`)
- Ensure browser supports WebGL2 (Chrome/Safari latest)
- Keep thumbnail WebGL load constrained (`MAX_ACTIVE_3D_THUMBNAILS`)
- Verify models exist in `public/models`

### `git add` fails with

```text
error: 'stackd-configurator/' does not have a commit checked out
fatal: adding files failed
```

This typically means Git has `stackd-configurator/` tracked as a gitlink/submodule entry.

If you want it as a normal folder:

```bash
git rm --cached stackd-configurator
rm -rf .git/modules/stackd-configurator
git add stackd-configurator
git add -A
```

If it is meant to be a real submodule, reinitialize it instead:

```bash
git submodule update --init --recursive
```

---

## Build & Preview

```bash
pnpm build
pnpm preview
```

---

## Status

Current implementation is **frontend/local-state driven** (no backend persistence enabled by default).

Recommended next steps for production:

- connect catalog + pricing to Shopify product source
- persist configuration snapshots
- add analytics/events
- optimize bundle splitting for large 3D assets

---

## Author & maintainer

**Enis Gjini** — Full-Stack Engineer & founder of [ANEN Builds](https://anenbuilds.com)  
Kosovo · Available worldwide

I build software for products that don't fit into templates — real-time 3D configurators, custom commerce platforms, business software and AI-powered tools — from the first interface to the infrastructure behind it.

**STACKED 3D Charm Configurator** is part of my project portfolio. It is built with React, Three.js, Vite, Tailwind, TypeScript. See [AUTHOR.md](AUTHOR.md) for my full profile.

[GitHub](https://github.com/enisgjinii) · [Portfolio](https://enis-gjini.framer.website/) · [ANEN Builds](https://anenbuilds.com) · [LinkedIn](https://linkedin.com/in/enisgjinii) · [hello@enis.dev](mailto:hello@enis.dev)
