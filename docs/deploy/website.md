# Website and backend

What the deploy user sees, and what the backend adds for it. The names are **Proposed**.

## Contract

A group `deployments` in `lib/api`, through the `api-contract` agent:

| Endpoint                   | Protection                               | Does                                         |
| -------------------------- | ---------------------------------------- | -------------------------------------------- |
| `GET /deployment`          | session, `websiteDeployer`               | The host's status, not cacheable             |
| `POST /deployment/confirm` | session, `websiteDeployer`, `SameOrigin` | Starts the fresh login for a SHA (form, 303) |

There is no endpoint that deploys directly. Only the login callback requests a deploy
([access.md](access.md)).

`confirm` refuses a SHA that is not the status's `newest`, one that is blocked, and any while
a deploy runs. This is for the user's sake. The host checks again and is the authority.

## Backend

A domain `deployments` on the kernel in `src/cqrs/`:

- The folders come from `DEPLOY_REQUEST_DIR` and `DEPLOY_STATUS_DIR`
  ([deployer.md](deployer.md)).
- `DeploymentQueries` reads and decodes the status file. A missing or unreadable file is an
  "unavailable" status, not a 500.
- `DeploymentCommands.request` requires `Authorized("websiteDeployer")`, commits the audit
  entry and only then writes the request file.
- **Not through the outbox:** a retry, or a restored backup, would repeat an old request.
- If writing fails after the commit, the page says so. The audit log records requests, not
  results.

Database, through the `db-migration` agent:

- the nullable SHA on `auth_login_attempts`,
- the audit action `deploy_requested`, with the SHA as detail.

The migration takes the next free number. The courses plan expects 0023 for its own, so
whichever merges second renumbers.

## The page (D15)

`/deploy`, behind `RequireUser` with the role, linked in the user menu with the same role.

| State             | Shows                                                                         |
| ----------------- | ----------------------------------------------------------------------------- |
| Up to date        | The running commit and since when                                             |
| Deployable        | Running and newest commit, a link to the diff on GitHub, the button           |
| Schema newer      | That the database is newer than this commit. No button                        |
| Versions differ   | Both commits, if backend and website are not the same                         |
| Login failed      | The text for `deploy_error` ([access.md](access.md)), above the state         |
| CI pending/failed | The reason and a link to the run. No button                                   |
| Rebuild required  | That the module changed, and to update the flake input and rebuild. No button |
| Running           | The phase                                                                     |
| Refused or failed | The error code, that nothing was switched                                     |
| Interrupted       | That the deploy was cut off before switching, and can be started again        |
| Rolled back       | The error code, that the previous release runs, the `journalctl` command      |
| Manual fix needed | The error code, that nothing was rolled back, a link to the steps             |
| Not picked up     | After a minute without a status change: check the path unit                   |
| Unavailable       | That the host's status cannot be read                                         |

- **Polling tolerates the restart:** network errors, 502 and 503 show "restarting" and keep
  polling. They are never shown as a failed deploy.
- **After success it offers a reload,** because the tab runs the old website (D18).
- **The commit's title is untrusted text** and is rendered as text only. The host takes it
  from the CI run's head commit, as `git ls-remote` has none.
