# Exercises and checks

An exercise is an editor, a Run button and one or more checks (D10). The starter
file may be empty.

| Check      | Passes when                                       | Good for                  |
| ---------- | ------------------------------------------------- | ------------------------- |
| `output`   | The program prints the expected text for an input | First lessons, I/O        |
| `function` | A named function returns the expected values      | Small functions           |
| `tests`    | The author's C unit tests pass                    | Side effects, edge cases  |
| `memory`   | Variables and pointers have the expected state    | Pointers, arrays, structs |

## File format (D30)

The editor has forms for all of this. The files are for import and export (D31).

The task text is in the lesson, inside the `exercise` block, so it is translated with
the lesson. The folder `exercises/<id>/` holds the rest:

| File            | Needed                 | Contains                       |
| --------------- | ---------------------- | ------------------------------ |
| `exercise.yaml` | always                 | Title, hints and checks        |
| `solution.c`    | always                 | The reference solution         |
| `starter.c`     | no, default empty      | What the editor shows at first |
| `tests.c`       | only for `kind: tests` | Unit tests                     |

```yaml
title: Point somewhere else
hints:
  - Which operator gives you the address of a variable?
checks:
  - kind: memory
    expect:
      x: 42
      p: { pointsTo: x }
```

The four kinds of checks. An exercise passes when all of its checks pass:

```yaml
- kind: output
  stdin: "Nico\n" # optional, default empty
  stdout: "Hello, Nico!\n"

- kind: function
  call: add
  returns: int
  cases:
    - { args: [1, 2], expect: 3 }
    - { args: [-1, 1], expect: 0 }

- kind: tests
  file: tests.c

- kind: memory
  at: end of main # optional, this is the default
  expect:
    x: 42
    p: { pointsTo: x }
```

Optional settings of an exercise: `optional: true` (not needed to complete the lesson),
`sanitizer: false` (D27), and `language` if it differs from the course's.

## Rules

- **Output** ignores trailing whitespace and a missing last newline by default. An
  exercise can ask for an exact match. A failure shows expected and actual text
  side by side.
- **Function** checks are turned into unit tests, so both share one
  implementation. They cover simple argument and return types; anything else is a
  `tests` check.
- **A learner's own `main`** collides with the one of the test program. The build
  renames the learner's `main` for `function` and `tests` checks, so a file with
  or without `main` works.
- **A missing or misspelled function** is a linker error, which beginners cannot
  read. It is reported as "There is no function named `add` yet".
- **Memory** expectations describe relations, never addresses: "`p` points to
  `x`", not `0x7ffd…`. Addresses change on every run. Uninitialized variables have
  no value that can be expected.
- Memory checks need debug information and no optimization (`-g -O0`), otherwise
  the compiler may remove the variables.
- Crashes are explained: a segfault reads "Your program accessed memory it does
  not own", with the line if it is known.

## Memory diagrams

A `diagram` block shows code next to its variables, stack and heap, and lets the
reader step through it. Both the diagram and the `memory` check need the same
description of memory: frames, variables, values and what points where. It is
defined once, as a schema that both use.

### Recording (D14)

- The editor's Record button sends the code to the runner, which steps through it under
  the debugger. The recording is stored with the lesson.
- Publishing records again when the code or the toolchain has changed.
- **Addresses are replaced by stable labels** while recording, so the same code always
  gives the same recording.
- The same toolchain makes recordings and runs learners' programs, so both behave the
  same.
- Recordings have a limit on steps. A loop with 1000 rounds is not a diagram.

## The memory reader

One component reads memory through gdb's machine interface and returns the shared
description. The `memory` check calls it once, at a given point. The recorder calls
it after every line.

- gdb runs inside the sandbox, next to the learner's program, and its output is
  treated as untrusted.
- Following pointers has limits on depth and size, since a linked list can be
  circular.
- Freed and uninitialized memory still contains readable values. The debugger alone
  cannot tell that they are invalid, so checks must not rely on it.

## Hints and solution (D15)

Hints are a list in `exercise.yaml`, shown one by one. The solution shown to
learners is the same `solution.c` that is tested when publishing.
