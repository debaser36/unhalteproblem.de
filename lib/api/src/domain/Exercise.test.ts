import { assert, describe, it } from "@effect/vitest";
import { Cause, Exit, Schema } from "effect";
import * as Exercises from "./Exercise.ts";
import {
  CIdentifier,
  CType,
  Diagram,
  DiagramLimits,
  Exercise,
  ExerciseCheck,
  ExerciseFile,
  ExerciseFileName,
  ExerciseLimits,
  Gaps,
  GapsLimits,
  MemoryCheck,
  MemoryExpectation,
  MemoryValue,
  VariablePath,
} from "./Exercise.ts";

const id = (n: number) =>
  `3f0c6a8e-2b1d-4c5e-9f7a-${n.toString(16).padStart(12, "0")}`;

const accepts = (schema: Schema.Decoder<unknown>, input: unknown) =>
  Exit.isSuccess(Schema.decodeUnknownExit(schema)(input));

/** The decoded value, which must equal the input (nothing dropped). */
const unchanged = (schema: Schema.Decoder<unknown>, input: unknown) =>
  assert.deepStrictEqual<unknown>(
    Schema.decodeUnknownExit(schema)(input),
    Exit.succeed(input),
  );

const text = (value: string) => ({ kind: "value", value });

describe("names", () => {
  it("CIdentifier is an ASCII identifier, or empty in a draft", () => {
    for (const good of [
      "",
      "x",
      "_x1",
      "add",
      "Node",
      "A_1_b",
      "x".repeat(64),
    ]) {
      assert.isTrue(accepts(CIdentifier, good), good);
    }
    for (const bad of [
      "1x",
      "a b",
      " a",
      "a;b",
      "a'b",
      'a"b',
      "a-b",
      "a*b",
      "a.b",
      "a[0]",
      "p->x",
      "a\n",
      "\na",
      "a`b",
      "a$b",
      "é",
      "x".repeat(65),
    ]) {
      assert.isFalse(accepts(CIdentifier, bad), JSON.stringify(bad));
    }
  });

  it("VariablePath is an identifier with .field and [index] steps", () => {
    for (const good of [
      "",
      "x",
      "numbers[2]",
      "point.x",
      "a.b[1].c",
      "grid[1][2]",
      "a[123456789]",
    ]) {
      assert.isTrue(accepts(VariablePath, good), good);
    }
    for (const bad of [
      "a[ 2]",
      "a[-1]",
      "a[]",
      "a[x]",
      "a.",
      ".a",
      "a..b",
      "a[1",
      "a[1]]",
      "[1]",
      "a->b",
      "*p",
      "&a",
      "a b",
      "a[1]\n",
      "a[1234567890]",
      "a(1)",
      `a${".b".repeat(64)}`,
    ]) {
      assert.isFalse(accepts(VariablePath, bad), JSON.stringify(bad));
    }
  });

  it("ExerciseFileName is a flat .c or .h name of at most 64 characters", () => {
    for (const good of [
      "main.c",
      "list_2.h",
      "a-b.c",
      "0.h",
      `${"a".repeat(62)}.c`,
    ]) {
      assert.isTrue(accepts(ExerciseFileName, good), good);
    }
    for (const bad of [
      "",
      ".c",
      "main",
      "Main.c",
      "main.C",
      "main.cpp",
      "main.c.txt",
      "main.o",
      "src/main.c",
      "../main.c",
      "..\\main.c",
      "/main.c",
      "main.c\n",
      "ma in.c",
      "mäin.c",
      "main.c\u0000",
      `${"a".repeat(63)}.c`,
    ]) {
      assert.isFalse(accepts(ExerciseFileName, bad), JSON.stringify(bad));
    }
  });

  it("CType is one of the listed types", () => {
    const all = [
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
    ];
    assert.deepStrictEqual<unknown>(CType.literals, all);
    for (const type of all) assert.isTrue(accepts(CType, type), type);
    for (const bad of [
      "void",
      "long double",
      "char *",
      "int*",
      "struct s",
      "",
    ]) {
      assert.isFalse(accepts(CType, bad), bad);
    }
  });
});

