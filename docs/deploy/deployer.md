# Deployer

The part on the host: it checks, builds and switches releases. It works without the website.

## Threat model

Assume the backend is compromised, and that a commit on `main` may be hostile.

| Who                  | May achieve                                    | Must never achieve                         |
| -------------------- | ---------------------------------------------- | ------------------------------------------ |
| The backend          | A deploy of newest `main` with green CI        | Another version, commands, a forged status |
| A commit on `main`   | Code in the backend's container, website files | Root, other containers, host secrets       |
| Build and evaluation | Store paths                                    | Reading secrets, changing the system       |

**One limit of this:** the backend's role owns the migrations table and can forge the newest
ID. A forged higher ID blocks deploys and rollbacks. A forged lower one can turn a failed
deploy's stop into a rollback, possibly onto a newer schema. In a deploy, only the release being
deployed or the one that ran before it can end up running, never one of the backend's choice.

**Everything from a release is data to the root part:** paths, image, tags, file names. It
never runs or evaluates anything from a release.

## The server today

From the server's configuration and the public site (December 2026):

- The server's flake has this repository as the input `unhalteproblem-website`. Updating it
  and rebuilding deploys website, backend and module together, whatever CI says.
- nginx serves `packages.default` from the store. The server's config sets that `root` and
  a fallback of every unknown path to `/index.html`. The module adds `/api/` and the headers.
- The backend runs in rootful podman. **The server's config, not the module, sets its user:**
  a fixed system user of the host, which Postgres maps to the backend's role (peer
  authentication over the mounted socket). There is no database password.
- **Postgres is shared with Keycloak.** The backend's role owns its own database.
- Secrets come from a sops template, which restarts the container when it changes.
- The module's backup is enabled.

## Placement (D8)

```text
backend container
  | writes request/request                     | reads status/status.json (read-only)
==|============================================|================================== host
  v                                            |
deploy.path --> check, build  --> switch       |
                (own user)        (root)  -----+--> on failure: notify --> mail
check timer --> newest main, CI, module -------+
```

- **All units come with the module,** so a deploy cannot change the deployer (D1).
- **The check and build run as a user of their own,** without secrets. It is not a trusted
  user of Nix and not in the podman or wheel group.
- **The switch is a small fixed script as root.** It gets a SHA and two store paths and
  validates all three.
- **It talks to the app's database only as the backend's role,** through that role's system
  user, and never as a superuser. What it reads there is untrusted: integers only, with a
  timeout, and anything else counts as "cannot be read". **Proposed:** a module option names
  that user.
- **One deploy at a time, by a lock:** template units with different SHAs would run in
  parallel. A deploy takes a `flock` on a file only root can open (outside both mounted
  folders) and holds it from the first check to the last status, as do the recovery after an
  interruption and the command for going back. Whoever does not get it at once exits with
  "busy" in the journal and leaves the running deploy's status alone.

## The files

**Proposed:** both folders in `/run/unhalteproblem-deploy/`, mounted as folders, so that
atomic renames are visible in the container.

The backend finds them through two variables (**Proposed** names), which the module sets:

| Variable             | Default                              | In the dev stack      |
| -------------------- | ------------------------------------ | --------------------- |
| `DEPLOY_REQUEST_DIR` | `/run/unhalteproblem-deploy/request` | `.dev/deploy/request` |
| `DEPLOY_STATUS_DIR`  | `/run/unhalteproblem-deploy/status`  | `.dev/deploy/status`  |

The dev stack has no deployer: a fake status file stands in, and a request is only written.

| File                 | Writer  | Content                          |
| -------------------- | ------- | -------------------------------- |
| `request/request`    | backend | 40 lowercase hex digits, newline |
| `status/status.json` | host    | The status below                 |

- `request/` is a tmpfs of its own with a small size limit, so the backend cannot fill the
  host's `/run`. The container gets write access through a group of its own (`--group-add`),
  not by making the folder world-writable.
- Both sides write a temporary file and rename it.
- **The request is consumed first, whatever it holds.** A path unit starts its service again
  for as long as the file exists, until systemd's rate limit makes the path unit fail.
- **Root never reads, writes or renames in `request/`.** A service without root consumes it.
  Whatever it cannot remove (say, a folder with that name) ends in a mail, not in a loop.
- **Only root writes `status/`.** What the check and build report reaches root as data in a
  validated format, never as a path that root writes to.
- It is read without root, without following symlinks, only if it is a regular file, and no
  further than 41 bytes.

The status (**Proposed**):

