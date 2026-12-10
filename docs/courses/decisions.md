# Decisions

## D1: Content is Markdown in git

> **Changed:** replaced by D31. The files remain as the import and export format.

Lessons are Markdown files with typed blocks (directives). Exercises are
folders with starter code, a reference solution and tests.

- **Why:** content is versioned and reviewable, and CI can check that every
  reference solution passes its own tests.
- **Cost:** fixing a typo needs a commit and a deploy. The TipTap editor of the
  blog is not used for courses.

## D2: C code compiles and runs on the server

- **Why:** a real toolchain with real behavior, including segfaults.
- **Required:** heavy, configurable rate limiting, including a hard cap on how
  many compiler instances run at the same time.
- **Cost:** the server runs strangers' code. Isolation is part of the first
  version, not a later hardening step. See [code-runner.md](code-runner.md).

## D3: Courses are open, progress needs an account

- Anyone can read the courses without logging in.
- Progress is stored on the server for logged-in users only. It is **not** kept
  in the browser, so there are no merge rules.
- Guests see a notice that saving progress needs logging in or registering.
- **Follows:** progress is personal data, so it must be covered by the privacy
  policy and removed by account deletion. Deletion keeps the user's row as a
  tombstone, so a foreign key with `ON DELETE CASCADE` would never fire:
  `UserCommands.deleteAccount` has to delete progress explicitly.

## D4: Videos are self-hosted

- Files are served from our own origin, outside git and Postgres.
- **Why:** no third-party tracking, and no exception in the CSP (`media-src`
  falls back to `default-src 'self'`).
- **Cost:** encoding, storage, backups and bandwidth are ours. The existing
  media domain does not fit: it takes images up to 5 MiB and stores them in
  Postgres.

## D5: Everyone can run code, with the same limits

- Guests and logged-in users get the same quota. **Proposed:** guests are counted
  by IP address (IPv6 by /64, like the existing limits), logged-in users by
  account.
- **Cost:** guests behind one shared IP share a quota, and the limit has to be
  strict enough for anonymous use, so it also applies to registered learners.

## D6: The runner is on the web server, sandboxed

- **Why:** no second machine to pay for and maintain.
- **Cost:** a sandbox escape lands on the machine that holds the database and
  secrets, and compiling competes with the website for CPU and memory.
- **Follows:** the sandbox and the resource limits in
  [code-runner.md](code-runner.md) are release requirements.

## D7: A short queue when all slots are taken

- A run waits in a queue of limited length while the page shows a spinner and a
  notice. If the queue is full or the wait too long, the learner is asked to try
  again.
- Guests and logged-in users wait in the same line.

## D8: Editor code survives the login once

- When a guest logs in from a lesson, the current editor text is kept in that
  tab's `sessionStorage`, restored after the login, and then deleted.
- This is the only exception to D3. It holds unsaved code, never progress, so
  there is still nothing to merge.

## D9: Interactive fields of the first version

- Choice quiz, typed answer, gaps in code, memory diagram, and the coding
  exercise, which may start from an empty editor.
- **Cost:** the memory diagram is by far the most work, so it should not hold up
  the other blocks.

## D10: Exercises have four kinds of checks

- Console output for a given input, return values of a named function, unit
  tests, and the state of memory (variables and pointers).
- An exercise declares which it uses. See [exercises.md](exercises.md).

## D11: Required blocks complete a lesson, nothing is locked

- A lesson is complete once all its quizzes and exercises are solved, except the
  ones marked optional. A lesson without any has a "Mark as done" button.
- Every lesson is open to everyone at any time.

## D12: Progress and the latest code are saved

- One version of the code per user and exercise, saved when they run it. There is
  no history of attempts.
- **Follows:** the code is user-written content. It has a size limit, and account
  deletion removes it together with the progress (D3).
- **Follows:** a guest who logs in (D8) may already have saved code for the same
  exercise. **Proposed:** show the code they just wrote, offer to switch to the
  saved version, and overwrite the saved one only when they run.

## D13: Memory checks use a debugger in the sandbox

- gdb stops the program at a given point and reads variables by name, so learners
  write plain C without helper macros.