describe("ExerciseFile", () => {
  const file = {
    name: "main.c",
    parts: [
      { locked: true, code: "#include <stdio.h>\n" },
      { locked: false, starter: "int x;\n", solution: "int x = 1;\n" },
      { locked: true, code: "int main(void) { return x; }\n" },
    ],
  };

  it("holds locked and editable parts in order, and round-trips", () => {
    unchanged(ExerciseFile, file);
    const decoded = Schema.decodeUnknownSync(ExerciseFile)(file);
    assert.deepStrictEqual<unknown>(
      Schema.encodeSync(ExerciseFile)(decoded),
      file,
    );
  });

  it("accepts unfinished files", () => {
    unchanged(ExerciseFile, { name: "main.c", parts: [] });
    unchanged(ExerciseFile, {
      name: "main.c",
      parts: [{ locked: false, starter: "", solution: "" }],
    });
    unchanged(ExerciseFile, {
      name: "header.h",
      parts: [{ locked: true, code: "" }],
    });
  });

  it.each([
    ["a locked part without code", { locked: true }],
    ["a locked part with a solution only", { locked: true, solution: "x" }],
    ["an editable part without a solution", { locked: false, starter: "" }],
    ["an editable part without a starter", { locked: false, solution: "" }],
    ["an editable part with code only", { locked: false, code: "x" }],
    ["a part without locked", { code: "x" }],
    ["locked that is not a boolean", { locked: "true", code: "x" }],
    ["NUL in code", { locked: true, code: "a\u0000" }],
    ["an unpaired surrogate", { locked: true, code: "\udc00" }],
    [
      "too long code",
      { locked: true, code: "x".repeat(ExerciseLimits.codeMaxLength + 1) },
    ],
  ])("rejects %s", (_, part) => {
    assert.isFalse(accepts(ExerciseFile, { name: "main.c", parts: [part] }));
  });

  it("drops what a locked part does not have", () => {
    assert.deepStrictEqual<unknown>(
      Schema.decodeUnknownExit(ExerciseFile)({
        name: "a.h",
        parts: [{ locked: true, code: "x", starter: "y", solution: "z" }],
      }),
      Exit.succeed({ name: "a.h", parts: [{ locked: true, code: "x" }] }),
    );
  });

  it("limits the parts and the code of a part", () => {
    const parts = (count: number) =>
      Array.from({ length: count }, () => ({ locked: true, code: "" }));
    assert.isTrue(
      accepts(ExerciseFile, {
        name: "a.c",
        parts: parts(ExerciseLimits.maxFileParts),
      }),
    );
    assert.isFalse(
      accepts(ExerciseFile, {
        name: "a.c",
        parts: parts(ExerciseLimits.maxFileParts + 1),
      }),
    );
    assert.isTrue(
      accepts(ExerciseFile, {
        name: "a.c",
        parts: [
          { locked: true, code: "x".repeat(ExerciseLimits.codeMaxLength) },
        ],
      }),
    );
  });
});

