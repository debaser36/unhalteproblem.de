/**
 * The parts of a lesson that exist once however many languages it has
 * (D55, D63): exercises with their files and checks, memory diagrams, and
 * code with gaps. A text refers to them by block id.
 *
 * These schemas describe what may be saved as a draft: strict about shape,
 * whitelists, sizes and safe strings, but tolerant of unfinished content
 * (no files, no checks, empty code, empty names, a check without cases).
 * Whether an exercise is complete, and whether its reference solution passes
 * its checks, is decided when a course is published.
 *
 * Values are strings, because JavaScript numbers cannot hold 64-bit
 * integers; they are parsed by their type later. Names of C identifiers and
 * variable paths may be empty in a draft, but otherwise match a pattern
 * without whitespace, quotes and other punctuation: they end up in debugger
 * commands and generated C. File names are never empty, since they become
 * files in the sandbox.
 *
 * Every string is free of NUL and of unpaired surrogates, because lessons
 * are stored as `jsonb`.
 */
import { BlockId } from "#domain/Course";
import { jsonString } from "#domain/Text";
import { duplicateIndexes } from "#domain/Unique";
import { Schema } from "effect";

/** Bounds of exercises, their checks, diagrams and gaps. */
export const ExerciseLimits = {
  /** Most files in one exercise. */
  maxFiles: 8,
  /** Longest file name. */
  fileNameMaxLength: 64,
  /** Most parts (locked and editable together) in one file. */
  maxFileParts: 32,
  /** Longest code of one part, and of a `tests` check. */
  codeMaxLength: 20000,
  /** Most checks in one exercise. */
  maxChecks: 20,
  /** Longest `stdin` or `stdout` of an `output` check. */
  outputMaxLength: 10000,
  /** Longest C identifier (function or variable name). */
  identifierMaxLength: 64,
  /** Longest variable path, such as `numbers[2]` or `point.x`. */
  pathMaxLength: 128,
  /** Longest value, argument or expectation, as a string. */
  valueMaxLength: 200,
  /** Most parameters of a `function` check, and so most arguments. */
  maxParams: 8,
  /** Most cases of a `function` check. */
  maxCases: 50,
  /** Most expected variables of a `memory` check. */
  maxExpected: 32,
  /** Most variables with a sequence of values in a `memory` check. */
  maxChanges: 32,
  /** Longest sequence of values of one variable in `changes`. */
  maxChangeValues: 32,
  /** Most identifiers a `memory` check may forbid. */
  maxForbidden: 16,
  /** Most levels of one expected value: arrays, structs and heap blocks. */
  maxMemoryDepth: 4,
  /** Most values (arrays, structs and their parts included) in one expected value. */
  maxMemoryNodes: 256,
  /** Most items of an expected array. */
  maxArrayItems: 64,
  /** Most fields of an expected struct. */
  maxStructFields: 32,
} as const;

/** Bounds of a memory diagram. */
export const DiagramLimits = {
  /** Longest code of a diagram. */
  codeMaxLength: 5000,
} as const;

/** Bounds of code with gaps. */
export const GapsLimits = {
  /** Most segments, code and gaps together. */
  maxSegments: 500,
  /** Longest code between gaps. */
  textMaxLength: 5000,
  /** Most accepted answers of one gap. */
  maxAccepted: 20,
  /** Longest accepted answer of a gap. */
  acceptedMaxLength: 200,
} as const;

// ---------------------------------------------------------------------------
// Names

// C identifiers and paths: ASCII letters, digits and `_`, a path with `.`
// and `[index]` as well. Anything else (whitespace, quotes, `;`, `->`,
// `*` ...) could change a gdb command or generated C. Empty is a draft.
const IDENTIFIER = "[A-Za-z_][A-Za-z0-9_]*";
const IDENTIFIER_PATTERN = new RegExp(`^(?:${IDENTIFIER})?$`, "u");
const PATH_PATTERN = new RegExp(
  `^(?:${IDENTIFIER}(?:\\.${IDENTIFIER}|\\[[0-9]{1,9}\\])*)?$`,
  "u",
);

