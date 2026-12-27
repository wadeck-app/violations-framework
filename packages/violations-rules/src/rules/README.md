# rules

Rules grouped by tag; a rule activates when its `tags` entry is enabled, and declares only its most specific tag.

- `all-rules.ts` - exports every rule and the `allRules` array.
- `types.ts` - re-exports the root types so rule files avoid deep relative imports.

| Folder | Content |
|---|---|
| `app-module/` | Layout and conventions of `app-module-*` packages. |
| `cli/` | Windows terminal-window and npm publish pitfalls in CLI code. |
| `cs/` | General C# style rules. |
| `dsl/` | Boundaries between `*-app` packages and the DSL layer. |
| `queue-sdk/` | Usage rules for the queue SDK. |
| `react/` | React/TSX component hygiene. |
| `shared/` | Language-agnostic rules. |
| `tailwind/` | Tailwind class usage. |
| `test-utils/` | Test helpers, not rules. |
| `ts/` | TypeScript style and import rules. |
| `unity/` | Unity/Mono C# rules. |
| `violations-meta/` | Rules about the violations system itself. |

Each rule has a sibling `<id>.test.ts`; `cs/` and `unity/` also keep `fixtures/`.