- **Cost:** slower runs and a bigger sandbox. Whether gdb works inside the chosen
  sandbox is unproven and has to be part of the sandbox prototype: gdb needs
  `ptrace`, which strict sandboxes restrict.

## D14: Memory diagrams are recorded from real code

> **Changed:** the server records diagrams from the editor and stores them in the database, not next to the lesson (D31).

- The author writes a C snippet. A tool runs it once under the debugger and writes
  every step to a file that is committed next to the lesson.
- Live tracing of learners' own code is not planned.

## D15: Hints at any time, the solution later

- Hints open one by one at any time. The reference solution unlocks after the
  exercise is solved or after 3 failed checks.
- The count of failed checks is kept in the page only, so it resets on reload.
  **Proposed:** this also applies to logged-in users, which avoids storing
  attempts (D12).
- The lock is a nudge, not a secret: the solution can be found in the page's data.

## D16: English first, translatable

- Courses are written in English. The format and URLs allow translations per
  lesson, German first. See "Translations" in [harness.md](harness.md).
- The website's own interface (buttons, menus) is English and not part of this.

## D17: Split screen on desktop

- Text on the left, the editor with its output on the right, always visible.
- Phones are not the target audience. Lessons stack in one column there and stay
  readable, but the editor is not optimized for them.
- **Follows:** lessons without an exercise use the full width.

## D18: One public release with everything

> **Changed:** the editor is part of this release, course requests are not (D37).

- The first release has all block types, all checks and a complete first course.
- **Cost:** no feedback from real learners until then. The build order in
  [rollout.md](rollout.md) therefore starts with the riskiest parts.

## D19: Videos are uploaded by a script with a manifest

> **Changed:** videos are registered in the database instead of a manifest in git, and the check runs when publishing (D31, D35).

- A command encodes the video, copies it to the server over SSH, and records its
  ID, size and checksum in a manifest in git.
- The build fails if a lesson refers to a video that is not in the manifest.
- **Follows:** file names contain the checksum, so a replaced video gets a new URL
  and can be cached for good.

## D20: A course is complete in every language it offers

> **Changed:** checked when publishing instead of in the build, so a draft may be incomplete (D31).

- `course.yaml` lists the languages of a course. The build fails if any lesson,
  title or hint is missing in one of them.
- There is no fallback to English and no partly translated course.
- **Follows:** a new lesson in a course with two languages needs both texts before
  it can be released.

## D21: The editor follows the task

- A lesson can have several exercises. Each task in the text has an "Open in editor"
  button, and tabs above the editor switch between them.
- Scrolling never changes the open exercise. The open task is highlighted in the
  text. Switching keeps the code of the other exercises while the page is open.

## D22: The C course starts with memory

- Order: what a program is (D28), memory, variables and pointers, then math, then logic (branching, loops),
  then everything else (structs, macros, and so on). See
  [c-course.md](c-course.md).
- **Follows:** memory diagrams and `memory` checks are needed from the first
  lessons on, so they are built before the `function` and `tests` checks.

## D23: Solved stays solved

- Changing an exercise never takes away progress. If a task becomes a different one,
  it gets a new ID.

## D24: Only admins see drafts

> **Changed:** a course's own editors see its draft too. Admins can preview it but not edit it (D32).

- Drafts carry a "Draft" label for admins. Everyone else gets a 404.
- **Follows:** lesson content is served by the backend, which checks the role. It
  must not be part of the website's bundle, which anyone can download.
- **Follows:** drafts are only as private as the git repository they are in.

## D25: The first release has all four parts of the C course

- **Cost:** the longest wait before the first learner, roughly 35 lessons or more.
- **Follows:** part 4 needs a fixed list of lessons, otherwise the release has no
  end. Topics outside that list become later lessons or a second course.

## D26: Functions end the memory part

- Parameters are copies in new memory, which is why `swap` needs pointers.
- **Follows:** `function` and `tests` checks can be used from the end of part 1 on.

## D27: AddressSanitizer is on by default, per exercise

- Bad accesses stop the program and report the line. An exercise can switch it off to
  show raw behavior.
