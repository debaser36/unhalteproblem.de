# Exercises and checks

An exercise is a code editor with a **Run** and a **Check** button (D49). The course editor
has forms for everything described here. The YAML below only shows the structure.

## Structure (D30)

```yaml
title: Point somewhere else
hints:
  - Which operator gives you the address of a variable?
files:
  - name: main.c
    starter: ... # may be empty
    solution: ...
checks:
  - kind: memory
    expect:
      x: 42
      p: { pointsTo: x }
```

The task text is part of the lesson's text, so it is translated with it. Optional settings:
`optional: true` (not needed to complete the lesson) and `sanitizer: false` (D27).

## Files (D45)

- An exercise has one or more files. Names are lowercase letters, digits, `_` and `-`, ending
  in `.c` or `.h`, with no folders. The name is checked again in the runner.
- All `.c` files are compiled and linked together.
- A whole file can be read-only, for example a given header.
- **Proposed:** learners cannot add, rename or delete files.

## Locked code (D48)

The author can lock parts of a file. Learners see them but cannot change them.

- A file is stored as a list of parts, each locked or editable. An editable part has its
  starter code and its solution (D65). The website sends only the
  editable parts, and the backend puts them together with the locked ones. Changing locked
  code in the browser therefore has no effect.
- Saved code belongs to the parts it was written for. If a later version of the course
  changes the locked parts, the learner starts from the new starter code and can still open
  their old code.

## Run and Check (D49)

|                          | Run                                 | Check                           |
| ------------------------ | ----------------------------------- | ------------------------------- |
| Input                    | Typed by the learner before it runs | From the checks                 |
| Shows                    | Output, errors and warnings         | Which checks passed and why not |
| Can solve the exercise   | No                                  | Yes                             |
| Counts as a run (limits) | Yes                                 | Yes                             |

- Input is given before the program starts. A program cannot have a conversation with the
  learner.
- An exercise without checks has only Run and no solution. It suits experiments such as
  printing an address, whose output is different every time.

## Checks

An exercise passes when all of its checks pass.

| Check      | Passes when                                       | Good for                  |
| ---------- | ------------------------------------------------- | ------------------------- |
| `output`   | The program prints the expected text for an input | First programs, I/O       |
| `function` | A named function returns the expected values      | Small functions           |
| `tests`    | The author's C unit tests pass                    | Side effects, edge cases  |
| `memory`   | Variables and pointers have the expected state    | Pointers, arrays, structs |

### `output`

```yaml
- kind: output
  stdin: "Nico\n" # optional, default empty
  stdout: "Hello, Nico!\n"
```

Ignores trailing whitespace and a missing last newline by default. An exercise can ask for an
exact match. A failure shows expected and actual text side by side.

### `function`

```yaml
- kind: function
  name: add
  params: [int, int]
  returns: int
  cases:
    - { args: [1, 2], expect: 3 }
    - { args: [-1, 1], expect: 0 }
```

- Parameter and return types are number types, `char`, `bool` and strings
  (`const char *`). Anything else is a `tests` check.
- The check becomes a unit test, so both share one implementation.
- **A missing or misspelled function** is a linker error, which beginners cannot read. It is
  reported as "There is no function named `add` yet".
- **A wrong signature** would link without an error and then give nonsense. **Proposed:** the
  learner's code is compiled with the expected declaration included, so the compiler reports
  the conflict.

### `tests`

```c
TEST(swaps_two_values) {
  int a = 1, b = 2;
  swap(&a, &b);
  CHECK_EQ(a, 2);
  CHECK_EQ(b, 1);
}
```

- `TEST` and `CHECK_EQ` come from a small header of ours. Each test runs in its own process,
  so a crash in one does not hide the others.
- **A learner's own `main`** collides with the one of the test program. It is renamed in the
  compiled files for `function` and `tests` checks, so code with or without `main` works.

### `memory`

```yaml
- kind: memory
  at: end of main # optional, this is the default; also: end of <function>
  expect:
    x: 42
    numbers: [1, 2, 3]
    point: { fields: { x: 1, y: 2 } }
    p: { pointsTo: x }
    q: { pointsTo: "numbers[2]" }
    node: { pointsTo: { heap: 5 } } # a heap block that contains 5
    end: null # a NULL pointer
  changes:
    x: [7, 42]
  forbid: [x]
```

- **Expectations describe relations, never addresses**, because addresses change on every
  run.
- `at` names the end of a function, not a line, since learners' lines are unknown. Variables
  declared in an inner block no longer exist there and cannot be checked. The function's end
  is reached through any `return`, but not if the program calls `exit` or crashes. That is
  reported as such.
