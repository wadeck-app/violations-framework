# ts

Rules of tag `ts`: TypeScript style and import conventions.

- `no-barrel-index.ts` - flags barrel `index` files.
- `no-cross-package-relative.ts` - flags relative imports that cross package boundaries.
- `no-deep-relative.ts` - flags deep relative imports; suggests `#` subpath imports.
- `no-err-message-direct.ts` - flags `.message` on error variables instead of `getErrorMessage()`.
- `no-export-star.ts` - flags `export * from`.
- `no-inline-if-body.ts` - flags `if` bodies without braces on their own line.
- `no-inline-subcomponent.ts` - flags files defining several function components.
- `no-locale-date.ts` - flags locale date methods instead of shared formatters.
- `no-single-file-folder.ts` - flags folders holding a single source file.
- `no-switch-default-break.ts` - flags `switch` defaults that do not throw.
- `no-union-with-string.ts` - flags union types ending in `| string`.
- `no-unsafe-type-cast.ts` - flags casts to `unknown`, `any` or `Record<string, unknown>`.
- `node-builtin-prefix.ts` - flags Node builtin imports missing the `node:` prefix.

Tests: `*.test.ts`.
