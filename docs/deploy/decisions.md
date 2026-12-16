# Decisions

Only what applies now. Earlier versions of a decision are in the git history. The numbers
never change, so a replaced decision keeps its number and names its successor. They are
separate from the numbers in `docs/courses/`.

## What is deployed

### D1: The button updates the website and the backend, not the system

- A deploy swaps the static website and the backend's image.
- **Why:** the server imports the NixOS module from this repository. A `nixos-rebuild` from
  `main` would let every commit define services that run as root.
- **Cost:** changes to the module (nginx, container flags, units) need a rebuild by hand.
- **Follows:** D6.

### D2: The deployer owns the running version

- nginx and the container follow the current release. A rebuild changes the system and never
  the app's version, except on the first install. This holds once the deployer is enabled on
  the server.
- **Why:** with two ways to deploy, a rebuild with an older flake input would put older code
  on a newer schema.
- **Cost:** updating the flake input and rebuilding no longer deploys the app. Without the
  website, the deployer is started over SSH.

### D3: Releases are built on the server

- Nix builds there. There is no registry, binary cache or CI secret.
- **Cost:** a deploy takes minutes and shares the server's 4 cores.
- **Follows:** CI gets an ARM build, so a build failure shows up before the deploy.

### D4: Only the newest main with green CI

- The host checks both itself, so the backend cannot choose what is deployed.
- **Cost:** whoever can push to `main` can get code into the backend's container, with the
  database and the backend's secrets.

### D5: No way around CI

- Neither the website nor the deployer over SSH can skip the CI check.
- **Cost:** a broken CI or a GitHub outage blocks every deploy, urgent fixes included.
- **Follows:** CI has to work before anything else is built (step 1 of
  [rollout.md](rollout.md)).

### D6: A changed module blocks the deploy

- If the release's module files differ from those of the installed system, the host refuses,
  and the page says that a rebuild is required.
- **Why:** the app must not go live without its nginx route, variable or unit.
- **Cost:** harmless edits to these files block as well.

### D7: main cannot be force-pushed or deleted

- A GitHub ruleset forbids both. Merging locally and pushing stays as it is.
- **Cost:** it does not stop a push with stolen GitHub credentials, so that account needs a
  second factor too.

## Who deploys

### D9: One user, named in the environment

- An env variable on the server holds the Keycloak `sub` of the only user who may deploy.
  Unset means that the feature is off.
- No other role is required. `admin` and `superAdmin` mean something else on the website and
  do not allow deploying.
- **Why not username or email:** both can change or be shared (migration 0002).
- **Cost:** changing the user needs a rebuild, which restarts the container.

### D10: The role websiteDeployer comes only from the environment

- That user has a role of their own, so authorization stays role-based and typed.
- The backend derives it from the variable. It is never stored, granted or revoked.
- **Why:** a role that could be granted would let a superAdmin create deployers on the website.

### D11: Every deploy needs a fresh login

- The confirmation works once, for one commit, and only for the deploy user.
- **Why:** user-written content is shown on the same origin. A session alone would let an XSS
  bug or a stolen cookie deploy.

### D12: Keycloak alone enforces the second factor

- **The backend checks that the login is fresh. It does NOT check that a second factor was
  used:** no `acr`, no `amr`, no step-up flow.
- **Why:** Keycloak's enforcement is considered enough.
- **Cost:** it fails open. Without a configured second factor, or with a changed flow, the
  password alone deploys, and nothing reports it.
- **Follows:** this is documented prominently, and the checklist in
  [second-factor.md](second-factor.md) is required before switching deploys on.

### D19: An admin may lock the deploy user out

- The moderation rules stay as they are. A restricted deploy user cannot deploy.
- **Why:** the deploy user will most likely be a superAdmin as well, whom only a superAdmin
  can restrict.
- **Cost:** if they are neither admin nor superAdmin, any admin can stop deploys from the
  website. SSH still works.

## How it runs

### D8: The backend asks through a request file

- The backend writes the commit's SHA into a mounted folder, which a systemd path unit
  watches. It reads the status from a second folder, read-only.
- **Why:** no port, daemon or protocol, and the deploy survives the backend's restart.
- **Cost:** unlike the code runner (D51 of the courses), there is no typed API between the
  backend and the host, so the files' formats are specified in [deployer.md](deployer.md).
- **Follows:** over SSH, root starts the unit and does not write the file. In a folder the
  backend can write, a planted symlink would redirect root's write.

### D13: Roll back only if the schema is unchanged

- A release that does not get ready is replaced by the previous one if it applied no
  migrations. Otherwise the deploy stops and reports, and a person fixes forward or restores
  a backup.
- **Why:** Effect's migrator skips IDs up to the newest applied one, so older code starts
  without complaint on a newer schema.
- **Follows:** only a release that knows every migration in the database is ever started by
  the deployer, and backend and website are recorded separately ([deployer.md](deployer.md)).

### D14: The daily backup is enough

- A deploy takes no backup of its own.
- **Why:** deploys stay fast.
- **Cost:** restoring after a bad migration can lose up to a day of data, or more if the last
  backups failed. Before a risky migration, take one by hand, as
  `services/backend/docs/database.md` says.

## What the user sees

### D15: A page of its own

- `/deploy`, linked in the user menu only for `websiteDeployer`. It is not in the admin area.

### D16: Failures are mailed by the host

- The page shows phase and result, the journal has the details, and the host mails failures.
- **Why:** if a deploy fails badly, the website and the backend cannot report it.

### D17: The mail has an env file of its own

- A root-only file with only the SMTP settings and the recipient.
- **Why:** the notifier must not see the backend's other secrets.

### D18: Open tabs are not handled for now

- The previous release's assets are not kept, and the frontend does not reload by itself.
- **Cost:** after a deploy, an open tab that loads a lazy route whose file is gone shows the
  route's error page until it is reloaded.
