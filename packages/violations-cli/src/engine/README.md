# engine

Runs the rules over a project.

- `runner.ts` - loads config, resolves rules and overrides, runs checks
- `baseline.ts` - `check --base <ref>`: exports the base tree, keeps only the new findings
- `compiler.ts` - TypeScript compiler API: on-demand compile (with cache) of local `.ts` rules and config
- `walk.ts` - file tree walker with glob excludes
- `suppress.ts` - the three suppress styles (`violations-suppress`)
- `*.test.ts` - tests of the file above (`runner-sdk-rule.test.ts`: SDK rules through the runner)
