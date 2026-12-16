import { assert, describe, it } from "@effect/vitest";
import { Cause, Exit, Schema } from "effect";
import * as Lessons from "./Lesson.ts";
import { emptyLessonContent, LessonContent, LessonLimits } from "./Lesson.ts";

// ---------------------------------------------------------------------------
// The stored format 1 (D53, D61)
//
// DO NOT CHANGE THIS EXAMPLE. It is a lesson as it was stored with format 1:
// all seven kinds of blocks (text, video, diagram, quiz, answer, gaps and
// exercise) and all four kinds of checks, in both languages. When the format
// changes (a change that is not just a new optional part), raise the format,
// write the upgrade function and add its own example `format2Example`. This
// one stays, and the upgrade is tested against it.

const format1Example = {
  format: 1,
  texts: {
    en: {
      title: "Pointers",
      document: {
        type: "doc",
        content: [
          {
            type: "heading",
            attrs: { level: 2 },
            content: [{ type: "text", text: "What is a pointer?" }],
          },
          {
            type: "paragraph",
            content: [
              { type: "text", text: "A " },
              {
                type: "text",
                text: "pointer",
                marks: [{ type: "bold" }, { type: "italic" }],
              },
              { type: "text", text: " holds an address. See " },
              {
                type: "text",
                text: "the standard",
                marks: [
                  {
                    type: "link",
                    attrs: {
                      href: "https://www.iso.org/standard/74528.html",
                      target: "_blank",
                      rel: "noopener noreferrer",
                      class: null,
                    },
                  },
                ],
              },
              { type: "hardBreak" },
              {
                type: "text",
                text: "int *p = &x;",
                marks: [{ type: "code" }],
              },
              { type: "text", text: " no more", marks: [{ type: "strike" }] },
            ],
          },
          {
            type: "bulletList",
            content: [
              {
                type: "listItem",
                content: [
                  {
                    type: "paragraph",
                    content: [{ type: "text", text: "It is a variable." }],
                  },
                ],
              },
            ],
          },
          {
            type: "codeBlock",
            attrs: { language: "c" },
            content: [{ type: "text", text: "int x = 1;\nint *p = &x;" }],
          },
          {
            type: "image",
            attrs: {
              src: "/api/media/5d1c3b3e-7c43-4d0e-9d54-3a8d1f7f0a11",
              alt: "x and p as boxes",
              title: null,
            },
          },
          {
            type: "video",
            attrs: {
              id: "0a1b2c3d-0001-4000-8000-000000000001",
              videoId: "7c9e6679-7425-40de-944b-e07fc1f90ae7",
            },
          },
          {
            type: "diagram",
            attrs: { id: "0a1b2c3d-0002-4000-8000-000000000002" },
          },
          {
            type: "quiz",
            attrs: {
              id: "0a1b2c3d-0003-4000-8000-000000000003",
              optional: false,
              multiple: false,
              choices: [
                { text: "An address", correct: true },
                { text: "A copy of the value", correct: false },
              ],
              explanation: "A pointer holds the address of a variable.",
            },
            content: [
              {
                type: "paragraph",
                content: [{ type: "text", text: "What does a pointer hold?" }],
              },
            ],
          },
          {
            type: "answer",
            attrs: {
              id: "0a1b2c3d-0004-4000-8000-000000000004",
              optional: false,
              answer: {
                kind: "text",
                caseSensitive: true,
                accepted: ["NULL", "null pointer"],
              },
            },
            content: [
              {
                type: "paragraph",
                content: [
                  { type: "text", text: "What is a pointer to nothing?" },
                ],
              },
            ],
          },
          {
            type: "answer",
            attrs: {
              id: "0a1b2c3d-0005-4000-8000-000000000005",
              optional: true,
              answer: { kind: "number", accepted: ["42", "0x2A"] },
            },
            content: [
              {
                type: "paragraph",
                content: [{ type: "text", text: "What is *p?" }],
              },
            ],
          },
          {
            type: "gaps",
            attrs: { id: "0a1b2c3d-0006-4000-8000-000000000006" },
            content: [
              {
                type: "paragraph",
                content: [{ type: "text", text: "Let p point to x." }],
              },
            ],
          },
          {
            type: "exercise",
            attrs: {
              id: "0a1b2c3d-0007-4000-8000-000000000007",
              title: "Point somewhere else",
              hints: ["Which operator gives the address?", "It is &."],
            },
            content: [
              {
                type: "paragraph",
                content: [{ type: "text", text: "Make p point to y." }],
              },
              {
                type: "orderedList",
                attrs: { start: 1, type: null },
                content: [
                  {
                    type: "listItem",
                    content: [
                      {
                        type: "paragraph",
                        content: [{ type: "text", text: "Edit the code." }],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    },
    // A translation that is not finished, which a draft may be.
    de: {
      title: "Zeiger",
      document: {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              { type: "text", text: "Ein Zeiger enthält eine Adresse." },
            ],
          },
        ],
      },
    },
  },
  shared: {
    exercises: [
      {
        id: "0a1b2c3d-0007-4000-8000-000000000007",
        optional: false,
        sanitizer: false,
        files: [
          {
            name: "main.c",
            parts: [
              {
                locked: true,
                code: '#include "point.h"\n\nint main(void) {\n  int x = 1, y = 2;\n',
              },
              {
                locked: false,
                starter: "  int *p = &x;\n",
                solution: "  int *p = &y;\n",
              },
              { locked: true, code: "  return 0;\n}\n" },
            ],
          },
          {
            name: "point.h",
            parts: [{ locked: true, code: "struct point { int x, y; };\n" }],
          },
        ],
        checks: [
          {
            kind: "output",
            stdin: "Nico\n",
            stdout: "Hello, Nico!\n",
            exact: false,
          },
          {
            kind: "function",
            name: "add",
            params: ["int", "unsigned long long", "const char *"],
            returns: "long long",
            cases: [
              {
                args: ["1", "18446744073709551615", "x"],
                expect: "9223372036854775807",
              },
              { args: ["-1", "0", ""], expect: "-1" },
            ],
          },
          {
            kind: "tests",
            code: "TEST(swaps_two_values) {\n  CHECK_EQ(1, 1);\n}\n",
          },
          {
            kind: "memory",
            at: "swap",
            expect: [
              { name: "x", value: { kind: "value", value: "42" } },
              {
                name: "numbers",
                value: {
                  kind: "array",
                  items: [
                    { kind: "value", value: "1" },
                    { kind: "value", value: "2" },
                  ],
                },
              },
              {
                name: "point",
                value: {
                  kind: "struct",
                  fields: [
                    { name: "x", value: { kind: "value", value: "1" } },
                    { name: "y", value: { kind: "value", value: "2" } },
                  ],
                },
              },
              { name: "p", value: { kind: "pointsTo", target: "x" } },
              { name: "q", value: { kind: "pointsTo", target: "numbers[2]" } },
              {
                name: "node",
                value: { kind: "heap", value: { kind: "value", value: "5" } },
              },
              { name: "end", value: { kind: "null" } },
            ],
            changes: [{ name: "x", values: ["7", "42"] }],
            forbid: ["x"],
          },
          // Checks at the end of main, and unfinished.
          { kind: "memory", at: null, expect: [], changes: [], forbid: [] },
        ],
      },
    ],
    diagrams: [
      {
        id: "0a1b2c3d-0002-4000-8000-000000000002",
        code: "int x = 1;\nint *p = &x;\n",
        view: "boxes",
      },
    ],
    gaps: [
      {
        id: "0a1b2c3d-0006-4000-8000-000000000006",
        optional: false,
        code: [
          { kind: "code", text: "int x = 1, y = 2;\nint *p = " },
          { kind: "gap", accepted: ["&x", "& x"] },
          { kind: "code", text: ";\n" },
        ],
      },
    ],
  },
};

const decode = Schema.decodeUnknownExit(LessonContent);
const accepts = (input: unknown) => Exit.isSuccess(decode(input));

const blockTypes = (example: typeof format1Example): ReadonlyArray<string> =>
  example.texts.en.document.content.map((node) => node.type);

describe("the stored format 1 (D53)", () => {
  it("has an example with all seven blocks and all four checks", () => {
    // Guards the example against an accidental edit, not the schema.
    const types = new Set(blockTypes(format1Example));
    for (const type of [
      "paragraph",
      "video",
      "diagram",
      "quiz",
      "answer",
      "gaps",
      "exercise",
    ]) {
      assert.isTrue(types.has(type), type);
    }
    const [exercise] =
      Schema.decodeUnknownSync(LessonContent)(format1Example).shared.exercises;
    const checks = exercise?.checks ?? [];
    assert.deepStrictEqual<unknown>(
      new Set(checks.map((check) => check.kind)),
      new Set(["output", "function", "tests", "memory"]),
    );
    const kindsOfValues = checks.flatMap((check) =>
      check.kind === "memory"
        ? check.expect.map(({ value }) => value.kind)
        : [],
    );
    assert.deepStrictEqual<unknown>(kindsOfValues, [
      "value",
      "array",
      "struct",
      "pointsTo",
      "pointsTo",
      "heap",
      "null",
    ]);
    assert.strictEqual(format1Example.format, 1);
  });

  it("decodes the stored example unchanged", () => {
    assert.deepStrictEqual<unknown>(
      decode(format1Example),
      Exit.succeed(format1Example),
    );
  });

  it("encodes the decoded example to the same JSON, also through a string", () => {
    const decoded = Schema.decodeUnknownSync(LessonContent)(format1Example);
    const encoded = Schema.encodeSync(LessonContent)(decoded);
    assert.deepStrictEqual<unknown>(encoded, format1Example);
    // What the database stores and returns.
    const stored: unknown = JSON.parse(JSON.stringify(encoded));
    assert.deepStrictEqual<unknown>(
      decode(stored),
      Exit.succeed(format1Example),
    );
  });
});

describe("LessonContent", () => {
  const withShared = (shared: object) => ({
    ...format1Example,
    shared: { exercises: [], diagrams: [], gaps: [], ...shared },
  });
  const bareExercise = (id: string) => ({
    id,
    optional: false,
    sanitizer: true,
    files: [],
    checks: [],
  });
  const bareDiagram = (id: string) => ({ id, code: "", view: "boxes" });
  const bareGaps = (id: string) => ({ id, optional: false, code: [] });
  const one = "0a1b2c3d-0001-4000-8000-000000000001";
  const two = "0a1b2c3d-0002-4000-8000-000000000002";

  it("has only the content, not the lesson's id, slug or version", () => {
    assert.deepStrictEqual<unknown>(Object.keys(LessonContent.fields), [
      "format",
      "texts",
      "shared",
    ]);
    assert.deepStrictEqual<unknown>(
      decode({
        ...emptyLessonContent,
        id: one,
        slug: "pointers",
        version: 3,
      }),
      Exit.succeed(emptyLessonContent),
    );
  });

  it("accepts the empty content and round-trips it", () => {
    assert.deepStrictEqual<unknown>(
      decode(emptyLessonContent),
      Exit.succeed(emptyLessonContent),
    );
    assert.deepStrictEqual<unknown>(emptyLessonContent.texts.en?.document, {
      type: "doc",
      content: [{ type: "paragraph" }],
    });
    assert.deepStrictEqual<unknown>(emptyLessonContent.shared, {
      exercises: [],
      diagrams: [],
      gaps: [],
    });
    const decoded = Schema.decodeSync(LessonContent)(emptyLessonContent);
    assert.deepStrictEqual<unknown>(
      Schema.encodeSync(LessonContent)(decoded),
      emptyLessonContent,
    );
  });

  it("accepts a lesson without texts and one without shared parts", () => {
    assert.isTrue(accepts({ ...emptyLessonContent, texts: {} }));
    assert.isTrue(
      accepts({
        ...emptyLessonContent,
        texts: { de: { title: "", document: { type: "doc", content: [] } } },
      }),
    );
  });

  it.each([
    ["format 2", { ...format1Example, format: 2 }],
    ["format 0", { ...format1Example, format: 0 }],
    ["format as a string", { ...format1Example, format: "1" }],
    ["no format", { ...format1Example, format: undefined }],
    ["no texts", { ...format1Example, texts: undefined }],
    ["no shared", { ...format1Example, shared: undefined }],
    ["no exercises", { ...format1Example, shared: { diagrams: [], gaps: [] } }],
    ["no diagrams", { ...format1Example, shared: { exercises: [], gaps: [] } }],
    ["no gaps", { ...format1Example, shared: { exercises: [], diagrams: [] } }],
    [
      "a text without title",
      {
        ...emptyLessonContent,
        texts: { en: { document: { type: "doc", content: [] } } },
      },
    ],
    [
      "a text without document",
      { ...emptyLessonContent, texts: { en: { title: "" } } },
    ],
    [
      "a text with a bad document",
      {
        ...emptyLessonContent,
        texts: {
          en: {
            title: "",
            document: { type: "doc", content: [{ type: "script" }] },
          },
        },
      },
    ],
    [
      "a title that is too long",
      {
        ...emptyLessonContent,
        texts: {
          en: {
            title: "x".repeat(LessonLimits.titleMaxLength + 1),
            document: { type: "doc", content: [] },
          },
        },
      },
    ],
    [
      "NUL in a title",
      {
        ...emptyLessonContent,
        texts: {
          en: { title: "a\u0000", document: { type: "doc", content: [] } },
        },
      },
    ],
    [
      "an unpaired surrogate in a title",
      {
        ...emptyLessonContent,
        texts: {
          en: { title: "\ud83d", document: { type: "doc", content: [] } },
        },
      },
    ],
  ])("rejects %s", (_, input) => {
    assert.isFalse(accepts(input));
  });

  it("drops a language that does not exist", () => {
    const decoded = Schema.decodeUnknownSync(LessonContent)({
      ...emptyLessonContent,
      texts: {
        ...emptyLessonContent.texts,
        fr: { title: "x", document: { type: "doc", content: [] } },
      },
    });
    assert.deepStrictEqual<unknown>(decoded, emptyLessonContent);
  });

  it("fails a bad id of a shared part instead of dropping it", () => {
    // Records keyed by id would turn this into a missing key.
    assert.isFalse(accepts(withShared({ exercises: [bareExercise("e1")] })));
    assert.isFalse(accepts(withShared({ diagrams: [bareDiagram("")] })));
    assert.isFalse(accepts(withShared({ gaps: [bareGaps("g")] })));
    assert.isFalse(
      accepts(withShared({ exercises: { [one]: bareExercise(one) } })),
    );
  });

  it("requires ids that are unique across all shared parts", () => {
    assert.isTrue(
      accepts(
        withShared({
          exercises: [bareExercise(one)],
          diagrams: [bareDiagram(two)],
          gaps: [bareGaps("0a1b2c3d-0003-4000-8000-000000000003")],
        }),
      ),
    );
    for (const shared of [
      { exercises: [bareExercise(one), bareExercise(one)] },
      { diagrams: [bareDiagram(one), bareDiagram(one)] },
      { gaps: [bareGaps(one), bareGaps(one)] },
      { exercises: [bareExercise(one)], diagrams: [bareDiagram(one)] },
      { exercises: [bareExercise(one)], gaps: [bareGaps(one)] },
      { diagrams: [bareDiagram(one)], gaps: [bareGaps(one)] },
      { exercises: [bareExercise(one)], gaps: [bareGaps(one.toUpperCase())] },
    ]) {
      assert.isFalse(accepts(withShared(shared)), JSON.stringify(shared));
    }
    const exit = decode(
      withShared({
        exercises: [bareExercise(one)],
        diagrams: [bareDiagram(two), bareDiagram(one)],
      }),
    );
    assert.isTrue(Exit.isFailure(exit));
    if (Exit.isFailure(exit)) {
      assert.include(
        Cause.pretty(exit.cause),
        '["shared"]["diagrams"][1]["id"]',
      );
    }
  });

  it("limits the number of shared parts", () => {
    const ids = (count: number, offset: number) =>
      Array.from(
        { length: count },
        (_, n) =>
          `0a1b2c3d-${(offset + n).toString(16).padStart(4, "0")}-4000-8000-000000000000`,
      );
    const exercises = (count: number) => ids(count, 0x1000).map(bareExercise);
    const diagrams = (count: number) => ids(count, 0x2000).map(bareDiagram);
    const gaps = (count: number) => ids(count, 0x3000).map(bareGaps);
    assert.isTrue(
      accepts(withShared({ exercises: exercises(LessonLimits.maxExercises) })),
    );
    assert.isFalse(
      accepts(
        withShared({ exercises: exercises(LessonLimits.maxExercises + 1) }),
      ),
    );
    assert.isTrue(
      accepts(withShared({ diagrams: diagrams(LessonLimits.maxDiagrams) })),
    );
    assert.isFalse(
      accepts(withShared({ diagrams: diagrams(LessonLimits.maxDiagrams + 1) })),
    );
    assert.isTrue(accepts(withShared({ gaps: gaps(LessonLimits.maxGaps) })));
    assert.isFalse(
      accepts(withShared({ gaps: gaps(LessonLimits.maxGaps + 1) })),
    );
  });

  it("checks the exercises, diagrams and gaps with their own schemas", () => {
    assert.isFalse(
      accepts(
        withShared({
          exercises: [
            { ...bareExercise(one), files: [{ name: "../x.c", parts: [] }] },
          ],
        }),
      ),
    );
    assert.isFalse(
      accepts(withShared({ diagrams: [{ ...bareDiagram(one), view: "3d" }] })),
    );
    assert.isFalse(
      accepts(
        withShared({ gaps: [{ ...bareGaps(one), code: [{ kind: "hole" }] }] }),
      ),
    );
  });
});

describe("exports", () => {
  it("has a JSON Schema for every exported schema, without synthetic names", () => {
    const schemas = Object.entries(Lessons).filter(([, value]) =>
      Schema.isSchema(value),
    );
    assert.isAtLeast(schemas.length, 4);
    for (const [name, schema] of schemas) {
      const { definitions } = Schema.toJsonSchemaDocument(schema as Schema.Top);
      assert.deepStrictEqual<unknown>(
        Object.keys(definitions).filter((key) => /_\d*$/u.test(key)),
        [],
        name,
      );
    }
  });

  it("describes the whole content in one JSON Schema document", () => {
    const { schema, definitions } = Schema.toJsonSchemaDocument(LessonContent);
    assert.deepStrictEqual<unknown>(schema, { $ref: "#/$defs/LessonContent" });
    assert.containsAllKeys(definitions, [
      "LessonContent",
      "LessonText",
      "LessonDocument",
      "LessonShared",
      "Exercise",
      "ExerciseCheck",
      "MemoryValue",
      "Diagram",
      "Gaps",
      "QuizBlock",
    ]);
  });
});
