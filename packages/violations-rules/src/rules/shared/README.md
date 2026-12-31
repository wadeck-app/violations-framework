# shared

Language-agnostic rules, active regardless of project language.

- `no-dead-suppress.ts` - flags suppress comments naming a nonexistent rule.
- `no-duplicate-code.ts` - flags identical and near-duplicate files by shared line windows.
- `no-em-dash-fix.ts` - companion script replacing typographic decorators (`--dry-run`, `--root`, `--out`).
- `no-em-dash.ts` - flags typographic dashes, bullets, angle quotes and ellipsis.
- `no-emoji-fix.ts` - companion script removing emoji and symbols (`--dry-run`, `--root`, `--out`).
- `no-emoji.ts` - flags emoji and non-ASCII symbols in source.
- `no-french.ts` - flags French words and accented characters.
- `no-out-of-repo-path.ts` - flags `os.homedir()` and hardcoded home paths.
- `no-uppercase-literal.ts` - flags all-caps words in UI label strings and YAML values.
- `no-uppercase-text.ts` - flags Tailwind `uppercase` and CSS `text-transform: uppercase`.
- `no-workspace-shadow.ts` - flags workspace packages shadowed by npm copies in `node_modules`.
- `partial-impl-flag.ts` - flags `PARTIAL IMPLEMENTATION` markers after line 5.
- `strip-comments.ts` - helper: removes JS/TS comments, string-aware.
- `test-workers-capped.ts` - flags test scripts with no cap on local workers.
- `readme-system-length.ts` - flags README.md files above the line limit.

Tests: `*.test.ts`.
