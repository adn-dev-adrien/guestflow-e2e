# CLAUDE.md — guestflow-e2e

The end-to-end suites and the plugin removal matrix of GuestFlow, for the core and every plugin. Setup and commands: `README.md`.
The why: `specs/tech/e2e-repository.md` in GuestFlow.

- **Language**: French with the owner; code, commits, pull requests and docs in English. Commits carry the owner's identity only.
- **`main` follows GuestFlow's `master`.** A change of a tested screen is adapted here by the session that makes it, on a branch of the
  **same name** as its GuestFlow (or plugin) branch, merged **right after** that change is on GuestFlow's `master` (for a plugin: once the
  lock names it), never before. The GuestFlow pull request does not wait for the E2E.
- **Work in a worktree**, never in the shared clone: its session file and reports hold one run at a time. On the owner's Mac every
  Playwright run goes through `verify-lock.sh`, with its own ports and database.
- **A red test**: a wrong test is fixed here; a real bug is fixed in GuestFlow or in the plugin. Never a retry, a longer timeout or a
  skip to get a green.
- **`npm test`** before every pull request (`GUESTFLOW_DIR` = a clean checkout), and the changed specs with `npm run e2e -- <spec>`.
- **`npm run release`** posts `local/e2e` on a GuestFlow commit: for a GuestFlow release only.
- Squash merge; no direct push to `main`, no force-push. The repository is public: no secret, no real guest data, no machine path.
