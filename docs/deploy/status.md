# Status

Where the implementation stands and what comes next. Last updated 2026-12-22. Update it with
every branch that moves a step of [rollout.md](rollout.md).

## Done

- **The plan:** these docs. Nothing is implemented.

**Not verified when this was written:**

- Nothing was tried on the server. Its nginx and backend configuration were read, and the
  public site answers as they describe.
- Nothing was tried against Keycloak. Its behavior in [second-factor.md](second-factor.md)
  was read in its source and advisories, and the server's version is unknown.
- The ARM packages evaluate, but were not built.
- The mechanisms in [deployer.md](deployer.md) are designed, not prototyped.

## Next: two independent tasks

### First: the backup unit

On a branch of its own, `fix/backup-unit`. It comes first and does not wait for any step.

- A security review and what follows from it, of the backup unit in `nix/backend-module.nix`,
  `nix/verify-backup.sh` and the commands in `services/backend/docs/database.md`.
- Ask the owner for the context before starting.
- Both reviews from `CLAUDE.md`, then a rebuild of the server.

### Step 1: working CI

On a branch of its own, `fix/e2e-timeout`.

| Commit      | Date       | End-to-end job             |
| ----------- | ---------- | -------------------------- |
| `e45d4e933` | 2026-10-27 | passed in about 90 seconds |
| `0ab0647a3` | 2026-11-16 | cancelled after 20 minutes |
| `1f5fd5f16` | 2026-12-16 | cancelled after 20 minutes |

- **Cause:** the backend opened its port before it could answer requests, which includes the
  time the migrations take. A request in that window was accepted and never answered, and the
  `curl` in `stack up` had no time limit, so it waited forever.
- **Fixed on the branch:** the backend answers 503 until it is ready
  (`services/backend/src/http/StartupServer.ts`), and `stack up` limits each attempt.
- The end-to-end step now has its own limit of 10 minutes. GitHub reports the job's timeout as
  `cancelled` and then skips the logs; a step's timeout is a `failure`.
- **Still open:** a green end-to-end job on GitHub. The hang was reproduced and fixed locally.

## Second factor

**Not checked.** When the checklist in [second-factor.md](second-factor.md) is done, note it
here:

| Date | Keycloak version | All boxes ticked |
| ---- | ---------------- | ---------------- |
| –    | –                | no               |

## Found along the way, not fixed

| What                                                                                                  | Fix by     |
| ----------------------------------------------------------------------------------------------------- | ---------- |
| The backup unit needs a review                                                                        | First      |
| The end-to-end job hangs in CI                                                                        | Step 1     |
| CI never builds for aarch64, which the server is                                                      | Step 2     |
| `main` has no protection and no ruleset                                                               | Step 2     |
| The root script `pnpm run deploy` runs `turbo deploy`, a task that does not exist                     | Own branch |
| A restart interrupts food imports and meal plans. How they recover after a deploy has not been tested | Step 4     |
