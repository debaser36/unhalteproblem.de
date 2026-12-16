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

These checks come before anything a login writes (user sync, audit entry, session). A refused
attempt leaves the browser's existing session as it was.

**The check of `auth_time` is essential.** `prompt=login` travels through the browser, so a
script can remove it and Keycloak would answer silently from its SSO session. Without the
check, D11 protects nothing.

`auth_time` says when the user logged in, **not how**. It is no evidence of a second factor.

## When it does not work

The browser is navigating, so every outcome is a redirect, never a JSON error. The names are
**Proposed**: a schema `DeployErrorReason` in `lib/api`, in the parameter `deploy_error`.

| Where    | What                                       | Redirect to                          |
| -------- | ------------------------------------------ | ------------------------------------ |
| confirm  | Not the newest, blocked, or a deploy runs  | `/deploy?deploy_error=notDeployable` |
| confirm  | Login rate limit                           | `/deploy?deploy_error=rateLimited`   |
| callback | Cancelled at Keycloak                      | `/deploy?deploy_error=cancelled`     |
| callback | Another `sub`                              | `/deploy?deploy_error=wrongUser`     |
| callback | `auth_time` missing or too old             | `/deploy?deploy_error=staleLogin`    |
| callback | State, `iss`, token or anything unexpected | `/deploy?deploy_error=failed`        |
| callback | Logged in, but the request was not written | `/deploy?deploy_error=requestFailed` |
| callback | Restricted                                 | `/?login_error=restricted`, as today |
| callback | Attempt unknown or expired                 | `/?login_error=expired`, as today    |

An expired attempt is not returned, so the callback cannot know that it was for a deploy. A
403 (no role, foreign `Origin`) stays a 403: the page never sends such a request.

## What this does not protect against

- **A compromised backend** skips all of the above and writes the request file itself. The
  host limits what that achieves to a deploy of the newest `main` with green CI, if the
  module is unchanged.
- **Keycloak's page does not name the commit.** An XSS bug could start the flow and hope that
  the user logs in. It achieves no more than the same deploy.
- **Whoever can push to `main`** does not need the button to prepare an attack, only for
  someone to press it (D4).