/**
 * A C identifier such as `add` or `numbers`: ASCII letters, digits and `_`,
 * not starting with a digit, at most 64 characters. Empty in a draft that is
 * not finished.
 */
export const CIdentifier = Schema.String.check(
  Schema.isMaxLength(ExerciseLimits.identifierMaxLength),
  Schema.isPattern(IDENTIFIER_PATTERN, {
    expected: "a C identifier, or empty",
  }),
).annotate({
  identifier: "CIdentifier",
  description:
    "A C identifier such as `add`: ASCII letters, digits and `_`, not " +
    "starting with a digit, at most 64 characters. May be empty in a draft.",
});
export type CIdentifier = typeof CIdentifier.Type;

/**
 * The path of a variable such as `numbers[2]` or `point.x`: an identifier
 * followed by `.field` and `[index]` steps, at most 128 characters. Empty in
 * a draft that is not finished.
 */
export const VariablePath = Schema.String.check(
  Schema.isMaxLength(ExerciseLimits.pathMaxLength),
  Schema.isPattern(PATH_PATTERN, {
    expected: "a variable path such as numbers[2] or point.x, or empty",
  }),
).annotate({
  identifier: "VariablePath",
  description:
    "The path of a variable such as `numbers[2]` or `point.x`: an " +
    "identifier followed by `.field` and `[index]` steps, at most 128 " +
    "characters. May be empty in a draft.",
});
export type VariablePath = typeof VariablePath.Type;

const FILE_NAME_PATTERN = /^[a-z0-9_-]+\.[ch]$/u;

/**
 * The name of a file of an exercise: lowercase letters, digits, `_` and `-`,
 * ending in `.c` or `.h`, without folders, at most 64 characters. The runner
 * checks it again.
 */
export const ExerciseFileName = Schema.String.check(
  Schema.isMaxLength(ExerciseLimits.fileNameMaxLength),
  Schema.isPattern(FILE_NAME_PATTERN, {
    expected: "a file name such as main.c or list_2.h",
  }),
).annotate({
  identifier: "ExerciseFileName",
  description:
    "The name of a file of an exercise: lowercase letters, digits, `_` and " +
    "`-`, ending in `.c` or `.h`, without folders, at most 64 characters.",
});
export type ExerciseFileName = typeof ExerciseFileName.Type;

const Code = jsonString(ExerciseLimits.codeMaxLength);
const Value = jsonString(ExerciseLimits.valueMaxLength);

// ---------------------------------------------------------------------------
// Files (D45, D48, D65)

/** A part of a file that learners see but cannot change. */
export const LockedPart = Schema.Struct({
  locked: Schema.Literal(true),
  code: Code,
}).annotate({
  identifier: "LockedPart",
  description: "A part of a file that learners see but cannot change.",
});
export type LockedPart = typeof LockedPart.Type;

/** A part of a file that learners edit: starter code and reference solution. */
export const EditablePart = Schema.Struct({
  locked: Schema.Literal(false),
  starter: Code,
  solution: Code,
}).annotate({
  identifier: "EditablePart",
  description:
    "A part of a file that learners edit, with its starter code and its " +
    "reference solution.",
});
export type EditablePart = typeof EditablePart.Type;

/** A part of a file, locked or editable (`locked` tells which). */
export const FilePart = Schema.Union([LockedPart, EditablePart]).annotate({
  identifier: "FilePart",
  description: "A part of a file, locked or editable (`locked` tells which).",
});
export type FilePart = typeof FilePart.Type;

/**
 * A file of an exercise: a name and its parts, in order. A read-only file
 * has only locked parts.
 */
export const ExerciseFile = Schema.Struct({
  name: ExerciseFileName,
  parts: Schema.Array(FilePart).check(
    Schema.isMaxLength(ExerciseLimits.maxFileParts),
  ),
}).annotate({
  identifier: "ExerciseFile",
  description:
    "A file of an exercise: a name and its parts, in order. A read-only " +
    "file has only locked parts.",
});
export type ExerciseFile = typeof ExerciseFile.Type;

// ---------------------------------------------------------------------------
// Checks (D10, D48)