- **Follows:** `memory` checks use a separate build without it.
- It does not find reads of uninitialized variables. Compiler warnings (`-Wall
-Wextra`) find some of them.
- It reserves a huge range of addresses, so memory is limited through cgroups and not
  through `ulimit -v`. Its leak check needs `ptrace`, so the sandbox prototype covers
  that too.

## D28: The C course opens with what a program is

- One short lesson before any pointers: the CPU executes instructions that are in
  memory, working on values that are in memory, and a compiler turns readable C into
  these instructions. It introduces memory and the compiler, without going deep.

## D29: Limits are environment variables

> **Changed:** the values are chosen in the dev shell, not by measuring on the server (D44).

- Every limit of the code runner is an environment variable. This spec names the
  limits but sets no values: they depend on the server and are chosen after measuring
  on it.

## D30: The exercise format is accepted

- The files described in [exercises.md](exercises.md) are comfortable to write. They are
  the format for import and export (D31).

## D31: The database is the source of truth

- Replaces D1. Courses are stored in the database and edited on the website. The files
  remain as a format for import and export.
- **Why:** courses can be edited on the website, and fixes are live without a deploy.
- **Cost:** git no longer provides history and review, and CI does not see the content.
- **Follows:** published versions are kept (D34), and the checks planned for the build
  run when a course is published.

## D32: One editor role per course, created by request

- `courseEditor:<course>`, as with `blogEditor:<blog>`. Any user can request a course,
  and an admin approves it, which creates the course and grants the role.

## D33: The editor is visual

- It extends the blog's editor with course blocks. There is no Markdown editor.
- **Cost:** the most interface work of the options, and converting to and from the files
  must lose nothing.

## D34: A course is published as a whole

- Changes collect in a draft. Publishing checks everything and replaces the public
  version in one step. Old versions can be restored.
- **Cost:** an unfinished lesson holds back a fix in another one.
- Course editors publish on their own. Admins can unpublish any course.

## D35: Videos are picked from a list at first

- Nico uploads videos with the script, and editors pick them. Uploads on the website are
  planned for later.

## D36: No AI in the editor for now

- AI could be added later, since it would fill in the same blocks.

## D37: The editor is part of the first release, requests are not

- The editor is built early, and the C course is written in it. Requests from other users
  open after the first release.
- **Follows:** the course is written in production before it is public, so the runner has
  to work there for course editors while it is still closed to everyone else.

## D38: Import and export come after the first release

- The C course is written in the editor, so the files are not needed before.

## D39: Who may delete a course

- Editors can delete their own course as long as it was never published. Only
  superAdmins can delete a course that was, because learners' progress goes with it.
- Deleting a course removes its `courseEditor:<course>` role from everyone who has it.

## D40: Unpublishing by an admin locks a course

- Its editors cannot publish it again until an admin or superAdmin unlocks it.

## D41: The laptop stands in for the server

> **Changed:** the limits do not have to be measured on the server (D44).

- The sandbox prototype is built and tested on Nico's laptop. We assume that gcc, gdb
  and everything else it needs also runs on the real server.
- **Cost:** the laptop answers whether the tools work together inside the sandbox, not
  how fast the server is or how many runs it can take. The limits (D29) still have to be
  measured on the server before the runner is switched on.

## D42: The roles are accepted

- The roles and who may do what, as described in [editor.md](editor.md).

## D43: Videos are MP4 or WebM, captions are optional

- MP4 with H.264 video and AAC audio, or WebM with VP9 video and Opus audio. One file
  per video is enough, since all current browsers play both.
- At most 1080p and 500 MB per file.
- Other formats and codecs, and larger files, are refused.

## D44: The sandbox is developed and tested in the dev shell

- The dev shell runs the real sandbox, so nothing has to be tested on the server. See
  "Development" in [code-runner.md](code-runner.md).
- The server has 4 cores and up to 24 GB of memory for this, which is enough for the
  courses. The limits (D29) are chosen in the dev shell with the runner held to 4 cores.
- **Cost:** differences between the laptop and the server, such as the kernel, only show
  after deploying. **Proposed:** the runner tests its sandbox whenever it starts, and
  refuses to run code if that fails.
