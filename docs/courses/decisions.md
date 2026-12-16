# Decisions

Only what applies now. Earlier versions of a decision are in the git history. The numbers
never change, so a replaced decision keeps its number and names its successor.

## Content and structure

### D1: Replaced by D31

### D9: Interactive fields of the first version

- Choice quiz, typed answer, gaps in code, memory diagram, and the coding exercise, which
  may start from an empty editor.
- **Cost:** the memory diagram is by far the most work, so it should not hold up the other
  blocks.

### D11: Required blocks complete a lesson, nothing is locked

- A lesson is complete once its required blocks are solved. Quizzes, typed answers, gaps and
  exercises with checks are required unless they are marked optional. Videos, diagrams and
  exercises without checks never are.
- A lesson without required blocks has a "Mark as done" button.
- Every lesson is open to everyone at any time.

### D16: English first, translatable

- Courses are written in English. The stored format and the URLs allow translations, German
  first. See "Languages" in [harness.md](harness.md).
- The interface for translating is built when the first translation is planned, not for the
  first release.
- The website's own interface (buttons, menus) is English and not part of this.

### D17: Split screen on desktop

- Text on the left, the code editor with its output on the right, always visible.
- Phones are not the target audience. Lessons stack in one column there and stay readable,
  but the code editor is not optimized for them.
- **Follows:** lessons without an exercise use the full width.

### D20: A course is complete in every language it offers

- A course lists its languages, and publishing fails if a lesson, title or hint is missing in
  one of them. A draft may be incomplete.
- There is no fallback to English and no partly translated course.

### D21: The code editor follows the task

- A lesson can have several exercises. Each task in the text has an "Open in editor" button,
  and tabs above the code editor switch between them.
- Scrolling never changes the open exercise. The open task is highlighted in the text.
  Switching keeps the code of the other exercises while the page is open.

### D31: The database is the source of truth

- Courses are stored in the database and edited on the website, so fixes are live without a
  deploy.
- **Cost:** git provides no history or review of the content, and CI does not see it.
- **Follows:** published versions are kept (D34), and the content is checked when a course is
  published.

### D53: The stored lesson format can change safely

- A change to the format either only adds optional parts, or comes with a migration of all
  stored drafts and published versions.
- **Why:** real lessons are written while later steps still extend the format.

### D55: Exercises are stored once, beside the texts

- A lesson has one text per language. Exercises and diagrams are stored once per lesson, and
  every text refers to them.

### D60: A lesson holds its title and slug

- The outline has the course's title, description, languages and programming language, and
  its parts with their titles and the IDs of their lessons in order.
- A lesson has a permanent ID, its slug, and a title in each of its texts.
- **Why:** renaming a lesson and editing it is one save, which cannot conflict with someone
  reordering the course.
- **Cost:** the navigation needs the lessons' titles besides the outline.

### D61: The first format has all seven blocks

- Version 1 of the stored format defines text, video, diagram, quiz, answer, gaps and
  exercise with all four kinds of checks, also those that are built in later steps.
- **Cost:** what steps 5 to 7 find out may need a migration of the format (D53).

### D63: The code of gaps is stored once

- The code of a `gaps` block, its accepted answers and whether it is optional are stored once
  per lesson, like exercises (D55). Its task is part of each text.
- **Why:** code is the same in every language.

### D64: Every course has English

- A course's languages always include English (D16), whose URLs have no prefix.

## Exercises

### D10: Exercises have four kinds of checks

- Console output for a given input, return values of a named function, unit tests, and the
  state of memory (variables and pointers).
- An exercise declares which it uses. See [exercises.md](exercises.md).

### D13: Memory checks use a debugger in the sandbox

- gdb reads variables by name, so learners write plain C without helper macros.
- **Cost:** slower runs and a bigger sandbox. gdb needs `ptrace`, which strict sandboxes
  restrict, so the prototype has to show that it works inside.
- **The prototype shows it works** in gVisor, without root. One gdb start costs 1–1.5 s.

### D14: Memory diagrams are recorded from real code

- The author writes a C snippet in the course editor. The server runs it once under the
  debugger and stores every step.
- Recordings are stored separately from the lesson, and only the server writes them.
- Live tracing of learners' own code is not planned.

### D15: Hints at any time, the solution later

- Hints open one by one at any time. The reference solution unlocks after the exercise is
  solved or after 3 failed checks.
- The count of failed checks is kept in the page only, so it resets on reload.
  **Proposed:** this also applies to logged-in users, which avoids storing attempts (D12).
- The lock is a nudge, not a secret: the solution can be found in the page's data.

### D23: Solved stays solved

- Changing an exercise never takes away progress. If a task becomes a different one, it
  becomes a new exercise.