| Field     | Content                                                                   |
| --------- | ------------------------------------------------------------------------- |
| `backend` | SHA and time of the backend's release                                     |
| `website` | SHA and time of the website's release                                     |
| `newest`  | SHA of `main`, its title, when it was checked, what blocks it, its CI run |
| `last`    | SHA, start, end, phase, result and error code of the last deploy          |

- **Blockers:** `alreadyDeployed`, `ciPending`, `ciFailed`, `rebuildRequired`, `schemaNewer`,
  `unknown`.
- **Phases:** `checking`, `building`, `switching`, `done`.
- **Results:** `deployed`, `refused`, `failed`, `rolledBack`, `needsManualFix`, `interrupted`.
- **No log lines,** which could hold secrets. The error code is the page's summary.
- **Only additive changes:** between a rebuild and the next deploy, an older backend reads
  the status of a newer deployer.

## Checks

The timer and every deploy run the same checks. A deploy never trusts the timer's result.
Anything that cannot be determined refuses the deploy.

1. **The SHA is the head of `main`,** read with `git ls-remote`. It is not enough that GitHub
   knows the commit: it serves commits of forks under this repository's URL too.
2. **CI is green (D4, D5):** the newest run of `.github/workflows/ci.yml` for this SHA with
   `event=push`, branch `main` and this repository as head has the conclusion `success`.
   A pull request from a fork's branch called `main` must not count.
3. **The module is unchanged (D6):** its files in the release equal those the installed
   system was built from. **Proposed:** they move to `nix/module/`, and the whole folder is
   compared, so that nobody maintains a list.
4. **It is not deployed already:** it is not both the backend's and the website's release.
   After a failed switch the same commit can be tried again.
5. **It knows the schema:** the newest migration ID in the database is not higher than the
   release's (see "Releases"). A revert that removes a migration is refused here.

The repository is public, so no token is needed. GitHub allows 60 API requests per hour and
IP without one, hence **Proposed:** the timer runs every 5 minutes, and only the host asks
GitHub, never the backend.

## Build (D3)

- `nix build github:debaser36/unhalteproblem.de/<sha>#default` and `#backend-image`, as the
  build user, with `accept-flake-config` off and no changes to the lock file.
- The results are GC roots for as long as the release is kept (see "Releases").
- A time limit. **Proposed:** 30 minutes.
- A website output that contains symlinks is refused: nginx would follow them to any file it
  can read.
- **Limits on the deploy unit do not limit the build,** which runs under the Nix daemon. Use
  `--max-jobs` and `--cores`. See [open-questions.md](open-questions.md) for the priority.

## Releases (D2)

**Proposed:** `/var/lib/unhalteproblem-deploy/`, writable only by root:

| Entry            | Content                                                                        |
| ---------------- | ------------------------------------------------------------------------------ |
| `releases/<sha>` | Links to website and image, its newest migration ID, whether it ever got ready |
| `backend`        | The release the container runs, and starts with after a reboot                 |
| `website`        | The release nginx serves                                                       |
| `switching`      | Only during a switch: from which release to which                              |

- **Backend and website are recorded separately.** After a failed migration-carrying deploy
  they differ: the backend had to stay on the new release, the website did not move.
- **A release's newest migration ID comes from its source** (the file names in
  `services/backend/src/migrations/`), never from the database, which the backend can write.
- **Kept:** the two recorded releases, and those of the last `backup.keepDays` days plus the
  one before them, so that each backup has a release that matches it.

- **Image:** copied with `skopeo` to a name the host chooses
  (`localhost/unhalteproblem-backend:current`). `podman load` would accept whatever names the
  archive contains and could overwrite other containers' images.
- **Container:** with `deploy.enable` the module does not set `imageFile`, which loads the
  pinned image on every start. It sets `pull = "never"`.
- **The container's user never comes from the release.** With peer authentication the uid
  _is_ the database login, for Keycloak's database too. The server's `user` setting stays,
  the module defaults to `65534:65534` (`mkDefault`), and an assertion refuses no user,
  root, or a name instead of numbers (the image has no `/etc/passwd`).
- **Website:** the nginx root is a link to the current release. **Proposed:** the module
  offers its path as a read-only option, and the server's config changes one line:

  ```nix
  root = config.services.unhalteproblem-backend.websiteRoot;
  ```

  Everything else in that virtual host stays. If the line is forgotten, the website silently
  stays at the flake input's version, so with `deploy.enable` an assertion compares
  the root with the option. Without it the option is the flake input's website, so the line
  can be changed early.

- **Missing assets:** today they are answered with `index.html` and status 200.
  **Proposed:** the module adds `/assets/` with `try_files $uri =404`.