describe("checks", () => {
  const output = {
    kind: "output",
    stdin: "Nico\n",
    stdout: "Hello, Nico!\n",
    exact: false,
  };
  const fn = {
    kind: "function",
    name: "add",
    params: ["int", "int"],
    returns: "int",
    cases: [
      { args: ["1", "2"], expect: "3" },
      { args: ["-1", "1"], expect: "0" },
      { args: ["9223372036854775807", "0"], expect: "9223372036854775807" },
    ],
  };
  const tests = {
    kind: "tests",
    code: "TEST(swaps) {\n  CHECK_EQ(1, 1);\n}\n",
  };
  const memory = {
    kind: "memory",
    at: null,
    expect: [
      { name: "x", value: text("42") },
      {
        name: "numbers",
        value: { kind: "array", items: [text("1"), text("2")] },
      },
      {
        name: "point",
        value: {
          kind: "struct",
          fields: [
            { name: "x", value: text("1") },
            { name: "y", value: text("2") },
          ],
        },
      },
      { name: "p", value: { kind: "pointsTo", target: "x" } },
      { name: "q", value: { kind: "pointsTo", target: "numbers[2]" } },
      { name: "node", value: { kind: "heap", value: text("5") } },
      { name: "end", value: { kind: "null" } },
    ],
    changes: [{ name: "x", values: ["7", "42"] }],
    forbid: ["x"],
  };

  it.each([
    ["output", output],
    ["function", fn],
    ["tests", tests],
    ["memory", memory],
    ["memory at a function", { ...memory, at: "swap" }],
  ])("accepts a %s check and keeps it unchanged", (_, check) => {
    unchanged(ExerciseCheck, check);
  });

  it("accepts unfinished checks", () => {
    for (const check of [
      { kind: "output", stdin: "", stdout: "", exact: true },
      { kind: "function", name: "", params: [], returns: "int", cases: [] },
      { kind: "tests", code: "" },
      { kind: "memory", at: null, expect: [], changes: [], forbid: [] },
      {
        kind: "memory",
        at: "",
        expect: [{ name: "", value: { kind: "value", value: "" } }],
        changes: [{ name: "", values: [] }],
        forbid: [""],
      },
      {
        kind: "memory",
        at: null,
        expect: [{ name: "p", value: { kind: "pointsTo", target: "" } }],
        changes: [],
        forbid: [],
      },
    ]) {
      unchanged(ExerciseCheck, check);
    }
  });

  it.each([
    ["an unknown kind", { kind: "diff", stdout: "" }],
    ["no kind", { stdout: "", stdin: "", exact: true }],
    ["output without exact", { ...output, exact: undefined }],
    ["output with a number as stdin", { ...output, stdin: 1 }],
    ["output with NUL", { ...output, stdout: "a\u0000" }],
    [
      "too long output",
      { ...output, stdout: "x".repeat(ExerciseLimits.outputMaxLength + 1) },
    ],
    ["function with a bad name", { ...fn, name: "add(" }],
    ["function with a bad type", { ...fn, params: ["int", "void"] }],
    ["function with a bad return type", { ...fn, returns: "struct s" }],
    [
      "function with number arguments",
      { ...fn, cases: [{ args: [1], expect: "1" }] },
    ],
    [
      "function with a number as result",
      { ...fn, cases: [{ args: [], expect: 3 }] },
    ],
    [
      "function with too many parameters",
      {
        ...fn,
        params: Array.from(
          { length: ExerciseLimits.maxParams + 1 },
          () => "int",
        ),
      },
    ],
    [
      "function with too many cases",
      {
        ...fn,
        cases: Array.from({ length: ExerciseLimits.maxCases + 1 }, () => ({
          args: [],
          expect: "0",
        })),
      },
    ],
    [
      "a case with too many arguments",
      {
        ...fn,
        cases: [
          {
            args: Array.from(
              { length: ExerciseLimits.maxParams + 1 },
              () => "0",
            ),
            expect: "0",
          },
        ],
      },
    ],
    [
      "a too long argument",
      {
        ...fn,
        cases: [
          { args: ["x".repeat(ExerciseLimits.valueMaxLength + 1)], expect: "" },
        ],
      },
    ],
    ["tests without code", { kind: "tests" }],
    [
      "too long tests",
      { kind: "tests", code: "x".repeat(ExerciseLimits.codeMaxLength + 1) },
    ],
    ["memory without at", { ...memory, at: undefined }],
    ["memory at a bad function name", { ...memory, at: "end of main" }],
    ["memory with a bad variable name", { ...memory, forbid: ["x y"] }],
    [
      "memory with a bad name in expect",
      { ...memory, expect: [{ name: "x; quit", value: text("1") }] },
    ],
    [
      "memory with a bad name in changes",
      { ...memory, changes: [{ name: "a.b", values: [] }] },
    ],
    ["memory with a record as expect", { ...memory, expect: { x: text("1") } }],
    ["memory with a record as changes", { ...memory, changes: { x: ["1"] } }],
    ["memory without forbid", { ...memory, forbid: undefined }],
    [
      "memory with too many forbidden names",
      {
        ...memory,
        forbid: Array.from(
          { length: ExerciseLimits.maxForbidden + 1 },
          () => "x",
        ),
      },
    ],
    [
      "memory with too many expectations",
      {
        ...memory,
        expect: Array.from({ length: ExerciseLimits.maxExpected + 1 }, () => ({
          name: "x",
          value: text("1"),
        })),
      },
    ],
    [
      "memory with too many changes",
      {
        ...memory,
        changes: Array.from({ length: ExerciseLimits.maxChanges + 1 }, () => ({
          name: "x",
          values: [],
        })),
      },
    ],
    [
      "memory with too many values in a change",
      {
        ...memory,
        changes: [
          {
            name: "x",
            values: Array.from(
              { length: ExerciseLimits.maxChangeValues + 1 },
              () => "1",
            ),
          },
        ],
      },
    ],
  ])("rejects %s", (_, check) => {
    assert.isFalse(accepts(ExerciseCheck, check));
  });

  it("checks have exactly the four kinds", () => {
    assert.deepStrictEqual<unknown>(
      ExerciseCheck.members.map((member) => member.fields.kind.literal),
      ["output", "function", "tests", "memory"],
    );
  });

  it("keeps 64-bit integers exact, because values are strings", () => {
    const decoded = Schema.decodeUnknownSync(ExerciseCheck)(fn);
    assert.deepStrictEqual<unknown>(
      decoded.kind === "function" ? decoded.cases[2] : undefined,
      { args: ["9223372036854775807", "0"], expect: "9223372036854775807" },
    );
  });
});

