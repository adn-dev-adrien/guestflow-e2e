# guestflow-e2e

End-to-end suites (Playwright: smoke, bare install, production build) and the plugin removal matrix of
[GuestFlow](https://github.com/adn-dev-adrien/guestFlow). Proprietary: see `LICENSE`.

## Setup

Clone beside the GuestFlow checkout (`../guestFlow`), then `npm ci && npx playwright install chromium`.
The checkout needs its locked plugins (`node scripts/fetch-plugins.mjs`) and its dependencies installed (root, `client`,
`server`, and the guest-app Studio). It must be clean, hold the plugins of its lock and run the Node of its `.nvmrc`.
Another folder: `--guestflow <folder>` or `GUESTFLOW_DIR`.

## Run

| Command | Runs |
|---|---|
| `npm run e2e [-- specs/x/y.spec.js]` | smoke suite, or one spec |
| `npm run e2e:bare` / `npm run e2e:prod` | bare install / production build |
| `npm run removal:all [-- --redo]` | the plugin removal matrix |
| `npm run release [-- --no-matrix \| --redo]` | everything, then the commit status `local/e2e` on the checkout's `HEAD` |
| `npm test` | quality rules and unit tests of the tools (no browser) |

On demand nothing is published. `release` refuses uncommitted or unpushed work here. `--redo` reruns only the red matrix
jobs of the last run, when the checkout's SHA is unchanged and the fix holds test files alone. `--no-matrix` is for an urgent
fix. Once a GuestFlow release is published, tag the commit that proved it `guestflow-vX.Y.Z`.

The configs share one session file and one report folder: one Playwright run at a time per clone (on the Mac, through
`verify-lock.sh`); a second one runs from a git worktree with its own ports and database.

Ports and database: `E2E_CLIENT_PORT`, `E2E_SERVER_PORT`, `E2E_PROD_PORT`, `E2E_REGISTRY_PORT`, `GUESTFLOW_E2E_DB_PATH`.

## Rules of the tests

`main` follows GuestFlow's `master`. No refused pattern (`tools/check-e2e-patterns.mjs`), no literal date, no machine path,
zero retries; a spec red twice within 30 days for a test cause is deleted.
