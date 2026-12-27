# cli

Rules of tag `cli`: pitfalls in CLI packages (hidden Windows consoles, npm publishing).

- `daemon-spawn-no-windows-hide.ts` - flags detached spawn and exec calls missing `windowsHide: true`.
- `no-spawn-without-windows-hide.ts` - flags spawn/execFile calls missing `windowsHide: true`.
- `publishconfig-missing-access-public.ts` - flags scoped packages whose `publishConfig` lacks `access: public`.
- `updater-strategy-missing-windows-hide.ts` - flags Go updaters running npm through `exec.Command`.

Tests: `*.test.ts`.