### D27: AddressSanitizer is on by default, per exercise

- Bad accesses stop the program and report the line. An exercise can switch it off.
- **It is off in exercises that show addresses**, because it puts gaps between variables.
- `memory` checks and diagrams use a separate build without it.
- It does not find reads of uninitialized variables. Compiler warnings find some of them.
- It reserves a huge range of addresses, so memory is limited through cgroups and not through
  `ulimit -v`. Its leak check needs `ptrace`, so the prototype covers that too.
- **The prototype shows both work** in gVisor, the leak check included, as long as the build
  passes `-O0` (see the toolchain in [code-runner.md](code-runner.md)).

### D30: The structure of an exercise is accepted

- Title, hints, files, reference solution and checks, as described in
  [exercises.md](exercises.md).

### D45: An exercise can have several files

- Source files and headers, shown as tabs in the code editor. One file is the normal case.

### D47: Diagrams show addresses

- Every variable is shown with an address, its size and its bytes. The addresses are stable
  examples, but the distances between variables are the real ones.
- **Why:** the first part of the C course is about addresses and distances in memory.

### D48: Memory checks can see changes, and code can be locked

- A check can expect a sequence of values ("`x` is 7, then 42"), not only the final state.
- The author can lock parts of the code, so learners only edit the rest.
- A check can forbid names in the part learners edit, so "change `x` through `p`" cannot be
  solved with `x = 42`.

### D49: Run and Check are separate

- **Run** runs the program with the learner's own input. **Check** runs the checks.
- An exercise without checks is a place to experiment. It is never required.

### D56: The code editor is CodeMirror

- It supports locked parts, works with the website's CSP and is much smaller than Monaco.

### D57: Typed answers ignore extra spaces, not case

- Upper and lower case matter, as in C. The author can turn that off.

### D62: Numbers are compared by value, gaps as C reads them

- A typed answer is either text (D57) or a number. Numbers are compared by value, so `42`
  and `0x2A` are the same.
- Gaps in code are compared piece by piece as C reads them, so `p+1` and `p + 1` are the
  same. Upper and lower case always matter.

### D65: The solution is stored per editable part

- Each editable part of a file has its starter code and its solution. Locked parts have only
  their code, and a read-only file has only locked parts.
- **Why:** a reference solution cannot differ from the locked code (D48).

## Running code

### D2: C code compiles and runs on the server

- **Why:** a real toolchain with real behavior, including segfaults.
- **Required:** heavy, configurable rate limiting, including a hard cap on how many runs are
  active at the same time.
- **Cost:** the server runs strangers' code. Isolation is part of the first version, not a
  later hardening step. See [code-runner.md](code-runner.md).

### D5: Everyone can run code, with the same limits

- Guests and logged-in users get the same quota. **Proposed:** guests are counted by IP
  address (IPv6 by /64, like the existing limits), logged-in users by account.
- **Cost:** guests behind one shared IP share a quota, and the limit has to be strict enough
  for anonymous use, so it also applies to registered learners.

### D6: The runner is on the web server, sandboxed

- **Why:** no second machine to pay for and maintain.
- **Cost:** a sandbox escape lands on the machine that holds the database and secrets, and
  compiling competes with the website for CPU and memory.
- **Follows:** the sandbox and the resource limits are release requirements.

### D7: A short queue when all slots are taken

- A run waits in a queue of limited length while the page shows a spinner and a notice. If
  the queue is full or the wait too long, the learner is asked to try again.
- Guests and logged-in users wait in the same line.

### D29: Limits are environment variables

- Every limit of the code runner is an environment variable. This spec names the limits but
  sets no values. They are chosen in the dev shell (D44).

### D41: Replaced by D44

### D44: The sandbox is developed and tested in the dev shell

- The dev shell runs the real sandbox, so nothing has to be tested on the server. We assume
  that gcc, gdb and everything else it needs also runs there.
- The server has 4 cores and up to 24 GB of memory, shared with the website and the
  database. The dev shell holds the whole stack to 4 cores and gives the runner fewer.
- **Cost:** differences between the laptop and the server, such as the kernel, only show
  after deploying. **Proposed:** the runner tests its sandbox whenever it starts, and refuses
  to run code if that fails.

### D51: The runner is a native service behind a Unix socket

- On the server it is a systemd service, not a container like the backend: the sandbox would
  have to run inside the container's own restrictions.
- The backend reaches it through a Unix socket, so it has no network port.

### D52: One click is one run with one time limit

- Run and Check each count as one run, however many builds and program starts they need. One
  time limit covers all of it.

### D54: Compiler updates re-check published courses