describe("MemoryValue", () => {
  const expectation = (value: unknown) => ({ name: "x", value });
  const heap = (value: unknown) => ({ kind: "heap", value });
  const array = (...items: ReadonlyArray<unknown>) => ({
    kind: "array",
    items,
  });

  it.each([
    ["a value", text("42")],
    ["an array", array(text("1"), text("2"))],
    ["an empty array", array()],
    ["a struct", { kind: "struct", fields: [{ name: "x", value: text("1") }] }],
    ["null", { kind: "null" }],
    ["a pointer to a variable", { kind: "pointsTo", target: "point.x" }],
    ["a pointer to a heap block", heap(text("5"))],
    ["a heap block with a struct", heap({ kind: "struct", fields: [] })],
  ])("accepts %s", (_, value) => {
    unchanged(MemoryValue, value);
  });

  it.each([
    ["an unknown kind", { kind: "address", value: "0x10" }],
    ["a number as value", { kind: "value", value: 42 }],
    ["a value without value", { kind: "value" }],
    ["an array of numbers", array(1, 2)],
    ["an array without items", { kind: "array" }],
    ["a struct with a record", { kind: "struct", fields: { x: text("1") } }],
    [
      "a struct field with a bad name",
      { kind: "struct", fields: [{ name: "a b", value: text("1") }] },
    ],
    [
      "a struct field without value",
      { kind: "struct", fields: [{ name: "x" }] },
    ],
    ["a pointer with a bad target", { kind: "pointsTo", target: "a b" }],
    ["a pointer to an address", { kind: "pointsTo", target: "0x7ffc" }],
    ["a pointer with a quote", { kind: "pointsTo", target: 'a"' }],
    ["a pointer with a call", { kind: "pointsTo", target: "f()" }],
    ["a pointer without target", { kind: "pointsTo" }],
    ["a heap block without value", { kind: "heap" }],
    ["a heap block with a string", { kind: "heap", value: "5" }],
    ["NUL", text("\u0000")],
    ["a too long value", text("x".repeat(ExerciseLimits.valueMaxLength + 1))],
    [
      "an array with too many items",
      array(
        ...Array.from({ length: ExerciseLimits.maxArrayItems + 1 }, () =>
          text("1"),
        ),
      ),
    ],
    [
      "a struct with too many fields",
      {
        kind: "struct",
        fields: Array.from(
          { length: ExerciseLimits.maxStructFields + 1 },
          () => ({
            name: "x",
            value: text("1"),
          }),
        ),
      },
    ],
  ])("rejects %s", (_, value) => {
    assert.isFalse(accepts(MemoryValue, value));
  });

  it("drops unknown keys, such as a value on null", () => {
    assert.deepStrictEqual<unknown>(
      Schema.decodeUnknownExit(MemoryValue)({ kind: "null", value: "0" }),
      Exit.succeed({ kind: "null" }),
    );
  });

  /** A value that is `levels` deep: heap blocks around one plain value. */
  const deep = (levels: number): unknown =>
    levels <= 1 ? text("1") : heap(deep(levels - 1));

  it("is bounded in depth where it is used", () => {
    assert.isTrue(
      accepts(
        MemoryExpectation,
        expectation(deep(ExerciseLimits.maxMemoryDepth)),
      ),
    );
    const exit = Schema.decodeUnknownExit(MemoryExpectation)(
      expectation(deep(ExerciseLimits.maxMemoryDepth + 1)),
    );
    assert.isTrue(Exit.isFailure(exit));
    if (Exit.isFailure(exit)) {
      assert.include(Cause.pretty(exit.cause), "levels deep");
    }
    // Arrays and structs count as levels as well.
    assert.isFalse(
      accepts(
        MemoryExpectation,
        expectation(
          array(
            array({
              kind: "struct",
              fields: [{ name: "a", value: array(text("1")) }],
            }),
          ),
        ),
      ),
    );
  });

  it("is bounded in size where it is used", () => {
    // A struct of `maxStructFields` arrays with 7 items each: 1 + 32 * 8 = 257 values.
    const field = (n: number) => ({
      name: `f${n}`,
      value: array(...Array.from({ length: 7 }, () => text("1"))),
    });
    const struct = (fields: number) => ({
      kind: "struct",
      fields: Array.from({ length: fields }, (_, n) => field(n)),
    });
    assert.isTrue(accepts(MemoryExpectation, expectation(struct(31))));
    const exit = Schema.decodeUnknownExit(MemoryExpectation)(
      expectation(struct(32)),
    );
    assert.isTrue(Exit.isFailure(exit));
    if (Exit.isFailure(exit)) {
      assert.include(
        Cause.pretty(exit.cause),
        `at most ${ExerciseLimits.maxMemoryNodes} values`,
      );
    }
  });

  it("is checked in a memory check's expectations", () => {
    assert.isFalse(
      accepts(MemoryCheck, {
        kind: "memory",
        at: null,
        expect: [expectation(deep(ExerciseLimits.maxMemoryDepth + 1))],
        changes: [],
        forbid: [],
      }),
    );
  });
});

