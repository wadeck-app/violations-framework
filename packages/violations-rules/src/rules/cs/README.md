# cs

Rules of tag `cs`: general C# style; `_generated/` folders are skipped.

- `const-field-pascal-case.ts` - flags `const` fields not in PascalCase.
- `no-allman-if-brace.ts` - flags `if` with the opening brace on the next line.
- `no-arrow-body.ts` - flags expression-bodied methods.
- `no-inline-if-body-no-braces.ts` - flags one-line `if (x) stmt;` without braces.
- `no-inline-if-body.ts` - flags one-line `if (x) { stmt; }`.
- `no-inline-try-body.ts` - flags one-line `try`/`catch`/`finally` blocks.
- `no-linq-import.ts` - flags `using System.Linq`.
- `no-multiline-comment-before-class.ts` - flags `//` comments instead of JavaDoc above types.
- `no-namespace.ts` - flags namespace declarations.
- `no-raw-exception.ts` - flags raw .NET exceptions instead of domain exceptions.
- `no-redundant-fqn.ts` - flags fully qualified names that a `using` makes redundant.
- `no-task-wait.ts` - flags synchronous `.Wait()` calls.
- `no-xml-doc-summary.ts` - flags XML `<summary>` doc comments.
- `test-file-location.ts` - flags `Test_*.cs` files outside a `_tests/` folder.

Tests: `*.test.ts`; `fixtures/` holds `.cs` samples with `.expected` results.
