# Status

Where the implementation stands and what comes next. Last updated 2026-12-16. Update it with
every branch that moves a step of [rollout.md](rollout.md).

## Done

- **Step 1, sandbox prototype:** `stack sandbox` and the attack tests in `nix/sandbox/`.
- **Step 2, models only:**
  - `lib/api/src/domain/`: `Course`, `Lesson`, `LessonDocument` and `Exercise`. They describe
    what may be saved as a draft. All seven blocks and four kinds of checks (D61).
  - `services/backend/src/domains/courses/Course.ts`: rows, events and rules.
  - `services/backend/src/domains/courses/Publishing.ts`: what blocks publishing without the
    runner (D67), and what a publication writes.
  - Nothing uses them yet: no tables, role, endpoints, repository, commands or queries.

**Not verified when this was merged:** the full test suite (`pnpm test`) did not finish, and
neither `effect-reviewer` nor a security review has run on the models. The new backend tests,
the tests of `lib/api`, check-types, lint and `pnpm build` passed.

## Next: the migration of step 2

On a branch of its own, through the `db-migration` agent. The next number is 0023.

1. **Tables**, only these five (the others in [editor.md](editor.md) come with their steps):

   | Table                    | Model in `Course.ts` | Keys                                           |
   | ------------------------ | -------------------- | ---------------------------------------------- |
   | `courses`                | `CourseRow`          | `id`, unique `slug`                            |
   | `course_drafts`          | `DraftOutlineRow`    | `course_id`                                    |
   | `course_draft_lessons`   | `DraftLessonRow`     | `id`, unique `(course_id, slug)`               |
   | `course_versions`        | `CourseVersionRow`   | `(course_id, number)`                          |
   | `course_version_lessons` | `VersionLessonRow`   | `(course_id, number, lesson_id)`, unique slugs |

2. **Role checks** of `user_roles` and `user_role_changes`: also allow `courseEditor:<slug>`,
   at most 77 characters, and keep every existing role. The test helpers in
   `migrations/schema/Helpers.ts` list the roles as well.
3. **Audit actions** for creating, deleting, publishing, unpublishing, locking and unlocking
   a course.
4. **Media scope:** `media_scope_check` (0013) refuses `course:<slug>`. It needs up to 71
   characters instead of 69. `MediaScope` in `domains/media/Media.ts` has the same limit and
   pattern, so change both.

To watch for:

- A version's lessons must not refer to the draft's lessons by foreign key: deleting a lesson
  from the draft must not touch published versions.
- Deleting a course removes all five tables' rows of it (D39). Editors' accounts can be
  deleted without their courses (`created_by`, `updated_by` and `published_by` become NULL).
- Postgres returns UUIDs in lowercase, while IDs inside jsonb keep their case. Compare them
  case-insensitively, as `Publishing.ts` does.
- Committed migrations are immutable, so change the models first if they turn out wrong.

## After the migration, still step 2

1. **Contract** (`api-contract` agent, medium effort): `courseEditor:<course>` in `Role`,
   `RequireCourseEditor`, the audit actions, endpoints and errors. See "Changes to the
   authorization layer" in [editor.md](editor.md).
2. **Backend:** repository, `CourseCommands`, `CourseQueries`, `CourseDirectory`, the role
   grant in the moderation domain, the middleware, and the layer in `DomainsLive`.
3. **nginx:** the larger body limit for `/api/courses/<course>/manage/`
   (`nix/backend-module.nix`).
4. **Both reviews** for authorization changes (`effect-reviewer`, `/security-review`). Include
   the models and the refactor of `lib/api/src/domain/Document.ts`, the XSS whitelist of posts.

## Found along the way, not fixed

| What                                                                                                                                         | Fix by            |
| -------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| Decoding very deeply nested JSON (about 10,000 levels) overflows the stack before the depth limit, a 500 instead of a 400. Posts have it too | Step 2, endpoints |
| The limits of a lesson's fields multiply to far more than a request may hold. Only the body limit bounds a whole lesson                      | Step 2, endpoints |
| `GET /media/:id` serves draft images to everyone who knows the ID, while drafts are otherwise hidden (D24)                                   | Step 4            |
| `nix/sandbox/sandbox.sh` reports a program's exit status 124 as a time limit and 125 as "did not compile". The runner must not copy this     | Step 5            |
| Output printed before a crash is lost, with and without AddressSanitizer                                                                     | Step 5            |
| The attack tests all run with `--no-asan`, although AddressSanitizer is the default (D27)                                                    | Step 5            |
| gcc, gdb and AddressSanitizer in gVisor have never run on ARM, which the server is                                                           | Step 5            |
| The values in `function` and `memory` checks are not parsed by their C type yet                                                              | Steps 6 and 7     |
| The prototype's gdb script that finds the end of a function is not in git, only its description in [exercises.md](exercises.md)              | Step 6            |
