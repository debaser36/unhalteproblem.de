# The second factor

> [!CAUTION]
> **The website does not know whether a second factor was used. Only Keycloak does (D12).**
>
> - The backend will accept a fresh login with **only a password**.
> - If the second factor is removed, or Keycloak's flow changes, **deploys keep working and
>   nothing warns anyone**.
> - Everything on this page is configuration of Keycloak. **No code, test or CI job in this
>   repository can notice when it is wrong.**

## Who checks what

| Check                               | Keycloak | Backend | Host                |
| ----------------------------------- | -------- | ------- | ------------------- |
| Password                            | yes      | no      | no                  |
| **Second factor**                   | **yes**  | **NO**  | **no**              |
| The login is fresh (`auth_time`)    | yes      | yes     | no                  |
| It is the deploy user (`sub`)       | no       | yes     | no                  |
| The commit is newest `main` with CI | no       | no      | yes                 |
| Who asked for the deploy            | no       | yes     | **no, cannot know** |

## How the second factor can be lost

### 1. None is configured

Keycloak's default browser flow asks for a second factor in a _conditional_ subflow, for
users who have one. For everyone else it continues with the password alone. Deleting the last
second factor is therefore enough to turn it off.

### 2. "Forgot password" goes around it

In the [default flows][flows], resetting the password asks for an email link and a new
password, then has the user [set up a new OTP][reset-otp]. **No step asks for the existing
OTP.** Whoever controls the mailbox can thus apparently set a password and an OTP of their own.

This was read in Keycloak's source (`main`, December 2026), not tried on our realm.

### 3. It is deleted with only the password

[CVE-2026-3429][cve] lets a session that only passed the password delete the OTP through the
account API. The [issue][cve-issue] names 26.5.1 as affected and is labelled for the releases
26.4.11, 26.5.7 and 26.6.0. Check the release notes for the version the server runs.

### 4. Someone with rights in Keycloak changes it

- Admins of the realm can remove credentials and change flows.
- The backend's admin client has `manage-users` (for account deletion), which is meant for
  managing users, their credentials included. A leaked `KEYCLOAK_ADMIN_CLIENT_SECRET` must be
  treated as a way into the deploy account.

### 5. Another way to log in has no second factor

An identity provider, a passkey or a changed browser flow can lead around the OTP step.
Every way the deploy account can log in has to be checked.

## Required before switching deploys on

All of it on the production realm. Note the date and the Keycloak version in
[status.md](status.md).

- [ ] The deploy account has a second factor.
- [ ] "Forgot password" cannot get around it: it is off for the realm, or a copy of the reset
      flow asks for the existing second factor **before** the new password. **Tried** with
      only the mailbox.
- [ ] The Keycloak version contains the fix of CVE-2026-3429.
- [ ] **Tried:** while logged in, starting a deploy asks for the password **and** the second
      factor.
- [ ] **Tried:** deleting the second factor in the account console asks for it first.
- [ ] No other way to log in to the account skips the second factor.
- [ ] The mailbox of the account and all Keycloak admin accounts have a second factor.
- [ ] There is a way back in after losing the device (recovery codes, or Keycloak's admin
      console) that does not depend on the mailbox alone.

## Check again

After each of these, repeat everything marked "Tried":

- an update of Keycloak,
- a change to the realm's flows, identity providers or login settings,
- a change of the deploy account's credentials or of `DEPLOY_USER_SUBJECT`.

## Where this warning is repeated

The implementation puts the sentence **"The backend does not check the second factor, see
docs/deploy/second-factor.md"** in each place where someone switches deploys on or works on
the login:

- the description of the module's deploy option and the env example beside it (today
  `nix/backend-module.nix`, `nix/module/` after step 3),
- `DEPLOY_USER_SUBJECT` in `services/backend/src/Config.ts`,
- the callback's freshness check,
- `services/backend/docs/authentication.md`, and the backend's deploy doc.

## If this stops being enough

The backend could require it: a step-up flow in Keycloak and a check of the ID token's `acr`,
which fails closed. That replaces D12.

[flows]: https://github.com/keycloak/keycloak/blob/main/server-spi-private/src/main/java/org/keycloak/models/utils/DefaultAuthenticationFlows.java
[reset-otp]: https://github.com/keycloak/keycloak/blob/main/services/src/main/java/org/keycloak/authentication/authenticators/resetcred/ResetOTP.java
[cve]: https://access.redhat.com/security/cve/cve-2026-3429
[cve-issue]: https://github.com/keycloak/keycloak/issues/47069
