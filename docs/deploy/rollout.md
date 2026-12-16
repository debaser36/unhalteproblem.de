# Rollout

Each step is a branch of its own that can be merged to `main`. The host comes before the
website, so the deployer is proven over SSH before anything can trigger it from the internet.
**Proposed** order:

1. **Working CI** (`fix/e2e-timeout`): find out why the end-to-end job hangs. Without this,
   D4 and D5 block every deploy.
2. **CI for the server** (`build/ci-arm`): the Nix build on `ubuntu-24.04-arm` as well.
   By hand on GitHub: the ruleset for `main` (D7).
3. **Releases** (`build/release-pointers`): the option `deploy.enable`, **off by default**,
   with which the module follows the recorded releases, the first install, `websiteRoot`, and
   the move of the module's files to `nix/module/`. With the option off, a routine rebuild
   from `main` keeps deploying the app. **It must not be enabled before step 4:** nothing
   could update the app.
4. **Deployer** (`feat/host-deployer`): the units, lock, checks, build, switch, rollback,
   status, mail, mounts, the two folder variables, the warning of
   [second-factor.md](second-factor.md) at the option, and the VM test.
   **Once enabled on the server, deploys work over SSH.**
5. **Role** (`feat/deploy-role`): the variable, `websiteDeployer`, `GrantableRole`.
6. **Deploy API** (`feat/deploy-api`): contract, migration, domain, fresh login with its
   redirects, the folders in `stack up`, the warning in code and backend docs, and a backend
   deploy doc.
7. **Page** (`feat/deploy-page`): `/deploy`, the menu link, an end-to-end test with a fake
   status file.
8. **Switch on:** by hand on the server, after everything below.

Steps 5 to 7 reach production switched off, because the variable is unset.

## Before steps 3 and 4 are merged

- `/security-review` over each branch: they are scripts and units that run as root, and step 4
  handles secrets. `effect-reviewer` as well for any TypeScript in them.
- With `deploy.enable` off, the module deploys as before.

## Before `deploy.enable` is set on the server

- The questions under "Before step 3" in [open-questions.md](open-questions.md) are answered.
- Steps 3 and 4 are both merged and reviewed, and the VM test passes.
- The backup unit has been reviewed (`fix/backup-unit`, independent of the steps above).
- The server's nginx root is changed in the same rebuild.
- The backup timer is enabled, and its last run succeeded (D14).
- A backup taken by hand right before that rebuild.

## Before steps 5 and 6 are merged

- `effect-reviewer` and `/security-review` over each branch, as `CLAUDE.md` requires.
- Tests for each of these:
  - another user, also an admin or superAdmin, gets 403;
  - the role can be neither granted nor revoked;
  - an unset variable gives nobody the role;
  - the callback refuses another `sub`, and a missing or old `auth_time`;
  - an attempt works once, and only for its SHA;
  - a normal login never requests a deploy;
  - each row of "When it does not work" in [access.md](access.md), and that a refused attempt
    keeps the existing session.

## Before `DEPLOY_USER_SUBJECT` is set

- **Every box in [second-factor.md](second-factor.md) is ticked.** Nothing in the code will
  catch it if not.
- A deploy over SSH has succeeded on the server, and so has a test mail.
- The GitHub account has a second factor, and the ruleset is active.
- Every change to the deployer since step 4 has had a `/security-review`.

## After the first release

Only if wanted:

1. Keep the previous assets for open tabs (replaces D18)
2. Check the second factor in the backend (replaces D12)
3. A backup before deploys with migrations (replaces D14)