- **`changes`** lists the values a variable takes. The program is stepped through line by
  line, repeated values are dropped, and what remains has to end with the list. An
  uninitialized value at the start therefore does not matter.
- **`forbid`** names identifiers that the editable parts must not contain. A
  sequence of values alone cannot tell `*p = 42` from `x = 42`. With `x` declared in locked
  code and forbidden in the rest, only the pointer is left.
- Memory checks are built with `-g -O0`, otherwise the compiler may remove variables.

## Output and errors

- **Output printed before a crash must not be lost.** C holds output back when it does not go
  to a terminal, so a program that prints and then crashes would show nothing. The runner
  makes programs write their output right away. The prototype shows the problem: `printf`
  before a null pointer access printed nothing. `stdbuf` is no fix, because it works through
  `LD_PRELOAD`, which AddressSanitizer does not allow.
- Crashes are explained: a segfault reads "Your program accessed memory it does not own",
  with the line if it is known.
- Compiler warnings are always shown (`-Wall -Wextra`).

## The memory reader

One component reads memory through gdb's machine interface and returns one description, which
`memory` checks and diagrams share. For every variable it has the name, type, address, size,
bytes and value, and what a pointer points to, grouped by stack frame, heap and globals.

- gdb runs inside the sandbox, next to the learner's program, and its output is treated as
  untrusted.
- **One gdb session per run reads everything.** Starting gdb takes 1–1.5 s in the sandbox, so
  it is not started once per check. It runs with `set startup-with-shell off`: the sandbox
  has no `/bin/sh`, and it saves a process start.
- **The end of a function is found in the machine code,** not in the line table: a whole
  function can be on one line, and then its "last line" is also its first. At `-O0` gcc ends
  every function with one shared epilogue (`leave; ret` or `pop %rbp; ret` on x86-64), and
  gdb's Python stops at its first instruction, where the frame and its locals are still
  intact. The prototype shows this for several returns, a return inside a loop, a function
  without `return`, recursion (each call ends once) and a one-line function.
- **A function without an epilogue never returns.** gcc knows that `exit` does not return and
  leaves the epilogue out, so the reader can say "never returns" before running anything,
  and reports it per function instead of failing.
- Breakpoints are set after the program is loaded (`starti`), because the executable is
  position-independent and has no fixed addresses before.
- The epilogue differs between processors. On arm64 it is `ldp x29, x30, [sp], #N; ret`
  instead. The server is an ARM machine and the laptop an x86-64 one, so the reader knows
  both.
- Following pointers has limits on depth and size, since a linked list can be circular.
- **Uninitialized memory** contains leftovers that differ between runs. **Proposed:** builds
  for the memory reader fill it with a fixed pattern (gcc's `-ftrivial-auto-var-init=pattern`,
  glibc's `MALLOC_PERTURB_`). It is then the same every time, and diagrams can show it as
  "not set yet". The prototype shows the values are the same on every run, inside the
  sandbox too (`0xFEFEFEFE` on the stack, `0x55555555` on the heap with
  `MALLOC_PERTURB_=170`).
- **Addresses differ between runs,** because gdb cannot switch off address randomization in
  gVisor. Diagrams are recorded once and keep the addresses of that run (D47). Checks never
  compare addresses.
- Freed memory stays readable. Checks must not rely on it.

## Memory diagrams

A `diagram` block shows code next to its variables, stack and heap, and lets the reader step
through it. It can show variables as boxes with values and arrows, or as numbered bytes.

- The Record button in the course editor sends the code to the runner, which steps through it
  under the debugger.
- **Addresses are translated, distances are not (D47).** Each area (stack, heap, globals)
  starts at a fixed example address, and everything in it keeps its real distance. The same
  code therefore always gives the same recording, and `p + 1` visibly moves by 4. Pointer
  values, and addresses the program prints, are translated the same way.
- Recordings are stored in a table of their own, by the hash of the code and the toolchain
  version. The lesson does not contain them, so they do not count towards its size limit, and
  the browser cannot change them.
- Recordings have a limit on steps. A loop with 1000 rounds is not a diagram.

## Typed answers and gaps (D57, D62)

- **Typed text:** spaces at the start and end are ignored, and several spaces count as one.
  Upper and lower case matter, because they do in C. The author can turn that off.
- **Typed numbers** are compared by value, so `42` and `0x2A` are the same.
- **Gaps in code** are compared piece by piece as C reads them, so `p+1` and `p + 1` are the
  same. Upper and lower case always matter.
- Each can have several accepted answers.

## Hints and solution (D15)

Hints are shown one by one. The solution shown to learners is the one that is tested when
publishing.