describe("Exercise", () => {
  const exercise = {
    id: id(1),
    optional: false,
    sanitizer: true,
    files: [
      {
        name: "main.c",
        parts: [
          {
            locked: false,
            starter: "",
            solution: "int main(void) { return 0; }\n",
          },
        ],
      },
      { name: "list.h", parts: [{ locked: true, code: "struct node;\n" }] },
    ],
    checks: [{ kind: "output", stdin: "", stdout: "", exact: false }],
  };

  it("accepts an exercise and round-trips it", () => {
    unchanged(Exercise, exercise);
    const decoded = Schema.decodeUnknownSync(Exercise)(exercise);
    assert.deepStrictEqual<unknown>(
      Schema.encodeSync(Exercise)(decoded),
      exercise,
    );
  });

  it("accepts an exercise without files and checks", () => {
    unchanged(Exercise, { ...exercise, files: [], checks: [] });
  });

  it.each([
    ["an id that is not a UUID", { ...exercise, id: "e1" }],
    ["no id", { ...exercise, id: undefined }],
    ["no optional", { ...exercise, optional: undefined }],
    ["no sanitizer", { ...exercise, sanitizer: undefined }],
    ["a string as sanitizer", { ...exercise, sanitizer: "false" }],
    ["files as a record", { ...exercise, files: { "main.c": [] } }],
    [
      "two files with the same name",
      { ...exercise, files: [exercise.files[0], exercise.files[0]] },
    ],
    [
      "too many files",
      {
        ...exercise,
        files: Array.from({ length: ExerciseLimits.maxFiles + 1 }, (_, n) => ({
          name: `f${n}.c`,
          parts: [],
        })),
      },
    ],
    [
      "too many checks",
      {
        ...exercise,
        checks: Array.from({ length: ExerciseLimits.maxChecks + 1 }, () => ({
          kind: "tests",
          code: "",
        })),
      },
    ],
    [
      "a bad file name",
      { ...exercise, files: [{ name: "../x.c", parts: [] }] },
    ],
  ])("rejects %s", (_, input) => {
    assert.isFalse(accepts(Exercise, input));
  });

  it("points at the repeated file name", () => {
    const exit = Schema.decodeUnknownExit(Exercise)({
      ...exercise,
      files: [exercise.files[0], exercise.files[1], exercise.files[0]],
    });
    assert.isTrue(Exit.isFailure(exit));
    if (Exit.isFailure(exit)) {
      assert.include(Cause.pretty(exit.cause), '["files"][2]["name"]');
    }
  });

  it("accepts the maximum number of files", () => {
    assert.isTrue(
      accepts(Exercise, {
        ...exercise,
        files: Array.from({ length: ExerciseLimits.maxFiles }, (_, n) => ({
          name: `f${n}.c`,
          parts: [],
        })),
      }),
    );
  });
});