/** The C types of a `function` check. */
export const CType = Schema.Literals([
  "char",
  "signed char",
  "unsigned char",
  "short",
  "unsigned short",
  "int",
  "unsigned int",
  "long",
  "unsigned long",
  "long long",
  "unsigned long long",
  "size_t",
  "float",
  "double",
  "bool",
  "const char *",
]).annotate({
  identifier: "CType",
  description:
    "A C type of a function check: a number type, `char`, `bool`, `size_t` " +
    "or `const char *`.",
});
export type CType = typeof CType.Type;

/** The program prints the expected text for an input. */
export const OutputCheck = Schema.Struct({
  kind: Schema.Literal("output"),
  stdin: jsonString(ExerciseLimits.outputMaxLength),
  stdout: jsonString(ExerciseLimits.outputMaxLength),
  /** `false` ignores trailing whitespace and a missing last newline. */
  exact: Schema.Boolean,
}).annotate({
  identifier: "OutputCheck",
  description:
    "The program prints the expected text for an input. Unless `exact`, " +
    "trailing whitespace and a missing last newline are ignored.",
});
export type OutputCheck = typeof OutputCheck.Type;

/** One call of a `function` check: arguments and the expected result. */
export const FunctionCase = Schema.Struct({
  /** Values by the type of the parameter, as strings. */
  args: Schema.Array(Value).check(Schema.isMaxLength(ExerciseLimits.maxParams)),
  expect: Value,
}).annotate({
  identifier: "FunctionCase",
  description:
    "One call of a function check: its arguments and the expected result, " +
    "as strings that are parsed by the type.",
});
export type FunctionCase = typeof FunctionCase.Type;

/** A named function returns the expected values. */
export const FunctionCheck = Schema.Struct({
  kind: Schema.Literal("function"),
  name: CIdentifier,
  params: Schema.Array(CType).check(
    Schema.isMaxLength(ExerciseLimits.maxParams),
  ),
  returns: CType,
  cases: Schema.Array(FunctionCase).check(
    Schema.isMaxLength(ExerciseLimits.maxCases),
  ),
}).annotate({
  identifier: "FunctionCheck",
  description: "A named function returns the expected values for its cases.",
});
export type FunctionCheck = typeof FunctionCheck.Type;

/** The author's C unit tests pass. */
export const TestsCheck = Schema.Struct({
  kind: Schema.Literal("tests"),
  code: Code,
}).annotate({
  identifier: "TestsCheck",
  description: "The author's C unit tests pass.",
});
export type TestsCheck = typeof TestsCheck.Type;

// The expected state of a variable. Recursive, bounded by
// `maxMemoryDepth` and `maxMemoryNodes` where it is used
// (`MemoryExpectation`).
export type MemoryValue =
  | { readonly kind: "value"; readonly value: string }
  | { readonly kind: "array"; readonly items: ReadonlyArray<MemoryValue> }
  | {
      readonly kind: "struct";
      readonly fields: ReadonlyArray<{
        readonly name: string;
        readonly value: MemoryValue;
      }>;
    }
  | { readonly kind: "null" }
  | { readonly kind: "pointsTo"; readonly target: string }
  | { readonly kind: "heap"; readonly value: MemoryValue };

const memoryValueRef = Schema.suspend(
  (): Schema.Codec<MemoryValue> => MemoryValue,
);

const MemoryStructField = Schema.Struct({
  name: CIdentifier,
  value: memoryValueRef,
}).annotate({ identifier: "MemoryStructField" });

/**
 * What a variable holds, never an address (addresses change on every run):
 * a plain `value` (a string, parsed by the variable's type), an `array` of
 * values, a `struct` with fields, a `null` pointer, a pointer that
 * `pointsTo` another variable (`target` is a path such as `numbers[2]`), or
 * a pointer to a `heap` block that holds a value.
 */
