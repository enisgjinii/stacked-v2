# Project Guidelines

## Architecture
- This app is a React + Vite TypeScript configurator with a clear split between UI composition, 3D rendering, and Shopify data access.
- Keep UI orchestration in `src/components/MaterialConfigurator.tsx` and rendering logic in `src/components/Scene3D.tsx`.
- Keep Shopify product transformation logic in `src/lib/shopifyCharms.ts` and data loading in `src/hooks/useCharms.ts`.
- Keep cart persistence behavior in `src/hooks/useCart.ts`.

## Build and Test
- Install dependencies: `pnpm install`
- Start development server: `pnpm dev`
- Run linting: `pnpm lint`
- Run TypeScript checks: `pnpm typecheck`
- Build production app: `pnpm build`
- Build theme extension assets: `pnpm build:theme-extension`

## Code Style
- Preserve existing TypeScript strictness and avoid introducing `any` unless unavoidable.
- Follow existing component patterns and naming in `src/components` and `src/hooks`.
- Keep edits minimal and scoped; do not refactor unrelated files.
- Never commit secrets from `env.json`, `.env`, or Shopify credential values.

## Conventions
- The configurator uses exactly 6 charm slots; if changing slot behavior, update UI state logic and 3D slot transforms together.
- 3D model and image paths are absolute from `public` (for example `/models/...` and `/images/logo.png`).
- Keep Shopify API version usage consistent across integration points (notably `vite.config.ts` and `api/shopify/products.ts`).
- If OAuth client-credentials token flow returns `app_not_installed`, treat it as an installation/context issue, not a parsing bug.
- Use `scripts/glb-mesh-tools.mjs` for mesh inspection/renaming instead of ad hoc binary edits.