describe("Diagram", () => {
  const diagram = {
    id: id(2),
    code: "int x = 1;\nint *p = &x;\n",
    view: "boxes",
  };

  it("accepts a diagram of either view", () => {
    unchanged(Diagram, diagram);
    unchanged(Diagram, { ...diagram, view: "bytes", code: "" });
  });

  it.each([
    ["an unknown view", { ...diagram, view: "graph" }],
    ["no view", { ...diagram, view: undefined }],
    ["no code", { ...diagram, code: undefined }],
    ["NUL in the code", { ...diagram, code: "\u0000" }],
    [
      "too long code",
      { ...diagram, code: "x".repeat(DiagramLimits.codeMaxLength + 1) },
    ],
    ["a bad id", { ...diagram, id: "d" }],
  ])("rejects %s", (_, input) => {
    assert.isFalse(accepts(Diagram, input));
  });
});

describe("Gaps", () => {
  const gaps = {
    id: id(3),
    optional: true,
    code: [
      { kind: "code", text: "int *p = " },
      { kind: "gap", accepted: ["&x", "& x"] },
      { kind: "code", text: ";\n" },
    ],
  };

  it("accepts code with gaps, also unfinished", () => {
    unchanged(Gaps, gaps);
    unchanged(Gaps, { ...gaps, code: [] });
    unchanged(Gaps, { ...gaps, code: [{ kind: "gap", accepted: [] }] });
    unchanged(Gaps, { ...gaps, code: [{ kind: "code", text: "" }] });
  });

  it.each([
    ["an unknown segment", { ...gaps, code: [{ kind: "hole", accepted: [] }] }],
    ["a gap with text", { ...gaps, code: [{ kind: "gap", text: "x" }] }],
    [
      "code with accepted answers",
      { ...gaps, code: [{ kind: "code", accepted: [] }] },
    ],
    ["no optional", { ...gaps, optional: undefined }],
    ["code as a string", { ...gaps, code: "int x;" }],
    ["NUL in code", { ...gaps, code: [{ kind: "code", text: "a\u0000" }] }],
    [
      "an unpaired surrogate in an answer",
      { ...gaps, code: [{ kind: "gap", accepted: ["\ud800"] }] },
    ],
    [
      "too long code",
      {
        ...gaps,
        code: [
          { kind: "code", text: "x".repeat(GapsLimits.textMaxLength + 1) },
        ],
      },
    ],
    [
      "too long an answer",
      {
        ...gaps,
        code: [
          {
            kind: "gap",
            accepted: ["x".repeat(GapsLimits.acceptedMaxLength + 1)],
          },
        ],
      },
    ],
    [
      "too many answers",
      {
        ...gaps,
        code: [
          {
            kind: "gap",
            accepted: Array.from(
              { length: GapsLimits.maxAccepted + 1 },
              () => "x",
            ),
          },
        ],
      },
    ],
    [
      "too many segments",
      {
        ...gaps,
        code: Array.from({ length: GapsLimits.maxSegments + 1 }, () => ({
          kind: "code",
          text: "",
        })),
      },
    ],
  ])("rejects %s", (_, input) => {
    assert.isFalse(accepts(Gaps, input));
  });
});

describe("exports", () => {
  it("has a JSON Schema for every exported schema, without synthetic names", () => {
    const schemas = Object.entries(Exercises).filter(([, value]) =>
      Schema.isSchema(value),
    );
    assert.isAbove(schemas.length, 20);
    for (const [name, schema] of schemas) {
      const { definitions } = Schema.toJsonSchemaDocument(schema as Schema.Top);
      assert.deepStrictEqual<unknown>(
        Object.keys(definitions).filter((key) => /_\d*$/u.test(key)),
        [],
        name,
      );
    }
  });

  it("refers to MemoryValue recursively", () => {
    const { definitions } = Schema.toJsonSchemaDocument(MemoryValue);
    const array = definitions["MemoryArrayValue"] as {
      readonly properties: { readonly items: unknown };
    };
    assert.deepStrictEqual<unknown>(array.properties.items, {
      type: "array",
      items: { $ref: "#/$defs/MemoryValue" },
      maxItems: ExerciseLimits.maxArrayItems,
    });
  });
});
