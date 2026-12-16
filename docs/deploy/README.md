# Deploy: planning docs

The implementation spec for deploying unhalteproblem.de from the website. **Status: planned,
nothing is built.** **To start or continue the implementation, start with [status.md](status.md).**

> [!CAUTION]
> **The second factor is enforced by Keycloak alone. The backend does not check it (D12).**
> If the deploy account loses its second factor, deploys go on with the password alone, and
> nothing reports it. Keycloak's default "forgot password" flow also appears to let whoever
> controls the account's mailbox in without the second factor.
> **Work through [second-factor.md](second-factor.md) before switching deploys on.**

| File                                   | What it covers                                          |
| -------------------------------------- | ------------------------------------------------------- |
| [status.md](status.md)                 | What is done, what comes next, known gaps               |
| [decisions.md](decisions.md)           | What is decided, why, and what follows from it          |
| [second-factor.md](second-factor.md)   | **What protects the deploy login, and what does not**   |
| [access.md](access.md)                 | The deploy user, the role, and confirming a deploy      |
| [deployer.md](deployer.md)             | The service on the host: checks, build, switch, failure |
| [website.md](website.md)               | Endpoints, the page, what is audited                    |
| [rollout.md](rollout.md)               | Build order, requirements for switching it on           |
| [open-questions.md](open-questions.md) | What still has to be decided, in the order to decide it |

Text marked **Proposed** has not been confirmed. Once it is, it moves to `decisions.md` and
the marker goes away. Implementation starts when `open-questions.md` has no blocking
questions left.

## Goals

- One user, named in an env variable on the server, deploys the newest `main` from the website.
- The backend gets no privileges on the host. It can only ask for a deploy.
- A commit on `main` cannot become root on the server through a deploy.
- A failed deploy never puts older code on a newer database schema by itself.

## Not goals

- Changing the NixOS system from the website (D1).
- Choosing a version, or going back to an older one, from the website (D4).
- Deploying without green CI (D5).
