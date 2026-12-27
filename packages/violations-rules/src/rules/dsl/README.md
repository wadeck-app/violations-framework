# dsl

Rules of tag `dsl`: keep `*-app` packages free of UI code and `src/dsl/` free of code.

- `no-app-components.ts` - flags any file under a `*-app` package's `src/components/`.
- `no-app-hook.ts` - flags custom hooks exported from `*-app` packages.
- `no-app-ui-outside-shell.ts` - flags ad-hoc UI code outside the allowed shell locations.
- `no-code-in-dsl-folder.ts` - flags non-YAML files in `src/dsl/`.

Tests: `*.test.ts`.