- After the toolchain has changed, all published reference solutions are checked again.
  Failures are shown to editors and admins. Nothing is unpublished automatically.

### D58: The sandbox is gVisor

- **Why:** it puts its own kernel between learners' code and the host, which holds the
  database (D6). The prototype shows that gcc, gdb and AddressSanitizer with its leak check
  run in it without root, and gdb's `ptrace` never reaches the host's kernel.
- **Cost:** starting a process takes about 50 ms, so runs have to start few of them, and gcc
  runs without the Nix wrappers. A sandbox takes about 0.35 s to start.
- nsjail and bubblewrap are no longer considered.

### D59: Default limits, measured on the laptop

- **Why:** the prototype measured them in the dev shell (D44, [code-runner.md](code-runner.md)).
  They are the reference until they are measured again on the server, which is an ARM machine
  (Ampere, aarch64) while the laptop is an Intel x86-64 one.

| Variable                    | Default  | Based on                                                        |
| --------------------------- | -------- | --------------------------------------------------------------- |
| `RUNNER_ACCESS`             | `off`    | The rollout switches it on after the reviews                    |
| `RUNNER_RATE_LIMIT`         | 10       | Not measured: a learner clicking Run every few seconds          |
| `RUNNER_RATE_LIMIT_WINDOW`  | 1 minute | Not measured                                                    |
| `RUNNER_CLIENT_CONCURRENCY` | 1        | One person never needs two runs at once                         |
| `RUNNER_MAX_SOURCE_SIZE`    | 16 KiB   | Half the 32 KiB request limit, room for the JSON around it      |
| `RUNNER_CONCURRENCY`        | 3        | One run per core of `RUNNER_CPU_LIMIT`; more only slows runs    |
| `RUNNER_CPU_LIMIT`          | 3        | 4 cores, one stays with the website and the database            |
| `RUNNER_QUEUE_LENGTH`       | 25       | About 20 s of runs at the measured 1.4 runs per second          |
| `RUNNER_QUEUE_TIMEOUT`      | 20 s     | Wait and run together stay well below nginx's 60 s              |
| `RUNNER_TIMEOUT`            | 10 s     | The smallest run takes 1.4 s, a full check several builds       |
| `RUNNER_PROGRAM_TIMEOUT`    | 3 s      | One program start with AddressSanitizer takes about 0.2 s       |
| `RUNNER_MEMORY_LIMIT`       | 256 MiB  | gVisor and hello world 45 MiB, gdb 67 MiB, plus `/tmp` (64 MiB) |
| `RUNNER_PROCESS_LIMIT`      | 32       | Counted inside gVisor; exercises need a handful                 |
| `RUNNER_OUTPUT_LIMIT`       | 64 KiB   | Far more than an exercise prints; endless output stops at once  |

- **Fixed, not variables:** two cores per run, 64 MiB for `/tmp`, and 1024 host tasks per run
  as a safety net (gVisor alone runs about 170).
- **Cost:** the CPU numbers can differ noticeably on the server, so `RUNNER_CONCURRENCY`,
  the queue and the timeouts are the first to check there. The rate limit is a guess and is
  adjusted once real learners use it.

## Accounts and progress

### D3: Courses are open, progress needs an account

- Anyone can read the courses without logging in.
- Progress is stored on the server for logged-in users only. It is **not** kept in the
  browser, so there are no merge rules.
- Guests see a notice that saving progress needs logging in or registering.
- **Follows:** progress is personal data, so it must be covered by the privacy policy and
  removed by account deletion. Deletion keeps the user's row as a tombstone, so a foreign key
  with `ON DELETE CASCADE` would never fire: `UserCommands.deleteAccount` has to delete
  progress explicitly.

### D8: Code survives the login once

- When a guest logs in from a lesson, the code of **all exercises they changed in it** is kept
  in that tab's `sessionStorage`, restored after the login, and then deleted.
- This is the only exception to D3. It holds unsaved code, never progress, so there is still
  nothing to merge.

### D12: Progress and the latest code are saved

- One version of the code per user and exercise, saved on every Run and Check, even if the
  run is then refused because the queue is full. There is no history of attempts.
- **Follows:** the code is user-written content. It has a size limit, and account deletion
  removes it together with the progress (D3).
- **Follows:** a guest who logs in (D8) may already have saved code for the same exercise.
  **Proposed:** show the code they just wrote, offer to switch to the saved version, and
  overwrite the saved one only on the next Run or Check.

## Course editor and roles

### D24: Drafts are visible to the course's editors and to admins

- Drafts carry a "Draft" label. Admins can preview them but not edit them. Everyone else gets
  a 404. There is no role for test readers.
- **Follows:** lesson content is served by the backend, which checks the role. It must not be
  part of the website's bundle, which anyone can download.

