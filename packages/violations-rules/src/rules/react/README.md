# react

Rules of tag `react` (implies `ts`): React/TSX component hygiene.

- `no-context-in-renderer.ts` - flags `createContext()` in renderer files.
- `no-inline-svg.ts` - flags inline `<svg>` outside atomic components and charts.
- `no-raw-button.ts` - flags raw `<button>` outside atomic components.
- `no-raw-input.ts` - flags raw `<input>` (untyped or text) instead of Field atomics.

Tests: `*.test.ts`.
