# test-utils

Helpers shared by rule tests; contains no rules.

- `app-module-fixtures.ts` - builds temporary app-module packages with overridable files.
- `app-module-parity-scenarios.ts` - reference modules with the expected `app-core-cli check` verdict.
- `fixture-runner.ts` - runs one test per fixture file under `rules/<tag>/fixtures/`.