### D32: One editor role per course, created by request

- `courseEditor:<course>`, as with `blogEditor:<blog>`. Any user can request a course, and an
  admin approves it, which creates the course and grants the role.

### D33: The course editor is visual

- It extends the blog's editor with course blocks. There is no Markdown editor.
- **Cost:** the most interface work of the options.

### D34: A course is published as a whole

- Changes collect in a draft. Publishing checks everything and replaces the public version in
  one step. Old versions can be restored.
- **Cost:** an unfinished lesson holds back a fix in another one.
- Course editors publish on their own. Admins can unpublish any course.

### D36: No AI in the course editor for now

- AI could be added later, since it would fill in the same blocks.

### D39: Who may delete a course

- Editors can delete their own course as long as it was never published. Only superAdmins can
  delete a course that was, because learners' progress goes with it.
- Deleting a course removes its `courseEditor:<course>` role from everyone who has it.

### D40: Unpublishing by an admin locks a course

- Its editors cannot publish it again until an admin or superAdmin unlocks it.

### D42: The roles are accepted

- The roles and who may do what, as described in [editor.md](editor.md).

### D46: Editors request unpublishing

- Editors cannot unpublish their own course. They can request it, and an admin or superAdmin
  decides.
- Unpublishing on request does not lock the course, unlike D40.
- These requests come after the first release, together with course requests.

### D50: Export and import as JSON from the start

- The course editor can export and import a course as JSON from the first version on.
- **Why:** a second copy of the content besides the backups, and a way to move courses
  between the laptop and production.

### D66: The names in the editor spec are accepted

- Endpoints, tables and types are named as in [editor.md](editor.md).

### D67: What a complete draft is

- A course needs a description. A quiz's explanation may be empty.
- A lesson of the draft that is not in the outline blocks publishing.
- Each language needs as many hints, and the same `optional`, choice mode and answer kind.
- A version leaves out translations into languages the course does not list yet, and the
  shared parts of deleted blocks. The draft keeps both.

## Videos

### D4: Videos are self-hosted

- Files are served from our own origin, outside git and Postgres.
- **Why:** no third-party tracking, and no exception in the CSP (`media-src` falls back to
  `default-src 'self'`).
- **Cost:** encoding, storage, backups and bandwidth are ours. The existing media domain does
  not fit: it takes images up to 5 MiB and stores them in Postgres.

### D19: Videos are uploaded by a script

- A command encodes the video, copies it to the server over SSH and registers it in the
  database with its ID, size and checksum.
- File names contain the checksum, so a replaced video gets a new URL and can be cached for
  good.

### D35: Videos are picked from a list at first

- Nico uploads videos with the script, and editors pick them. Uploads on the website are
  planned for later.

### D43: Videos are MP4 or WebM, captions are optional

- MP4 with H.264 video and AAC audio, or WebM with VP9 video and Opus audio. One file per
  video is enough, since all current browsers play both.
- At most 1080p and 500 MB per file.
- Other formats and codecs, and larger files, are refused.

## The C course and the release

### D18: One public release with everything

- The first release has all block types, all checks, the course editor and a complete first
  course. Requests from other users are not part of it (D37).
- **Cost:** no feedback from real learners until then. The build order in
  [rollout.md](rollout.md) therefore starts with the riskiest parts.

### D22: The C course starts with memory

- Order: what a program is (D28), memory, variables and pointers, then math, then logic
  (branching, loops), then everything else (structs, macros, and so on). See
  [c-course.md](c-course.md).
- **Follows:** diagrams and `memory` checks are needed from the first lessons on, so they are
  built before the `function` and `tests` checks.

### D25: The first release has all four parts of the C course

- **Cost:** the longest wait before the first learner, roughly 35 lessons or more.
- **Follows:** part 4 needs a fixed list of lessons, otherwise the release has no end. Topics
  outside that list become later lessons or a second course.

### D26: Functions end the memory part

- Parameters are copies in new memory, which is why `swap` needs pointers.
- **Follows:** `function` and `tests` checks can be used from the end of part 1 on.

### D28: The C course opens with what a program is

- One short lesson before any pointers: the CPU executes instructions that are in memory,
  working on values that are in memory, and a compiler turns readable C into these
  instructions. It introduces memory and the compiler, without going deep.

### D37: The course editor is built early, requests come later

- The C course is written in the course editor. Requests from other users open after the
  first release.
- **Follows:** the course is written in production before it is public, so the runner has to
  work there for course editors while it is still closed to everyone else.

### D38: Markdown files come after the first release, if at all

- JSON (D50) covers moving and copying courses. Whether courses also need to be written as
  Markdown files is decided later.
