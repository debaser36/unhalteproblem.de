# The C course

Most C courses treat pointers as the hard part near the end. This one starts with
memory, so that variables, pointers and arrays are one idea from the beginning (D22).
The order of the parts is decided. The lessons in them are **proposed**.

## Part 1: Memory

1. What a program is (D28)
2. A first program: `main`, compiling, running, printing a value
3. Memory is numbered bytes: what happens when a variable is declared
4. Types: how many bytes, and how to read them (`sizeof`)
5. The equal sign: copying a value into memory
6. Addresses: `&` and printing an address
7. Pointers are variables too: they have a value, a size and an address
8. Following a pointer: reading and writing with `*`
9. Pointers to pointers
10. Arrays: values side by side
11. Pointer arithmetic: why `p + 1` moves by a whole element
12. Arrays and pointers: `a[i]` is `*(a + i)`
13. When it goes wrong: `NULL`, uninitialized pointers, out of bounds
14. Functions: parameters are copies in new memory
15. `swap`: why functions take pointers

### Lesson 1: What a program is

Short, with a quiz and no coding exercise:

- A program is a list of small instructions: load a value from memory, add, store the
  result, jump to another instruction.
- The instructions are in memory themselves, next to the values they work on.
- On disk a program is only a file. The operating system copies it into memory before
  it runs. The CPU does not work on the disk directly; data from files is also copied
  into memory first.
- The CPU understands only numbers. C is a readable way to write the same thing down,
  and the compiler translates it.
- One line of C next to the instructions it becomes, as a picture of that translation.
  Nobody has to learn to read them.

## Part 2: Math

Operators and precedence, integer division and remainder, overflow, signed and
unsigned, floating point and its rounding, conversions, bits and shifts.

## Part 3: Logic

Comparisons and truth values, `if` and `else`, `switch`, `while`, `for`, walking
through an array with an index and with a pointer, strings and their final zero byte.

## Part 4: Everything else

The list is fixed for the first release (D25). **Proposed:**

1. Structs: several values side by side, and padding between them
2. Pointers to structs and `->`
3. Enums, unions and `typedef`
4. Stack and heap: `malloc` and `free`
5. Memory errors: leaks, use after free, double free
6. A linked list
7. Function pointers
8. Macros and the preprocessor
9. Several files and headers
10. A final project

Not in the first release: files and other system calls, threads, build systems.

## Caveats of this order

- **Arrays are not pointers.** An array turns into a pointer to its first element in
  most expressions, but `sizeof a` is the size of the whole array, `&a` has another
  type, and `a = p` does not compile. Lesson 12 can say "arrays behave like pointers
  almost everywhere" and then show these exceptions.
- **Pointer arithmetic needs arrays.** It is only defined inside an array (and one
  past its end), so arrays come first.
- **No function checks at first.** `function` and `tests` checks cannot be used before
  lesson 14 (D26). Until then, exercises use `output` and `memory` checks.
- **No loops until part 3.** Exercises on arrays in part 1 have to stay small enough
  to write out by hand.
- **`printf` comes before it can be explained.** Lesson 2 introduces it as a recipe.
  Addresses are printed with `%p` and a cast to `void *`.
- **Addresses are different on every run.** Exercises that print one have no checks (D49) and
  run without AddressSanitizer, which would put gaps between the variables (D27). Diagrams
  show stable example addresses (D47).
- **Reading input is not in the outline yet.** When and whether `scanf` is taught is open.
- **Several files** (part 4, lesson 9) use exercises with more than one file (D45).
- **Motivation.** Beginners see no visibly useful program for a while. Diagrams and
  small, quick tasks have to carry part 1.
- Undefined behavior (lesson 13) has no reliable output. Apart from errors reported by
  AddressSanitizer (D27), such examples are shown as
  text or a diagram, never checked by what they print.
