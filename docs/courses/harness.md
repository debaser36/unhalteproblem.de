# Course harness

The harness is everything that turns course content into an interactive lesson. It knows
nothing about C: the C course is one course among others.

## Structure of a course (D60)

A course has parts, a part has lessons, and a lesson is a sequence of blocks. Parts only
group lessons in the navigation. They have no page and no URL of their own.

```text
Course "c"                        /courses/c
  Part "Memory"
    Lesson "pointers"             /courses/c/pointers
      text, video, quiz, diagram, exercise, ...
    Lesson "arrays"               /courses/c/arrays
  Part "Math"
    ...
```

- A course has a title, a description, its languages, the programming language of its
  exercises (none if it has no code), and the order of its parts and lessons.
- The order is stored with the course, not in the lessons, so reordering lessons or moving
  them to another part does not change URLs.
- A lesson's title and slug are stored with the lesson (D60).
- **IDs are permanent.** Saved progress refers to the IDs of courses, lessons and blocks. See
  "Stable IDs" in [editor.md](editor.md).

### What a new course needs

| The new course has              | Work besides writing content                        |
| ------------------------------- | --------------------------------------------------- |
| No code to run                  | None                                                |
| Exercises in C                  | None                                                |
| Exercises in another language   | Its toolchain in the sandbox, and support per check |
| A new kind of interactive field | One new block type, then usable in every course     |

For another language, `output` checks only need the toolchain. `function` and `tests` need an
adapter per language. `memory` checks and memory diagrams are for C and similar languages.

## Blocks

| Block      | Purpose                                                          | Required to complete a lesson (D11) |
| ---------- | ---------------------------------------------------------------- | ----------------------------------- |
| text       | Prose, images, highlighted code                                  | No                                  |
| `video`    | Self-hosted video                                                | No                                  |
| `diagram`  | Memory diagram to step through, see [exercises.md](exercises.md) | No                                  |
| `quiz`     | Single or multiple choice with an explanation                    | Yes, unless optional                |
| `answer`   | Typed text or number, with a list of accepted answers            | Yes, unless optional                |
| `gaps`     | Code with blanks, each with a list of accepted answers           | Yes, unless optional                |
| `exercise` | Code editor with Run and Check                                   | Only with checks, unless optional   |

Each block type is defined once (**Proposed**) and has:

1. a schema for its attributes and content, checked when saving and publishing,
2. a React component for learners and a form for the course editor,
3. a plain HTML fallback for crawlers, which get their pages from the backend
   (`services/backend/docs/seo.md`) and never run React,
4. a rule for when it counts as completed, if it can be.

Blocks are only allowed at the top level of a lesson, never inside a list or a quote.

## How a lesson is stored (D55, D60, D61)

```text
lesson
  id        never changes
  slug      fixed once the lesson is published
  format    version of this format
  texts     en: the title, and the lesson as a document with its blocks in order
            de: the same for German, later
  shared    exercises, diagrams and gaps by ID: files, solution, checks, code, settings
```

- **Texts** are typed JSON (`LessonDocument`, see [editor.md](editor.md)). They contain
  everything that is translated: prose, quizzes, typed answers, and the task, title and hints
  of exercises.
- **Shared** parts exist once, however many languages there are. A text refers to them by ID.
- The code and accepted answers of `gaps` are shared as well (D63), since code is the same in
  every language. Their task stays in the texts.
- The backend serves published versions to everyone, and drafts only to those who may see
  them (D24). Lesson content is never part of the website's bundle.

**Caveat:** quiz answers shipped to the browser can be read in the dev tools. That is fine for
self-study, but not if courses ever award certificates.

### Changing the format (D53)

- Adding an optional part needs nothing else. Old lessons stay valid.
- Any other change raises the format's version and comes with an upgrade function from the
  previous version. A database migration applies it to all drafts and published versions.
  The same function upgrades older JSON exports when they are imported.
- A published version is never edited, but its format may be upgraded. What learners see
  stays the same.
- A test upgrades stored examples of every old format version.

## Progress

Stored per user, for logged-in users only (D3), in a new backend domain modeled on `users`:
solved blocks, lessons marked as done, and the latest code of each exercise (D12). Guests can
use every lesson, and see the notice about saving.

- Whether a lesson is complete is derived from the solved blocks and the current content, not
  stored. Adding a required block to a lesson therefore makes it incomplete again for
  everyone.
- Exercises are marked as solved by the backend, from the runner's result. Quizzes and the
  other fields are checked in the browser, which reports the result.

## Languages

The first release has English courses only. The stored format is ready for translations, and
the rest is built when the first one is planned (D16).

- English URLs have no prefix (`/courses/c/pointers`). German ones add one
  (`/de/courses/c/pointers`), so adding German changes no existing URL.
- **Every text of a lesson has the same block IDs in the same order**, and publishing checks
  it. Progress therefore counts for a lesson whichever language it was solved in.
- Each page sets its own `lang` attribute and links its translations with `hreflang`, on the
  website and on the crawler pages.
- Code, its comments and recorded diagrams are shared and stay English.

## Lesson page

Text on the left, code editor and output on the right (D17). The left side scrolls, the right
side stays in place. Lessons without an exercise use the full width.

- The code editor is CodeMirror (D56), with a tab per file if an exercise has several (D45).
- The divider can be moved, with the keyboard too.
- The Tab key indents in the code editor. Keyboard users need a documented way out of it
  (Escape, then Tab), otherwise they are trapped.
- Crawlers and readers without JavaScript get one column, with the starter code as a plain
  code block.
