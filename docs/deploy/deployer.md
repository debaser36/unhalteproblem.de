# Deployer

The part on the host: it checks, builds and switches releases. It works without the website.

## Threat model

Assume the backend is compromised, and that a commit on `main` may be hostile.

| Who                  | May achieve                                    | Must never achieve                         |
| -------------------- | ---------------------------------------------- | ------------------------------------------ |
| The backend          | A deploy of newest `main` with green CI        | Another version, commands, a forged status |
| A commit on `main`   | Code in the backend's container, website files | Root, other containers, host secrets       |
| Build and evaluation | Store paths                                    | Reading secrets, changing the system       |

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
- **One deploy at a time.**

## The files

**Proposed:** both folders in `/run/unhalteproblem-deploy/`, mounted as folders, so that
atomic renames are visible in the container.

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
| `current` | SHA and time of the running release                                       |
| `newest`  | SHA of `main`, its title, when it was checked, what blocks it, its CI run |
| `last`    | SHA, start, end, phase, result and error code of the last deploy          |

- **Blockers:** `alreadyDeployed`, `ciPending`, `ciFailed`, `rebuildRequired`, `unknown`.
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
4. **It is not deployed already.**

The repository is public, so no token is needed. GitHub allows 60 API requests per hour and
IP without one, hence **Proposed:** the timer runs every 5 minutes, and only the host asks
GitHub, never the backend.

## Build (D3)

- `nix build github:debaser36/unhalteproblem.de/<sha>#default` and `#backend-image`, as the
  build user, with `accept-flake-config` off and no changes to the lock file.
- The results are GC roots for as long as they are the current or the previous release.
- A time limit. **Proposed:** 30 minutes.
- A website output that contains symlinks is refused: nginx would follow them to any file it
  can read.
- **Limits on the deploy unit do not limit the build,** which runs under the Nix daemon. Use
  `--max-jobs` and `--cores`. See [open-questions.md](open-questions.md) for the priority.

## Releases (D2)

**Proposed:** `/var/lib/unhalteproblem-deploy/` holds `current` and `previous`, each with the
SHA and links to the website and the image.

- **Image:** copied with `skopeo` to a name the host chooses
  (`localhost/unhalteproblem-backend:current`). `podman load` would accept whatever names the
  archive contains and could overwrite other containers' images.
- **Container:** the module no longer sets `imageFile`, which loads the pinned image on every
  start. It sets `pull = "never"`.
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
  stays at the flake input's version, so an assertion compares the root with the option.

- **Missing assets:** today they are answered with `index.html` and status 200.
  **Proposed:** the module adds `/assets/` with `try_files $uri =404`.
- **Caching:** files in the Nix store all have the same time, so today's ETag carries the
  store path's hash. A test makes sure that it still does behind the link, and that a
  browser's revalidation gets the new `index.html`.
  A location that adds a cache header repeats the security headers.
- **First install:** without a `current`, the flake input's packages become the first
  release. This refuses if the database has more migrations than that release knows, so lost
  state cannot turn into a downgrade.
- **Booting an old NixOS generation** from before the deployer brings back its pinned image,
  possibly on a newer schema. Don't, once a migration has been deployed.

## Switch

1. Note the previous release and the newest migration ID in `effect_sql_migrations`.
2. Point the image at the release and restart the container.
3. Wait until `/ready` answers **and** the container runs the new image. **Proposed:** up to
   120 seconds. `/ready` alone cannot tell old from new.
4. Only then switch the website, and record the release.

The site's API is down between 2 and 3, migrations included.

### When it does not get ready (D13)

1. **Stop the container, and wait until its database connections are gone.** Otherwise a
   migration could still commit after the comparison.
2. Read the newest migration ID again.

| Migration ID              | Then                                             | Result           |
| ------------------------- | ------------------------------------------------ | ---------------- |
| Unchanged                 | Start the previous release, website untouched    | `rolledBack`     |
| Unchanged, previous fails | Stop and report                                  | `needsManualFix` |
| Higher, or cannot be read | Start the new release again, website stays as is | `needsManualFix` |

A migration that failed was rolled back by Postgres, so it counts as unchanged.

A deploy cut off by a reboot or a kill is found at the next start and reported as
`interrupted`, or as `needsManualFix` if it was switching. It is never resumed.

### Fixing by hand

- **Forward:** push a fix, wait for CI, deploy it over SSH. There is no way around CI (D5).
- **Back:** stop the container, restore the last backup (`services/backend/docs/database.md`)
  and switch to the previous release with a root-only command of the deployer (**Proposed**),
  which refuses while the schema is newer than that release. Data since that backup is lost
  (D14).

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
- The VM is set up like the server: peer authentication, a second database of another role,
  and a release whose image names root or another user, which must still run as the backend's.
- A test mail from the server.
