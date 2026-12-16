# Open questions

Nothing blocks the start (the backup unit, steps 1 and 2). Answers move to
[decisions.md](decisions.md).

## Before step 3 (releases)

- **Is the one changed line in the server's nginx config accepted?** The proposal is
  `websiteRoot` under "Releases" in [deployer.md](deployer.md). How the server uses the
  flake is answered there as well, under "The server today".

## Before step 4 (deployer)

- **How do builds stay out of the website's way?** `--cores` limits them. A lower priority is
  a setting of the whole Nix daemon (`nix.daemonCPUSchedPolicy`), which also slows rebuilds.
- **In which language are the scripts?** **Proposed:** `writeShellApplication`, like the
  backup. `CLAUDE.md` wants new backend code in Effect, but the deployer should not depend on
  what it deploys.

## Before step 6 (deploy API)

- **Which Keycloak version runs on the server?** Expected is the latest of stable nixpkgs,
  which is still to be looked up on the server. For CVE-2026-3429, and to try that
  `prompt=login` asks for the second factor again and renews `auth_time`.

## To decide before the step that needs them

- Everything marked **Proposed** in these docs

## Before the courses' code runner is deployed

- **Who updates the runner?** It is a native service on the host (D51 of the courses), so the
  button does not update it (D1). Its contract with the backend could drift apart unless a
  change to the runner also requires a rebuild.
