# Rollout

Each step is a branch of its own that can be merged to `main`. The host comes before the
website, so the deployer is proven over SSH before anything can trigger it from the internet.
**Proposed** order:

1. **Working CI** (`fix/e2e-timeout`): find out why the end-to-end job hangs. Without this,
   D4 and D5 block every deploy.
2. **CI for the server** (`build/ci-arm`): the Nix build on `ubuntu-24.04-arm` as well.
   By hand on GitHub: the ruleset for `main` (D7).
3. **Releases** (`build/release-pointers`): the module follows the current release, with the
   first install, and the module's files move to `nix/module/`.
4. **Deployer** (`feat/host-deployer`): the units, checks, build, switch, rollback, status,
   mail, and the VM test. **From here on deploys work over SSH.** Steps 3 and 4 reach the
   server in one rebuild: after step 3 alone, nothing could update the app.
5. **Role** (`feat/deploy-role`): the variable, `websiteDeployer`, `GrantableRole`.
6. **Deploy API** (`feat/deploy-api`): contract, migration, domain, fresh login, the mounts,
   the repeated warning of [second-factor.md](second-factor.md), and a backend deploy doc.
7. **Page** (`feat/deploy-page`): `/deploy`, the menu link, an end-to-end test with a fake
   status file.
8. **Switch on:** by hand on the server, after everything below.

Steps 5 to 7 reach production switched off, because the variable is unset.

## Before the first rebuild with the deployer (steps 3 and 4)

- The questions under "Before step 3" in [open-questions.md](open-questions.md) are answered.
- The VM test passes.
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
  - a normal login never requests a deploy.

## Before `DEPLOY_USER_SUBJECT` is set

- **Every box in [second-factor.md](second-factor.md) is ticked.** Nothing in the code will
  catch it if not.
- A deploy over SSH has succeeded on the server, and so has a test mail.
- The GitHub account has a second factor, and the ruleset is active.
- `/security-review` has covered the deployer's scripts and units.

## After the first release

Only if wanted:

1. Keep the previous assets for open tabs (replaces D18)
2. Check the second factor in the backend (replaces D12)
3. A backup before deploys with migrations (replaces D14)
