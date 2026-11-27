# Performance (Day 10 – Hour 1)

## Environment
- Node v24.15.0, Vite 8.3.8, Windows 11
- Single run of each measurement. Rendering time was **not measured**.

## Measurement method
- **Bundle size:** `npm run build` on the clean `main` tree (before) and with the changes applied (after). Sizes are copied from Vite's output (raw / gzip).
- **Rendered rows:** the `CaseList` test setup (mocked `fetch`, jsdom) is fed an in-memory fixture of 1,000 cases (`renders only a window of rows for a large list` in `CaseList.test.tsx`). The number of `tbody tr` elements was counted before (unvirtualised list) and after.
  jsdom has no layout, so the test stubs the scroll container to 600px tall × 800px wide.

## Changes
1. **Route code splitting: no change.** `src/app/router.tsx` already lazy-loads `cases`, `cases/new` and `cases/:id` with `lazy: () => import(...)`. The build output confirms separate chunks (`CaseList`, `CaseCreate`, `CaseDetails`).
2. **Case list virtualisation.** `CaseList.tsx` uses `@tanstack/react-virtual` (the only new dependency) to render only the visible rows plus 8 overscan rows inside a scroll container (`max-height: 600px`, sticky header). Spacer rows keep the native `<table>` structure. Filters, server pagination, links and the UI Kit controls are unchanged.
3. **Memoisation: none added.** Rows are plain markup with no child components or memoised props, and virtualisation already removes most row renders. `React.memo`/`useMemo`/`useCallback` would add complexity with no measured benefit.

## Results

### Bundle size (`npm run build`)
| Asset | Before | After |
|---|---|---|
| Entry `index-*.js` | 318.99 kB (gzip 100.82 kB) | 318.99 kB (gzip 100.82 kB) |
| `CaseList-*.js` (lazy) | 5.34 kB (gzip 1.90 kB) | 41.51 kB (gzip 12.37 kB) |
| `CaseList-*.css` (lazy) | 0.24 kB (gzip 0.18 kB) | 0.38 kB (gzip 0.24 kB) |
| `CaseCreate` / `CaseDetails` (lazy) | 0.13 / 0.14 kB | 0.13 / 0.15 kB (gzip) – effectively unchanged |

The virtualiser adds about 36 kB (about 10.5 kB gzip) to the lazy `CaseList` chunk. The entry chunk is unaffected because it loads only when `/cases` is opened.

### Rows rendered for a 1,000-case fixture
| | Before | After |
|---|---|---|
| `tbody tr` elements | 1,000 | 24 (23 data rows + 1 spacer) |

## React Compiler (not enabled)
- It automatically memoises components and hooks, which reduces the need for manual `memo`/`useMemo`/`useCallback`.
- It adds a Babel build step (slower dev/build, as the README notes) and a small runtime.
- `eslint-plugin-react-hooks` already reports `react-hooks/incompatible-library` for `useVirtualizer`: the Compiler would skip memoising `CaseList` because the hook returns functions that cannot be memoised safely. The list would behave correctly, just without automatic memoisation.

## Limitations
- The API caps `page_size` at 100, so the real UI renders at most 100 rows per page. The 1,000-row figure comes from the test fixture, not the API.
- Frame rate, scroll cost and render time were not measured.
