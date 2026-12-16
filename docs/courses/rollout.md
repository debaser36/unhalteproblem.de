# Rollout

Learners get one release with everything in D18. Internally it is built in steps, riskiest
first. Each step is a branch of its own that can be merged to `main`. **Proposed** order:

1. **Sandbox prototype** in the dev shell (done). The result is `stack sandbox`, which the later
   steps build on (D44). It answers:
   - Does gVisor (or nsjail) run gcc, gdb and AddressSanitizer? If gdb does not work, D13 and
     D14 have to be decided again. **Answered:** gVisor runs all three, without root.
   - How long does a run take, and how many fit at the same time on 4 cores that are shared
     with the website? **Answered on the laptop:** about 1.4 s, and 3 at once on 3
     cores, about 85 per minute, without slowing the website. To be measured again on the
     server.
   - Do limits per run work as a normal user and as a system service? **Partly answered:** they
     work as a normal user (`stack sandbox`, attack tests). The system service follows in
     step 5.
   - Can variables be read at the end of a function, and is uninitialized memory the same on
     every run? gdb reads variables at a breakpoint, and a fixed pattern
     makes uninitialized memory the same. **Answered:** gdb stops at the end of any function,
     found in the machine code (see [exercises.md](exercises.md)).
2. **Courses domain:** the `courseEditor:<course>` role, contract, migrations, drafts,
   versions, the lesson format, and creating and deleting a course. **Started:** the models
   are done, the migration is next ([status.md](status.md)).
3. **Lesson page:** text, quiz, answer and gaps blocks, split screen. Videos: the block, the
   upload script and the nginx setup.
4. **Course editor:** outline, lessons and the blocks of step 3, preview, JSON export and
   import.
5. **Runner service:** the native service and its socket, queue, limits, the exercise block
   for learners and in the course editor with several files and locked code, Run, and `output`
   checks. Whether the sandbox works on GitHub's CI machines is found out here, not in
   step 1.
6. **Memory:** the memory reader, `memory` checks, recording and diagrams (D22).
7. **More checks:** `function` and `tests`, hints and solution.
8. **Publishing:** the background job with all checks, restoring, unpublishing and locks, and
   re-checks after a compiler update.
9. **Progress:** contract, migration, backend domain, account deletion, privacy policy, login
   handoff.
10. **Public pages:** course overview, navigation, crawler pages, sitemap.

The first course ([c-course.md](c-course.md)) is written in the course editor from step 4 on.
Lessons of part 1 can only be finished after step 6.

## After the first release

1. Course requests from other users (D32) and requests to unpublish (D46)
2. Video uploads on the website (D35)
3. Markdown files, if they are still wanted (D38)

## Hidden until the release

Merged steps reach production before the release, and the course is written there (D37). It
stays invisible because it is not published. The course pages stay out of the navigation, the
sitemap and the crawler pages until step 10.

`RUNNER_ACCESS` is `off` until the runner has passed its review and the attack tests below,
then `editors` while the course is written, and `everyone` at the release.

## Before the first real lesson is written in production

- The backups include all course tables, and a restore has been tried. Git has no copy of the
  content.
- The video files are backed up as well. The existing backup only covers the database.

## Before the runner is switched on for anyone

- The limits are chosen, and the self-test at startup works (D44).
- Review by the `effect-reviewer` agent and `/security-review`.
- Attack tests against the sandbox, in the dev shell: fork bomb, memory and disk exhaustion,
  endless output, network access, reading host files, `#include` of host files.
  They exist in `nix/sandbox/attacks/` and pass as a normal user, with the prototype's limits.

## Before the release

- Both reviews for the branches that touch authorization and sessions, as `CLAUDE.md`
  requires: the role (step 2), publishing (step 8), progress and login (step 9).
- A load test in the dev shell with a full queue, while checking that the website stays fast
  on the cores that are left.
