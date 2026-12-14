# Exo Strat

A Valorant strategy planner that runs in the browser. Pick a map, drop agents and their utility at
real scale, draw routes, split the round into phases, save lineups, and send the whole strat to your
team as one link.

## Features

- **Every competitive map**, with callout labels, zoom/pan (wheel, pinch, Space+drag) and a 180° flip
  for the defender's view.
- **Agents and abilities**: drag them from the side panel or click then place. Smokes, walls, mollies,
  recon and cones are drawn at approximate real-world size and can be resized and rotated. Each one
  is marked ally or enemy.
- **Drawing tools**: pen, line, arrow, rectangle, ellipse, text, markers (spike, danger, timer…) and an
  eraser. Choose colour, width and dashed lines.
- **Selection**: click, Shift+click, box-select, multi-drag, resize/rotate, duplicate, lock and layer order.
- **Undo/redo** and keyboard shortcuts for everything (see the Properties tab).
- **Phases**: a new phase copies the previous one. Step or play through them, and moved objects
  animate.
- **Lineups**: a stand spot and an aim spot, an agent ability, throw notes and a screenshot (upload or URL).
- **Library**: search and filter by map, side and tag. Autosaves with thumbnails.
- **Sharing**: a read-only link that carries the strat (no account needed). Viewers can import a copy.
- **Export**: PNG of a phase, one PNG sheet of all phases, or a `.json` file (re-importable,
  includes uploaded screenshots).
- Markdown notes for each strat and each phase.

Strats are stored in the browser (IndexedDB). There are no accounts yet. Storage sits behind a
`StratRepository` interface, so a cloud backend can be added later.

## Run it

```bash
npm install
npm run dev          # http://localhost:3000
```

Production build (fully static, deploy the `out/` folder to any static host):

```bash
npm run build
npm start            # serves out/ on http://localhost:3000
```

If the site is served from a sub-path (e.g. GitHub Pages), set `basePath` in `next.config.ts` and
`NEXT_PUBLIC_BASE_PATH` to match, so share links point to the right place.

## Tests

```bash
npm test             # unit tests (Vitest)
npm run test:e2e     # end-to-end (Playwright): builds, serves and drives the real app
npm run lint
npm run typecheck
```

The first e2e run needs `npx playwright install chromium`. The e2e tests and the app itself load game
data from valorant-api.com, so they need internet access.

## Tech

Next.js 15 (static export), React 19, TypeScript, Tailwind CSS v4, shadcn/ui, Konva/react-konva,
Zustand + zundo, TanStack Query, idb-keyval, lz-string, zod.

## Legal

Exo Strat was created under Riot Games' "Legal Jibber Jabber" policy using assets owned by Riot
Games. Riot Games does not endorse or sponsor this project. Game data and images come from
[valorant-api.com](https://valorant-api.com).
