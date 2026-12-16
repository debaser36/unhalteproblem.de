# Course editor

Course editors write courses on the website with visual blocks (D33). The database is the
source of truth (D31). Endpoints, tables and types have the names used here (D66).

## Roles and authorization (D42)

Modeled on subblogs (`services/backend/docs/blogs.md` and `authorization.md`).

`courseEditor:<course>` lets its holder edit the course with that slug, and only that one.
Roles are flat: admins are not editors, and a superAdmin who wants to write grants themselves
the role, which is logged. A course can have several editors.

| Who                     | May                                                                                                        |
| ----------------------- | ---------------------------------------------------------------------------------------------------------- |
| Everyone                | Read published courses                                                                                     |
| Any logged-in user      | Request a course, see and withdraw their own requests                                                      |
| `courseEditor:<course>` | Edit the draft, preview, publish, restore, export, import, request unpublishing, delete if never published |
| `admin` or `superAdmin` | Create a course, decide requests, preview drafts, unpublish, unlock                                        |
| `superAdmin`            | Grant and revoke `courseEditor:<course>`, delete any course                                                |

### Changes to the authorization layer

| Where                           | Change                                                                                      |
| ------------------------------- | ------------------------------------------------------------------------------------------- |
| `lib/api` `domain/Auth.ts`      | `CourseEditorRole` in `Role`, with `courseEditorRole(slug)` and `courseOfEditorRole(role)`  |
| `lib/api` `Authorization.ts`    | `RequireCourseEditor`, the gate for `/courses/:course/manage/...`, like `RequireBlogEditor` |
| Backend `auth/Authorization.ts` | Its implementation: reads `:course`, checks the role, provides no proof                     |
| Courses domain                  | Every draft command and query requires `Authorized(courseEditorRole(course))`               |
| Moderation domain               | Grants the role only if the course exists (`CourseDirectory`, like `BlogDirectory`)         |
| Migration                       | Both role checks (`user_roles`, `user_role_changes`) and the audit actions                  |

- Middleware order is the same as for posts: `Authentication` (401), then
  `RequireCourseEditor` (403), `SameOrigin` (403), `LargeBody`, then the payload. Nobody else
  can make the server read a large body.
- nginx needs the larger body limit for `/api/courses/<course>/manage/` as well.
- Handlers get the proof from `Authorization.provide(courseEditorRole(course))`. The files
  allowed to provide proofs stay the same (`ProofProviders.test.ts`).
- The migration has to keep every existing role, `foodPlanner` and `blogEditor:<slug>`
  included. The new role is at most 77 characters long (a 13 character prefix and a slug of up
  to 64).
- A course's slug never changes, since it is in URLs and in roles.
- The contract change goes through the `api-contract` agent, the migration through the
  `db-migration` agent. The finished branch needs the two reviews for authorization changes
  from `CLAUDE.md`.

### Course requests

The same flow as blog requests: one pending request per user, an admin or superAdmin decides,
and nobody decides their own. Approval creates the course with the slug the admin chose and
grants the requester `courseEditor:<slug>`, in one transaction. Admins can also create a
course directly. Requests come after the first release (D37).

### Unpublishing

- **An admin can take any course offline.** Its editors could simply publish it again, so it
  stays **locked** until an admin or superAdmin unlocks it (D40). Editors see that it is
  locked, and can still edit the draft.
- **Editors can only request it (D46)**, with a reason. A course has at most one pending
  request, which its editors can withdraw. The course stays public until an admin or
  superAdmin has decided.
- Unpublishing on request does not lock the course, so its editors can fix it
  and publish it again.
- These requests come together with course requests. Until then every editor is
  also an admin, who can unpublish directly.

### Deleting a course

- An editor can delete a course that was never published. Any other course can only be deleted
  by a superAdmin, also while it is unpublished (D39).
- The course, its drafts, versions and learners' progress, and every `courseEditor:<course>`
  role are removed in one transaction. Otherwise a later course with the same slug would
  belong to the old editors.
- The removed roles are written to the role change log, like any revocation, and the deletion
  to the audit log.
- This is the one case in which an editor's action revokes roles, other editors' included. The
  confirmation names them. It goes through the moderation domain, like the grant when a
  request is approved, and only for a course that is being deleted.

## Draft and public version

```text
draft (changes with every save) -- Publish --> version 5 --> learners
                                               version 4, 3, ... can be restored
```

- A save only changes the draft. Publishing creates a new, complete version of the course,
  which replaces the public one in one step (D34).
- **Saving is per lesson.** Each lesson has its own `version` for conflicts, and so does the
  course outline (title, languages, parts, order). Two people can edit different lessons at
  the same time. On the same lesson, the second save gets a 409 instead of overwriting, as
  with posts.
- Restoring copies an old version into the draft. It becomes public by publishing it.
- A learner who has a lesson open during a publication keeps the old one until they reload.
  Runs and progress carry the version they belong to, so they are checked against the
  exercise the learner sees.

### Publishing

Publishing takes a copy of the draft and checks that copy:

1. The outline is complete, and every lesson exists in every language (D20).
2. Every block is valid. A draft may contain unfinished blocks, a version may not.
3. Every reference solution passes its checks, and no starter code does. Exercises without
   checks are skipped.
