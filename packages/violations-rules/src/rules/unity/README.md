# unity

Rules of tag `unity` (implies `cs`): Unity/Mono runtime and editor conventions.

- `editor-prefix-guard.ts` - flags `Editor_` identifiers outside `#if UNITY_EDITOR`.
- `listener-register-symmetry.ts` - flags files calling `.Register(` without any unregister.
- `logic-no-unity-using.ts` - flags Unity `using` directives in `logic/` files.
- `no-async-lambda-into-syncrunner.ts` - flags `RunSync += async` lambdas.
- `no-debug-log.ts` - flags `Debug.Log*` instead of the project log factory.
- `no-find-object-of-type.ts` - flags `FindObjectOfType` and `FindComponent`.
- `no-instantiate-world-rotation.ts` - flags `Instantiate` with `Quaternion.identity` and a parent.
- `no-missing-unity-api.ts` - flags .NET APIs absent from Unity Mono.
- `no-new-texture2d.ts` - flags `new Texture2D()` in runtime code.
- `no-raw-gui-layout-in-typed-editor.ts` - flags raw GUI layout calls in `TypedEditor`/`CustomEditorWindow`.
- `no-raw-tostring-number.ts` - flags `.ToString()` on numbers shown in UI.
- `no-string-split.ts` - flags `.Split(` instead of `StringHelper.Split`.
- `no-task-delay.ts` - flags `Task.Delay` instead of `Tween.Delay`.
- `no-test-class-outside-tests-folder.ts` - flags test classes outside a `_tests/` folder.
- `no-trim-char.ts` - flags single-char `TrimEnd('c')` overloads.
- `no-unity-include-tests-in-unittest-project.ts` - flags `UNITY_INCLUDE_TESTS` inside `UnitTests/`.
- `prefix-guard.ts` - helper: builds rules requiring a prefix to sit inside an `#if` directive.
- `unit-test-prefix-guard.ts` - flags `UnitTest_` identifiers outside `#if UNITY_INCLUDE_TESTS`.

Tests: `*.test.ts`; `fixtures/` holds `.cs` samples with `.expected` results.
