# src

Source of `@wadeck-app/violations-rules`: rule definitions and their TypeScript types.

- `public-api.ts` - package entry: re-exports the types, a few rules and `allRules`.
- `types.ts` - `Rule`, `Violation`, `RuleOverride`, `ViolationsConfig`, `RuleResult` and suppress/cache types.
- `rules/` - the rules, one sub-folder per tag.

Tests: `types.test.ts`.
