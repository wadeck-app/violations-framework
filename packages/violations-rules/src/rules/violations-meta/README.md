# violations-meta

Rules of tag `violations-meta`: the violations system policing itself.

- `no-dead-rule-scope.ts` - flags rule `defaultScope` paths that no longer exist.
- `no-inline-suppress.ts` - flags suppress comments placed at line end instead of above.
- `no-legacy-violations-folder.ts` - flags a leftover `scripts/violations/` folder.
- `no-rule-without-test.ts` - flags rule files with no sibling test file.

Tests: `*.test.ts`.