export const MemoryValue: Schema.Codec<MemoryValue> = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("value"), value: Value }).annotate({
    identifier: "MemoryPlainValue",
  }),
  Schema.Struct({
    kind: Schema.Literal("array"),
    items: Schema.Array(memoryValueRef).check(
      Schema.isMaxLength(ExerciseLimits.maxArrayItems),
    ),
  }).annotate({ identifier: "MemoryArrayValue" }),
  Schema.Struct({
    kind: Schema.Literal("struct"),
    fields: Schema.Array(MemoryStructField).check(
      Schema.isMaxLength(ExerciseLimits.maxStructFields),
    ),
  }).annotate({ identifier: "MemoryStructValue" }),
  Schema.Struct({ kind: Schema.Literal("null") }).annotate({
    identifier: "MemoryNullValue",
  }),
  Schema.Struct({
    kind: Schema.Literal("pointsTo"),
    target: VariablePath,
  }).annotate({ identifier: "MemoryPointsToValue" }),
  Schema.Struct({
    kind: Schema.Literal("heap"),
    value: memoryValueRef,
  }).annotate({ identifier: "MemoryHeapValue" }),
]).annotate({
  identifier: "MemoryValue",
  description:
    "What a variable holds: a `value` (a string), an `array`, a `struct`, " +
    "`null`, a pointer that `pointsTo` a variable path, or a `heap` block " +
    "that holds a value. At most 4 levels deep.",
});

/** Depth (a plain value is 1) and number of values of a `MemoryValue`. */
const measureMemoryValue = (
  root: MemoryValue,
): { readonly depth: number; readonly nodes: number } => {
  let depth = 0;
  let nodes = 0;
  // Iterative, so a deep value cannot overflow the stack here.
  const pending: Array<readonly [MemoryValue, number]> = [[root, 1]];
  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    const [value, level] = next;
    nodes += 1;
    depth = Math.max(depth, level);
    switch (value.kind) {
      case "array":
        for (const item of value.items) pending.push([item, level + 1]);
        break;
      case "struct":
        for (const field of value.fields) {
          pending.push([field.value, level + 1]);
        }
        break;
      case "heap":
        pending.push([value.value, level + 1]);
        break;
      default:
        break;
    }
  }
  return { depth, nodes };
};

/** The expected state of one variable at the end of the check's `at`. */
export const MemoryExpectation = Schema.Struct({
  name: CIdentifier,
  value: MemoryValue,
})
  .check(
    Schema.makeFilter(
      ({ value }) => {
        const { depth, nodes } = measureMemoryValue(value);
        if (depth > ExerciseLimits.maxMemoryDepth) {
          return `nested at most ${ExerciseLimits.maxMemoryDepth} levels deep`;
        }
        if (nodes > ExerciseLimits.maxMemoryNodes) {
          return `at most ${ExerciseLimits.maxMemoryNodes} values`;
        }
        return true;
      },
      {
        expected:
          `a value at most ${ExerciseLimits.maxMemoryDepth} levels deep ` +
          `with at most ${ExerciseLimits.maxMemoryNodes} values`,
      },
    ),
  )
  .annotate({
    identifier: "MemoryExpectation",
    description:
      "The expected state of a variable. The value is at most 4 levels " +
      "deep and has at most 256 values in total.",
  });
export type MemoryExpectation = typeof MemoryExpectation.Type;

/** The values a variable takes, in order. */
export const MemoryChange = Schema.Struct({
  name: CIdentifier,
  /** Repeated values are dropped; what remains has to end with these. */
  values: Schema.Array(Value).check(
    Schema.isMaxLength(ExerciseLimits.maxChangeValues),
  ),
}).annotate({
  identifier: "MemoryChange",
  description:
    "The values a variable takes, in order, as strings that are parsed by " +
    "its type.",
});
export type MemoryChange = typeof MemoryChange.Type;

/** Variables and pointers have the expected state. */
export const MemoryCheck = Schema.Struct({
  kind: Schema.Literal("memory"),
  /** A function whose end is checked; `null` is the end of `main`. */
  at: Schema.NullOr(CIdentifier),
  expect: Schema.Array(MemoryExpectation).check(
    Schema.isMaxLength(ExerciseLimits.maxExpected),
  ),
  changes: Schema.Array(MemoryChange).check(
    Schema.isMaxLength(ExerciseLimits.maxChanges),
  ),
  /** Identifiers that the editable parts must not contain. */
  forbid: Schema.Array(CIdentifier).check(
    Schema.isMaxLength(ExerciseLimits.maxForbidden),
  ),
}).annotate({
  identifier: "MemoryCheck",
  description:
    "Variables and pointers have the expected state at the end of a " +
    "function (`at`, `null` is `main`), with the expected sequences of " +
    "values, and without the forbidden identifiers in the editable parts.",
});
export type MemoryCheck = typeof MemoryCheck.Type;

