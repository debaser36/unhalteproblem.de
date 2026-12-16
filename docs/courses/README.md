# Courses: planning docs

The implementation spec for interactive courses on unhalteproblem.de, starting
with a course on C. **Status: in progress.** Step 2 of
[rollout.md](rollout.md) is under way, and its migration is next.
**To continue the implementation, start with [status.md](status.md).**

| File                                   | What it covers                                           |
| -------------------------------------- | -------------------------------------------------------- |
| [status.md](status.md)                 | What is done, what comes next, known gaps                |
| [decisions.md](decisions.md)           | What is decided, why, and what follows from it           |
| [harness.md](harness.md)               | Course structure, lesson blocks, stored format, progress |
| [editor.md](editor.md)                 | Course editor, roles, publishing, export and import      |
| [exercises.md](exercises.md)           | Coding exercises, their checks, and memory diagrams      |
| [code-runner.md](code-runner.md)       | Compiling and running learners' C code on the server     |
| [c-course.md](c-course.md)             | Order and lessons of the first course                    |
| [rollout.md](rollout.md)               | Build order, release requirements                        |
| [open-questions.md](open-questions.md) | What still has to be decided, in the order to decide it  |

Text marked **Proposed** has not been confirmed. Once it is, it moves to
`decisions.md` and the marker goes away. Implementation starts when
`open-questions.md` has no blocking questions left.

## Goals

- Adding a lesson means writing it in the editor, without touching application code.
- Lessons mix text, video, interactive fields and coding exercises.
- A broken lesson cannot be published, so learners never see it.
- New block types and new programming languages can be added later without
  rewriting existing lessons.