4. Every diagram has a recording for its code and the current toolchain. Missing ones are
   recorded now.

If one check fails, nothing is published, and the result links to each problem.

What checks 1 and 2 count as complete, and what a version leaves out of the draft, is D67
(`services/backend/src/domains/courses/Publishing.ts`).

- This takes minutes for a large course, so it is a background job whose progress the page
  polls, not one long request. A job that was running when the backend restarted is marked as
  failed and can be started again.
- Results are stored by the hash of the exercise and the toolchain version, so only changed
  exercises run again.
- Learners' runs go before publication checks in the runner's queue.
- Without a working runner, courses with exercises cannot be published.

### After a compiler update (D54)

The runner reports its toolchain version. When it has changed, the backend checks all
published courses again, as the same kind of background job with the same low priority.
Editors and admins see which exercises fail. The courses stay public.

### Stable IDs

Progress refers to lesson and block IDs. The course editor generates block IDs and never shows
them. Lesson slugs can be changed until the lesson is first published, then they are fixed.
Deleting a published exercise or quiz warns that learners' progress on it no longer counts.

## The visual editor

Extends the blog's TipTap editor (`services/web/src/editor`), which is written in place: the
page looks as it does for learners, with a toolbar and an outline on the side.

- **A schema of its own.** Lessons use a `LessonDocument` schema that shares its text nodes
  with `Document`. The course blocks are not added to `Document` itself, otherwise blog posts
  could contain exercises.
- **The whitelist stays the XSS defense**, as for posts: no HTML is stored, and links and
  images follow the same rules. Images are uploaded with the scope `course:<slug>`.
- **Fewer text styles than posts.** Lessons have no underline, text alignment, highlight,
  subscript or superscript. Markdown has none of them, so this keeps Markdown files possible
  (D38). They can be added later, but not easily removed.

| Block      | Edited as                                                                                                                  |
| ---------- | -------------------------------------------------------------------------------------------------------------------------- |
| `quiz`     | Question, answers with a checkbox for correct ones, explanation                                                            |
| `answer`   | Question and accepted answers                                                                                              |
| `gaps`     | Code in which a selection is turned into a gap, with accepted answers                                                      |
| `video`    | A choice from the course's videos                                                                                          |
| `diagram`  | C code, a Record button, and the recording to step through                                                                 |
| `exercise` | Task, files with starter and solution, checks and hints, and Test solution. A selection in the starter can be locked (D48) |

- **Test solution** runs the checks in the real sandbox and counts against the normal limits
  (D5). Checks made by publishing do not.
- **Preview** shows the draft exactly as learners will see it, without saving progress.

## Export and import (D50)

Both are in the course editor from its first version on. The API knows only browser sessions,
so a separate command would need access tokens, a new kind of secret.

- **An export** is a zip with one JSON file and the course's images. The JSON is the stored
  format with its version. Videos are referred to by ID. Recordings, published versions and
  progress are not included.
- **An import replaces the draft, never the public version.** It first shows which lessons it
  adds, changes and removes, and whether the draft has changed since the export.
- Block IDs are kept, so importing an export does not affect progress. Images get new IDs, and
  the texts are adjusted to them.
- The zip is untrusted input: it is decoded with the same schemas as a save, and has limits on
  size, unpacked size and number of files.
- Exporting and importing again gives the same course. A property test checks this for every
  block type.

Markdown files may follow later (D38). They would be plain Markdown with directives rather
than MDX, because MDX can contain code, and importing it would mean running it.

## Videos

Until uploads on the website exist, videos are uploaded with a script (D19, D35). It accepts
and produces only the formats and sizes from D43, and registers each video for one course in
the database. That course's editors can pick it.

- nginx serves the files from a folder on the server. `stack up` has to serve a local folder
  under the same URLs.
- A `video` block refers to the video's ID, so uploads on the website can be added later
  without changing lessons. They need encoding in a sandbox, a size limit and a quota per
  course.
- Captions can be added to a video but are not required.

## Data

| Table                       | Holds                                                         |
| --------------------------- | ------------------------------------------------------------- |
| `courses`                   | Slug, public version, lock                                    |
| `course_drafts`             | The draft's outline and its version                           |
| `course_draft_lessons`      | The draft's lessons, each with its version                    |
| `course_versions`           | Published outlines: number, time, who published               |
| `course_version_lessons`    | The lessons of each published version, so one loads by itself |
| `course_check_jobs`         | Publications and re-checks, their progress and problems       |
| `course_check_results`      | Results by hash of the exercise and toolchain version         |
| `course_recordings`         | Recorded diagrams by hash of the code and toolchain version   |
| `course_videos`             | Registered videos                                             |
| `course_progress`           | Solved blocks and lessons marked as done, per user            |
| `course_saved_code`         | The latest code per user and exercise                         |
| `course_requests`           | Course requests, after the first release                      |
| `course_unpublish_requests` | Requests to unpublish, after the first release                |

Courses belong to a new `courses` domain, with `…Commands` and `…Queries` as in `blogs`.
Progress and saved code belong to the progress domain ([harness.md](harness.md)).

Creating, deleting, publishing, unpublishing, locking and deciding requests are written to the
audit log, saves are not. When editors delete their account, their courses stay. A course
without an editor needs a superAdmin to grant the role to someone.
