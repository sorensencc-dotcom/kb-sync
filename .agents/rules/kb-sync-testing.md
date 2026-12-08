# kb-sync Testing & Fixture Invariants

- **Test runner split**: `tests/nlm-pack-replace-gate*.test.mjs` and `tests/validate-contract-json.test.js` run under `node --test`. `tests/modules/wiki/contract-schema.test.mjs` and `tests/schema-validation.test.ts` require `vitest`, and `tests/core-scripts-verification.ts` requires `npx tsx` (`npm run test:core`).
- **Windows Git Bash fixtures**: `tests/notebooklm-multipart.test.mjs` spawns Git Bash (fails with `0xC0000142` in the AppContainer sandbox) and uses an extensionless `mock-cli` bash script (fails `spawnSync` with `ENOENT` on Windows). Treat it as a Linux CI test unless a `.cmd` wrapper is added.
- **Symbol lease tests**: Object spread (`{ ...lease }`) copies own enumerable `Symbol` properties (`SOURCE_DELETE_LEASE`). Construct a plain object without spreading `lease` when testing `UNLEASED_SOURCE_DELETE`.
