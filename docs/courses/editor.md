# Course editor

Course editors write courses on the website with visual blocks (D33). The database is
the source of truth (D31). Endpoint, table and type names are **proposed**.

## Roles and authorization

Modeled on subblogs (`services/backend/docs/blogs.md` and `authorization.md`).

`courseEditor:<course>` lets its holder edit the course with that slug, and only that
one. Roles are flat: admins are not editors, and a superAdmin who wants to write grants
themselves the role, which is logged. A course can have several editors.

| Who                     | May                                                                  |
| ----------------------- | -------------------------------------------------------------------- |
| Everyone                | Read published courses                                               |
| Any logged-in user      | Request a course, see and withdraw their own requests                |
| `courseEditor:<course>` | Edit the draft, preview, publish, restore, delete if never published |
| `admin` or `superAdmin` | Create a course, decide requests, preview drafts, unpublish, unlock  |
| `superAdmin`            | Grant and revoke `courseEditor:<course>`, delete any course          |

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
  `RequireCourseEditor` (403), `SameOrigin` (403), `LargeBody`, then the payload. Nobody
  else can make the server read a large body.
- Handlers get the proof from `Authorization.provide(courseEditorRole(course))`. The
  files allowed to provide proofs stay the same (`ProofProviders.test.ts`).
- The migration has to keep every existing role, `foodPlanner` and
  `blogEditor:<slug>` included. The new role is at most 77 characters long (a 13
  character prefix and a slug of up to 64).
- A course's slug never changes, since it is in URLs and in roles.
- The contract change goes through the `api-contract` agent, the migration through the
  `db-migration` agent. The finished branch needs the two reviews for authorization
  changes from `CLAUDE.md`.

### Course requests

The same flow as blog requests: one pending request per user, an admin or superAdmin
decides, and nobody decides their own. Approval creates the course with the slug the
admin chose and grants the requester `courseEditor:<slug>`, in one transaction. Admins
can also create a course directly. Requests come after the first release (D37).

### Unpublishing by an admin

An admin can take any course offline. Its editors could simply publish it again, so a
course unpublished by an admin stays **locked** until an admin or superAdmin unlocks it (D40). Editors see
that it is locked, and can still edit the draft.

### Deleting a course

- An editor can delete a course that was never published. Any other course can only be
  deleted by a superAdmin, also while it is unpublished (D39).
- The course, its drafts, versions and learners' progress, and every
  `courseEditor:<course>` role are removed in one transaction. Otherwise a later course
  with the same slug would belong to the old editors.
- The removed roles are written to the role change log, like any revocation, and the
  deletion to the audit log.
- This is the one case in which an editor's action revokes roles, other editors' included.
  The confirmation names them. It goes through the moderation domain, like the grant when
  a request is approved, and only for a course that is being deleted.

## Draft and public version

```text
draft (changes with every save) -- Publish --> version 5 (never changes) --> learners
                                               version 4, 3, ... can be restored
```

- A save only changes the draft. Publishing creates a new, complete version of the
  course, which replaces the public one in one step (D34).
- **Saving is per lesson.** Each lesson has its own `version` for conflicts, and so does
  the course outline (title, languages, parts, order). Two people can edit different
  lessons at the same time. On the same lesson, the second save gets a 409 instead of
  overwriting, as with posts.
- Restoring copies an old version into the draft. It becomes public by publishing it.
- A learner who has a lesson open during a publication keeps the old one until they
  reload. Runs and progress carry the version they belong to, so they are checked
  against the exercise the learner sees.

### Publishing

Publishing takes a copy of the draft and checks that copy:

1. The outline is complete, and every lesson exists in every language (D20).
2. Every block is valid. A draft may contain unfinished blocks, a version may not.
3. Every reference solution passes its checks, and no starter code does.
4. Every memory diagram has a recording that matches its code.

If one check fails, nothing is published, and the result links to each problem.

- This takes minutes for a large course, so it is a background job whose progress the
  page polls, not one long request.
