# app-module

Rules of tag `app-module`: layout and conventions of `app-module-*` packages, mirroring `app-core-cli check`.

- `backend-entry-location.ts` - requires `src/backend/index.ts` with a default export.
- `import-boundaries.ts` - flags Node builtins in commons/dsl-scenarios and forbidden cross-folder imports.
- `layout.ts` - helper: module root detection, source folders, import-boundary table.
- `manifest-exists-and-valid.ts` - requires a JSON-object `manifest.json` consistent with `dslLib`.
- `naming-convention.ts` - flags module folders not named `app-module-<name>`.
- `no-raw-color-in-views.ts` - flags raw colors and palette classes in DSL views.
- `no-raw-timers.ts` - flags global timers in backend code instead of `moduleContext`.
- `no-react.ts` - flags JSX and react imports outside dsl-components and dsl-forks.
- `publishing.ts` - requires `dist-module` gitignored and the only published `files` entry.
- `route-page-under-menu-page.ts` - flags route pages that no menu page highlights.
- `source-layout.ts` - flags stray root files, missing `src/`, and files directly under `src/`.
- `source-manifest.ts` - helper: lenient reader of the source manifest and view-file checks.
- `view-location.ts` - requires manifest views to be existing data files in `src/dsl-views/`.

Tests: `*.test.ts`, plus `layout-parity.test.ts` pinning verdicts against app-core.