/** A check of an exercise; `kind` tells which. */
export const ExerciseCheck = Schema.Union([
  OutputCheck,
  FunctionCheck,
  TestsCheck,
  MemoryCheck,
]).annotate({
  identifier: "ExerciseCheck",
  description:
    "A check of an exercise: `output`, `function`, `tests` or `memory`. An " +
    "exercise passes when all of its checks pass.",
});
export type ExerciseCheck = typeof ExerciseCheck.Type;

// ---------------------------------------------------------------------------
// Exercises, diagrams and gaps

/**
 * An exercise, as stored once per lesson (D55). Its task, title and hints
 * are part of the lesson's texts. File names are unique within an exercise.
 */
export const Exercise = Schema.Struct({
  id: BlockId,
  /** Not needed to complete the lesson. */
  optional: Schema.Boolean,
  /** AddressSanitizer is on by default (D27). */
  sanitizer: Schema.Boolean,
  files: Schema.Array(ExerciseFile).check(
    Schema.isMaxLength(ExerciseLimits.maxFiles),
  ),
  checks: Schema.Array(ExerciseCheck).check(
    Schema.isMaxLength(ExerciseLimits.maxChecks),
  ),
})
  .check(
    Schema.makeFilter(
      ({ files }) =>
        duplicateIndexes(files, (file) => file.name).map(
          (index): Schema.FilterIssue => ({
            path: ["files", index, "name"],
            issue: "a file name occurs twice",
          }),
        ),
      { expected: "an exercise whose file names are unique" },
    ),
  )
  .annotate({
    identifier: "Exercise",
    description:
      "An exercise: files with locked and editable parts, and checks. File " +
      "names are unique.",
  });
export type Exercise = typeof Exercise.Type;

/** How a memory diagram shows variables. */
export const DiagramView = Schema.Literals(["boxes", "bytes"]).annotate({
  identifier: "DiagramView",
  description:
    "How a memory diagram shows variables: as boxes with values and arrows, " +
    "or as numbered bytes.",
});
export type DiagramView = typeof DiagramView.Type;

/** A memory diagram: code to record and step through, as stored once. */
export const Diagram = Schema.Struct({
  id: BlockId,
  code: jsonString(DiagramLimits.codeMaxLength),
  view: DiagramView,
}).annotate({
  identifier: "Diagram",
  description:
    "A memory diagram: C code whose recording the reader steps through, " +
    "and how it is shown.",
});
export type Diagram = typeof Diagram.Type;

/** A segment of code with gaps: code, or a gap with its accepted answers. */
export const GapsSegment = Schema.Union([
  Schema.Struct({
    kind: Schema.Literal("code"),
    text: jsonString(GapsLimits.textMaxLength),
  }).annotate({ identifier: "GapsCode" }),
  Schema.Struct({
    kind: Schema.Literal("gap"),
    accepted: Schema.Array(jsonString(GapsLimits.acceptedMaxLength)).check(
      Schema.isMaxLength(GapsLimits.maxAccepted),
    ),
  }).annotate({ identifier: "GapsGap" }),
]).annotate({
  identifier: "GapsSegment",
  description:
    "A segment of code with gaps: `code` to show, or a `gap` with its " +
    "accepted answers.",
});
export type GapsSegment = typeof GapsSegment.Type;

/** Code with gaps, as stored once per lesson (D63). Its task is in the texts. */
export const Gaps = Schema.Struct({
  id: BlockId,
  /** Not needed to complete the lesson. */
  optional: Schema.Boolean,
  code: Schema.Array(GapsSegment).check(
    Schema.isMaxLength(GapsLimits.maxSegments),
  ),
}).annotate({
  identifier: "Gaps",
  description:
    "Code with gaps: segments of code and gaps with accepted answers. Its " +
    "task is part of the lesson's texts.",
});
export type Gaps = typeof Gaps.Type;
