# Access

Who may deploy (D9, D10), and how a deploy is confirmed (D11).

> [!CAUTION]
> **The backend does not check the second factor (D12).** See
> [second-factor.md](second-factor.md).

## Configuration

In the backend's env file on the server (`environmentFiles` of the module):

```sh
# The backend does not check the second factor, see docs/deploy/second-factor.md
DEPLOY_USER_SUBJECT=<the Keycloak sub>
```

- The name is **Proposed**. Unset means off. An empty or invalid value fails at startup.
- It holds one subject, not a list.
- The user must have logged in once to look the subject up:

  ```sh
  sudo -u unhalteproblem psql unhalteproblem -c 'SELECT subject, username FROM users'
  ```

- On the server the line belongs in the sops template `unhalteproblem-backend.env`. A rebuild
  that changes the template restarts the container (`restartUnits`), so changing the user
  takes a rebuild and nothing else.

## The role (D10)

**Proposed** implementation:

- `websiteDeployer` joins `Role` in `lib/api`, so `Authorized("websiteDeployer")`,
  `RequireRoles` and the website's role checks work unchanged.
- A new schema `GrantableRole` is `Role` without it. The grant and revoke endpoints take
  `GrantableRole`, so they answer 400 for it. Without this they would run into the database's
  check and answer 500.
- The role checks of `user_roles` and `user_role_changes` stay as they are and refuse it.
- One function in `#auth` adds the role to the stored roles if the session's `sub` equals the
  variable. `Authentication` uses it, and so does the login callback.
- The admin API's user list shows stored roles, so it does not show `websiteDeployer`.

A restricted or deleted user gets no session, and therefore cannot deploy (D19).

## Confirming a deploy (D11)

```text
/deploy     -- form POST: SHA -->  backend: role, Origin; stores a login attempt with the SHA
backend     -- 303 ------------->  Keycloak, prompt=login: password, second factor
Keycloak    -- callback -------->  backend: the checks below, audit entry, request file
backend     -- 302 ------------->  /deploy, which polls the status
```

- **A form POST,** like the logout: the website's CSP has no `form-action`, so the redirect
  to Keycloak works.
- **The login attempt carries the SHA** (a nullable column in `auth_login_attempts`). It is
  already single-use, expires, and is bound to the browser by its cookie.
- **The login rate limit applies.**

The callback of such an attempt does everything a normal login's does, and also:

1. `sub` equals `DEPLOY_USER_SUBJECT`. Otherwise nothing is deployed and no session is created.
2. `auth_time` is present and not before the attempt's creation (**Proposed:** 5 seconds of
   clock skew allowed). Otherwise the same.
3. The user is not restricted, as for every login.
4. Only then it runs the deploy command, with the proof from `#auth/Authorization`.

**The check of `auth_time` is essential.** `prompt=login` travels through the browser, so a
script can remove it and Keycloak would answer silently from its SSO session. Without the
check, D11 protects nothing.

`auth_time` says when the user logged in, **not how**. It is no evidence of a second factor.

## What this does not protect against

- **A compromised backend** skips all of the above and writes the request file itself. The
  host limits what that achieves to a deploy of the newest `main` with green CI, if the
  module is unchanged.
- **Keycloak's page does not name the commit.** An XSS bug could start the flow and hope that
  the user logs in. It achieves no more than the same deploy.
- **Whoever can push to `main`** does not need the button to prepare an attack, only for
  someone to press it (D4).
