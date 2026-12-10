# Rollout

Learners get one release with everything except course requests, import and export, and
video uploads on the website (D18, D35, D37, D38). Internally
it is built in steps, riskiest first. Each step is a branch of its own that can be merged
to `main`. **Proposed** order:

1. **Sandbox prototype** on the laptop, as a stand-in for the server (D41). It answers:
   does gVisor (or nsjail) run gcc, gdb and AddressSanitizer, how long does a run take, and how many fit at the
   same time? If gdb does not work, D13 and D14 have to be decided again. The result is
   `stack sandbox`, which the later steps build on (D44).
2. **Courses domain:** the `courseEditor:<course>` role, contract, migrations, drafts,
   versions, and creating and deleting a course.
3. **Lesson page:** text, video, quiz, answer and gaps blocks, split screen.
4. **Editor:** outline, lessons and the blocks of step 3, preview.
5. **Runner service:** started by `stack up`, queue, limits, `output` checks, and the exercise block for
   learners and in the editor.
6. **Memory:** the memory reader, `memory` checks, recording and diagrams (D22).
7. **More checks:** `function` and `tests`, hints and solution.
8. **Publishing:** the background job with all checks, restoring, unpublishing and locks.
9. **Progress:** contract, migration, backend domain, account deletion, privacy
   policy, login handoff.
10. **Public pages:** course overview, navigation, crawler pages, sitemap.

The first course ([c-course.md](c-course.md)) is written in the editor from step 4 on.
Lessons of part 1 can only be finished after step 6.

## After the first release

1. Course requests from other users (D32)
2. Import and export (D38)
3. Video uploads on the website (D35)

## Hidden until the release

Merged steps reach production before the release, and the course is written there (D37).
It stays invisible because it is not published. The course pages stay out of the
navigation, the sitemap and the crawler pages until step 10.

`RUNNER_ACCESS` is `off` until the runner has passed its review and the attack tests
below, then `editors` while the course is written, and `everyone` at the release.

## Before the runner is switched on for anyone

- The limits are chosen, and the self-test at startup works (D44).
- Review by the `effect-reviewer` agent and `/security-review`.
- Attack tests against the sandbox, in the dev shell: fork bomb, memory and disk exhaustion, endless
  output, network access, reading host files, `#include` of host files.

## Before the release

- Both reviews for the branches that touch authorization and sessions, as `CLAUDE.md`
  requires: the role (step 2), publishing (step 8), progress and login (step 9).
- A load test in the dev shell with a full queue, while checking that the website stays
  fast.
- Backups include all course tables and the video files, and a restore has been tried.
  Git no longer has a copy of the content.