- **Caching:** files in the Nix store all have the same time, so today's ETag carries the
  store path's hash. A test makes sure that it still does behind the link, and that a
  browser's revalidation gets the new `index.html`.
  A location that adds a cache header repeats the security headers.
- **First install:** without a `backend` record, the flake input's packages become the first
  release of both, before the container starts. This refuses if the database has more
  migrations than that release knows, so lost state cannot turn into a downgrade.
- **`deploy.enable`** (**Proposed** name, off by default) turns on all of this: releases,
  units, mounts and variables. While it is off, a rebuild deploys the app as before.
  **Turning it off again** puts the flake input's version back, with the same danger as the
  next point.
- **Booting an old NixOS generation** from before the deployer brings back its pinned image,
  possibly on a newer schema. Don't, once a migration has been deployed.

## Switch

The rule behind all of it: **a release is started only if its newest migration ID is at least
the database's.**

1. Write `switching`: from the `backend` record to the new release.
2. Point the image at the new release and restart the container.
3. Wait until `/ready` answers **and** the container runs the new image. **Proposed:** up to
   120 seconds. `/ready` alone cannot tell old from new.
4. Only then record it as `backend`, switch and record `website`, and remove `switching`.

The site's API is down between 2 and 3, migrations included.

### When it does not get ready (D13)

1. **Stop the container, and wait until its database connections are gone.** Otherwise a
   migration could still commit after the comparison.
2. Read the database's newest migration ID, and compare it with the one of the release
   switched _from_. That is the `backend` record, **not** the last release that got ready.

| The database's ID                          | Start   | `backend` becomes | Result           |
| ------------------------------------------ | ------- | ----------------- | ---------------- |
| Not higher than the old release's          | the old | stays the old     | `rolledBack`     |
| Not higher, but the old does not get ready | the old | stays the old     | `needsManualFix` |
| Higher, or cannot be read                  | the new | **the new**       | `needsManualFix` |

The website is untouched in all three. A migration that failed was rolled back by Postgres,
so it does not raise the ID. Retrying the recorded release itself has nothing to go back to:
if it fails, that is `needsManualFix`.

**The case to get right:** A runs, B migrates and fails, then C fails without a migration.
After B, `backend` is B and `website` is A. C must go back to B. A would be older code on
B's schema.

### Interrupted

A deploy cut off by a reboot or a kill is never resumed. The recovery runs at boot and when
the deploy's unit fails, and before the next deploy may start.

- Before `switching` was written: reported as `interrupted`. Nothing changed.
- After it: the new release may have migrated. Before the container starts again, it is
  recorded as `backend` and the image points at it. The result is `needsManualFix`.

### Fixing by hand

- **Forward:** push a fix, wait for CI, deploy it over SSH. There is no way around CI (D5).
- **Back:** stop the container, restore the last backup (`services/backend/docs/database.md`)
  and, **before starting the container**, run a root-only command of the deployer
  (**Proposed**). It picks the newest kept release that has been ready and whose migration ID
  equals the restored database's, records it as backend and website, and starts it. Without
  one it refuses. Data since that backup is lost (D14).

## Over SSH

Root starts the deployer with the SHA. All checks apply:

```sh
systemctl start unhalteproblem-deploy@<sha>
journalctl -fu unhalteproblem-deploy@<sha>
```

- **Root never writes into `request/`.** The backend can write there, so it could plant a
  symlink under that name and have root overwrite any file of the host.
- The path unit's service hands a valid SHA to the same deploy. The names are **Proposed**.

## Mail (D16, D17)

- An env file of its own with SMTP settings and the recipient, readable only by root. Only
  the notifier gets it.
- Port 587 or 465: Oracle Cloud blocks outgoing port 25.
- It holds SHA, result, error code and the `journalctl` command, no log lines.
- **Proposed:** sent for every result except `deployed`, and when a unit crashes. Refusals
  are limited to one mail per hour, so a compromised backend cannot flood the mailbox.

## Testing

- **Proposed:** a NixOS VM test with a fake GitHub and tiny releases. It covers success, each
  blocker, a release that never gets ready with and without a migration, an interruption,
  a malicious request folder (symlink, FIFO, folder, too long) and a rebuild that must not
  change the version.
- It also covers: A, B and C from "The case to get right", an interruption before and during
  the switch, a retry of a failed commit, going back after a restore, two deploys at once, and
  a rebuild with `deploy.enable` off, which must deploy as before.
- The VM is set up like the server: peer authentication, a second database of another role,
  and a release whose image names root or another user, which must still run as the backend's.
- A test mail from the server.