- Results are stored by the hash of the exercise and the toolchain version, so only
  changed exercises run again.
- Learners' runs go before publication checks in the runner's queue.
- Without a working runner, courses with exercises cannot be published.

### Stable IDs

Progress refers to lesson and block IDs. The editor generates block IDs and never shows
them. Lesson slugs can be changed until the lesson is first published, then they are
fixed. Deleting a published exercise or quiz warns that learners' progress on it no
longer counts.

## The visual editor

Extends the blog's TipTap editor (`services/web/src/editor`), which is written in place:
the page looks as it does for learners, with a toolbar and an outline on the side.

- **A schema of its own.** Lessons use a `LessonDocument` schema that shares its text
  nodes with `Document`. The course blocks are not added to `Document` itself, otherwise
  blog posts could contain exercises.
- **The whitelist stays the XSS defense**, as for posts: no HTML is stored, and links
  and images follow the same rules. Images are uploaded with the scope
  `course:<slug>`.
- **Fewer text styles than posts.** Markdown has no underline, text alignment,
  highlight, subscript or superscript. Lessons leave them out, so that an export loses
  nothing.

| Block      | Edited as                                                                    |
| ---------- | ---------------------------------------------------------------------------- |
| `quiz`     | Question, answers with a checkbox for correct ones, explanation              |
| `answer`   | Question and accepted answers                                                |
| `gaps`     | Code in which a selection is turned into a gap, with accepted answers        |
| `video`    | A choice from the course's videos                                            |
| `diagram`  | C code, a Record button, and the recording to step through                   |
| `exercise` | Tabs for task, starter, solution, tests, checks and hints, and Test solution |

- **Test solution** runs the checks in the real sandbox and counts against the normal
  limits (D5). Checks made by publishing do not.
- **Preview** shows the draft exactly as learners will see it, without saving progress.
- **Languages** are edited next to each other. Code, checks and block IDs are shared, so
  adding a block in one language adds an untranslated one to the others.

## Import and export

After the first release (D38).

The files from [harness.md](harness.md) and [exercises.md](exercises.md) are the
exchange format.

- **Both are in the editor**, as upload and download of a zip of the course folder. The
  API knows only browser sessions, so a separate command would need access tokens, a new
  kind of secret.
- **An import replaces the draft, never the public version.** It shows what changes
  first. If the draft has changed since the export the files came from, the import is
  refused until the editor confirms overwriting it. An export contains the draft's
  version for this.
- The zip is untrusted input: limits on size, unpacked size and number of files, and no
  paths outside the folder.
- Exporting and importing again gives the same course. A property test checks this for
  every block type.
- Recordings of diagrams are not part of the files. The server records them again.

## Videos

Until uploads on the website exist, videos are uploaded with the script from D19. It
registers each video for one course in the database, and that course's editors can pick
it. A `video` block refers to the video's ID, so uploads can be added later without
changing lessons. The script accepts and produces only the formats and sizes from D43. Captions can
be added to a video but are not required. Uploads on the website need encoding in a sandbox, a size limit and a
quota per course.

## Data

| Table                    | Holds                                                         |
| ------------------------ | ------------------------------------------------------------- |
| `courses`                | Slug, public version, lock                                    |
| `course_drafts`          | The draft's outline and its version                           |
| `course_draft_lessons`   | The draft's lessons, each with its version                    |
| `course_versions`        | Published outlines: number, time, who published               |
| `course_version_lessons` | The lessons of each published version, so one loads by itself |
| `course_publications`    | Publication jobs, their progress and problems                 |
| `course_videos`          | Registered videos                                             |
| `course_requests`        | Course requests, after the first release                      |

They belong to a new `courses` domain, with `…Commands` and `…Queries` as in `blogs`.
Creating, deleting, publishing, unpublishing, locking and deciding requests are written to the
audit log, saves are not. When editors delete their account, their courses stay. A
course without an editor needs a superAdmin to grant the role to someone.
