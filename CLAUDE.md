# Handball Tactical Board

Browser app for drawing, animating and sharing handball plays. React 19,
TypeScript, Vite, Konva (`react-konva`) and Zustand. There is no backend.

## Commands

```bash
npm ci            # install
npm run dev       # dev server, served under /tactical-board/
npm run build     # type-check (tsc -b) and production build
npm run lint      # eslint
npm run preview   # serve the production build
```

There is no test runner. Check changes with `npm run build` and `npm run lint`.

Every push to `main` deploys to GitHub Pages (`.github/workflows/deploy.yml`).

## Layout

- `src/domain/play/models.ts`: domain types (`Play`, `PlayFrame`, `PlayerModel`, `BallModel`, `Annotation`)
- `src/store/`: Zustand stores
  - `boardSlice`: what is on the board now, tool, selection, undo/redo
  - `animationSlice`: timeline frames and playback settings
  - `librarySlice`: saved plays, persisted to localStorage as `handball-library`
- `src/features/`: `court`, `players`, `drawing`, `animation`, `library`, `export`; each has an `index.ts` for its public exports
- `src/pages/`: `BoardPage` (`/`) and `SharedPlayRoute` (`/share`, read from the URL fragment)
- `src/hooks/useCourtScale.ts`: normalized-to-pixel conversion
- `src/data/plays/*.json`: built-in templates, picked up automatically by `index.ts`

## Rules

- Store positions as normalized 0..1 coordinates, never pixels. Convert only
  through `useCourtScale`, and size tokens, text and strokes with `scaleFactor`.
- The court is 40 x 20 m. Its geometry lives in `courtGeometry.ts`.
- Each `PlayFrame` is a full snapshot of players, balls and annotations, not a delta.
- Playback interpolates players and balls by matching `id`, so keep ids stable
  across frames.
- In `boardSlice`, an undoable action takes a `snapshot` before mutating and calls
  `pushUndoCheckpoint`. `loadFrame` and `clearBoard` reset the history.
- Older plays have `ball` instead of `balls`. Keep the migrations in
  `boardSlice.loadFrame` and `src/data/plays/index.ts` working.
- Share links hold the whole play in the URL, limited to 64 KB
  (`ShareLinkGenerator.ts`). Changing `Play` affects existing links, exported
  JSON files and saved plays.
- Build URLs from `import.meta.env.BASE_URL`; the app is not served from `/`.
- TypeScript: use `import type` for types (`verbatimModuleSyntax`) and no enums
  (`erasableSyntaxOnly`). Unused locals and parameters fail the build.

## Docs

- `docs/decisions/`: ADRs, the reasons behind the choices above
- `docs/phase-*.md`: original plans per phase

These describe intent and can differ from the code. For example, ADR-008 says
playback bypasses React, but `usePlayback` calls `boardSlice.loadFrame` on every
tick. Check the source.
