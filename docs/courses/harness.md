# Course harness

The harness is everything that turns course content into an interactive lesson. It knows
nothing about C: the C course is one course among others.

## Structure of a course (Proposed)

A course has parts, a part has lessons, and a lesson is a sequence of blocks. Parts only
group lessons in the navigation. They have no page and no URL of their own.

Courses are stored in the database (D31). The same structure as files, for import and
export:

```text
courses/
  c/                         course ID, /courses/c
    course.yaml
    course.de.yaml           German title, description and part titles
    pointers/                lesson ID, /courses/c/pointers
      lesson.md
      exercises/
        repoint/             exercise ID
          exercise.yaml
          starter.c
          solution.c
```

```yaml
# course.yaml
title: C from memory up
description: Learn C by looking at what happens in memory.
languages: [en]
language: c # programming language of the exercises, left out if there are none
parts:
  - id: memory
    title: Memory
    lessons: [what-is-a-program, first-program, variables, pointers]
  - id: math
    title: Math
    lessons: [operators]
```

- The order is in `course.yaml`, not in folder names, so reordering lessons or moving
  them to another part does not change URLs.
- **IDs are permanent.** Saved progress refers to the IDs of courses, lessons and
  blocks. Renaming one orphans the progress of everyone who completed it.

### What a new course needs

| The new course has              | Work besides writing content                        |
| ------------------------------- | --------------------------------------------------- |
| No code to run                  | None                                                |
| Exercises in C                  | None                                                |
| Exercises in another language   | Its toolchain in the sandbox, and support per check |
| A new kind of interactive field | One new block type, then usable in every course     |

For another language, `output` checks only need the toolchain. `function` and `tests`
need an adapter per language. `memory` checks and memory diagrams are for C and
similar languages.

## Lesson format

```md
---
title: Pointers are variables too
---

A pointer stores an address.

::video{id="pointers-intro"}

:::quiz{id="deref"}
What does `*p` do?

- [ ] Takes an address
- [x] Reads the value at p
      :::

:::exercise{id="repoint"}
Make `p` point to `x` instead of `y`.
:::
```

## Blocks

| Block      | Purpose                                                          | Status   |
| ---------- | ---------------------------------------------------------------- | -------- |
| text       | Prose, images, highlighted code                                  | Required |
| `video`    | Self-hosted video                                                | Required |
| `quiz`     | Single or multiple choice with an explanation                    | Required |
| `answer`   | Typed text or number, with a list of accepted answers            | Required |
| `gaps`     | Code with blanks, each with a list of accepted answers           | Required |
| `diagram`  | Memory diagram to step through, see [exercises.md](exercises.md) | Required |
| `exercise` | Code editor, run and check                                       | Required |

Each block type is defined once (**Proposed**) and has:

1. a schema for its attributes and content, checked when saving and publishing,
2. a React component for learners and a form for the editor,
3. a plain HTML fallback for crawlers, which get their pages from the backend
   (`services/backend/docs/seo.md`) and never run React,
4. a conversion to and from Markdown, for import and export,
5. a rule for when it counts as completed, if it can be.

## From content to page (Proposed)

A lesson is stored as typed JSON (`LessonDocument`, see [editor.md](editor.md)). The
editor writes it directly, and an import converts the files to it. The backend serves
published versions to everyone and drafts only to those who may see them (D24). Lesson
content is never part of the website's bundle.

The files are plain Markdown with directives rather than MDX. MDX can contain code, so
importing it would mean running it.

Imports refuse unknown blocks, duplicate IDs, missing files and invalid attributes, with
the file and line. What a course needs to be public is checked when publishing.

**Caveat:** quiz answers shipped to the browser can be read in the dev tools.
That is fine for self-study, but not if courses ever award certificates.

## Progress

Stored per user and block, for logged-in users only (D3), in a new backend
domain modeled on `users`, together with the latest code of each exercise (D12).
Guests can use every lesson, and see the notice about saving.

- A lesson is complete when its required blocks are solved (D11). This is derived
  from the solved blocks and the current content, not stored. Adding a required
  block to a lesson therefore makes it incomplete again for everyone.
- Exercises are marked as solved by the backend, from the runner's result. Quizzes
  and the other fields are checked in the browser, which reports the result.

## Translations (Proposed)

```text
pointers/
  lesson.md                  English
  lesson.de.md               German, required if the course lists "de"
  exercises/
    swap/
      exercise.yaml          checks, English title and hints
      exercise.de.yaml       German title and hints only
      starter.c              shared by all languages
```

- English URLs have no prefix (`/courses/c/pointers`). German ones add one
  (`/de/courses/c/pointers`), so adding German changes no existing URL.
- **Block IDs are the same in every language**, and publishing checks it. Progress
  therefore counts for a lesson whichever language it was solved in.
- Each page sets its own `lang` attribute and links its translations with
  `hreflang`, on the website and on the crawler pages.
- Quiz answers are translated with their lesson. Code, its comments and recorded
  diagrams are shared and stay English.
- A course has every lesson in each language it lists (D20), so the language
  switch on a lesson always leads to the same lesson.

## Lesson page

Text on the left, editor and output on the right (D17). The left side scrolls, the
right side stays in place. Lessons without an exercise use the full width.

- The divider can be moved, with the keyboard too.
- The Tab key indents in the editor. Keyboard users need a documented way out of
  it (Escape, then Tab), otherwise they are trapped.
- Crawlers and readers without JavaScript get one column, with the starter code as
  a plain code block.
