import { assert, describe, it } from "@effect/vitest";
import { Cause, Exit, Schema } from "effect";
import * as Course from "./Course.ts";
import {
  BlockId,
  CourseId,
  CourseLimits,
  CourseOutline,
  CoursePartId,
  CourseSlug,
  CourseSlugMaxLength,
  CourseSlugPart,
  CourseVersionNumber,
  DraftVersion,
  Language,
  LessonId,
  LessonSlug,
  localized,
  ProgrammingLanguage,
  VideoId,
} from "./Course.ts";

/** A UUID that differs in its last digits. */
const uuid = (n: number) =>
  `3f0c6a8e-2b1d-4c5e-9f7a-${n.toString(16).padStart(12, "0")}`;

const accepts = (schema: Schema.Decoder<unknown>, input: unknown) =>
  Exit.isSuccess(Schema.decodeUnknownExit(schema)(input));

describe("ids", () => {
  it.each([
    ["CourseId", CourseId],
    ["CoursePartId", CoursePartId],
    ["LessonId", LessonId],
    ["BlockId", BlockId],
    ["VideoId", VideoId],
  ])("%s is a UUID", (_, schema) => {
    assert.isTrue(accepts(schema, uuid(1)));
    assert.isTrue(accepts(schema, uuid(1).toUpperCase()));
    for (const bad of [
      "",
      "1",
      uuid(1) + "0",
      ` ${uuid(1)}`,
      "not-a-uuid",
      1,
    ]) {
      assert.isFalse(accepts(schema, bad), String(bad));
    }
  });
});

describe("slugs", () => {
  it.each([
    ["CourseSlug", CourseSlug, CourseSlugMaxLength],
    ["LessonSlug", LessonSlug, CourseLimits.lessonSlugMaxLength],
  ])("%s is a lowercase slug of at most 64 characters", (_, schema, max) => {
    for (const good of ["c", "linear-algebra", "a1-b2", "x".repeat(max)]) {
      assert.isTrue(accepts(schema, good), good);
    }
    for (const bad of [
      "",
      "C",
      "a--b",
      "-a",
      "a-",
      "a b",
      "a_b",
      "a/b",
      "ä",
      "a\n",
      "x".repeat(max + 1),
    ]) {
      assert.isFalse(accepts(schema, bad), JSON.stringify(bad));
    }
  });

  it("CourseSlugPart has no identifier, so it fits in a template literal", () => {
    assert.deepStrictEqual<unknown>(
      Object.keys(Schema.toJsonSchemaDocument(CourseSlugPart).definitions),
      [],
    );
    assert.deepStrictEqual<unknown>(
      Object.keys(Schema.toJsonSchemaDocument(CourseSlug).definitions),
      ["CourseSlug"],
    );
    const role = Schema.TemplateLiteral(["courseEditor:", CourseSlugPart]);
    assert.isTrue(accepts(role, "courseEditor:c"));
    assert.isFalse(accepts(role, "courseEditor:C"));
    // JSON Schema generation does not throw for it.
    Schema.toJsonSchemaDocument(role);
  });
});

describe("Language and ProgrammingLanguage", () => {
  it("accept the listed values only", () => {
    for (const language of ["en", "de"]) {
      assert.isTrue(accepts(Language, language));
    }
    for (const bad of ["fr", "EN", "", null]) {
      assert.isFalse(accepts(Language, bad));
    }
    assert.isTrue(accepts(ProgrammingLanguage, "c"));
    for (const bad of ["C", "rust", "", null]) {
      assert.isFalse(accepts(ProgrammingLanguage, bad));
    }
  });
});

describe("localized", () => {
  const Title = localized(Schema.String.check(Schema.isMaxLength(5)));
  const decode = Schema.decodeUnknownExit(Title);

  it("has an optional key per language", () => {
    for (const value of [{}, { en: "a" }, { de: "b" }, { en: "a", de: "b" }]) {
      assert.deepStrictEqual<unknown>(decode(value), Exit.succeed(value));
    }
    assert.deepStrictEqual<unknown>(Object.keys(Title.fields), ["en", "de"]);
  });

  it("checks the values and drops unknown languages", () => {
    assert.isTrue(Exit.isFailure(decode({ en: "too long" })));
    assert.isTrue(Exit.isFailure(decode({ en: 1 })));
    assert.isTrue(Exit.isFailure(decode({ en: undefined })));
    assert.deepStrictEqual<unknown>(
      decode({ en: "a", fr: "x" }),
      Exit.succeed({ en: "a" }),
    );
  });
});

describe("versions", () => {
  it.each([
    ["DraftVersion", DraftVersion],
    ["CourseVersionNumber", CourseVersionNumber],
  ])("%s is an integer of at least 1", (_, schema) => {
    assert.isTrue(accepts(schema, 1));
    assert.isTrue(accepts(schema, 42));
    for (const bad of [0, -1, 1.5, "1", null, Number.NaN]) {
      assert.isFalse(accepts(schema, bad), String(bad));
    }
  });
});

describe("CourseOutline", () => {
  const outline = {
    languages: ["en", "de"],
    programmingLanguage: "c",
    title: { en: "C", de: "C auf Deutsch" },
    description: { en: "Learn C by looking at memory." },
    parts: [
      {
        id: uuid(10),
        title: { en: "Memory" },
        lessons: [uuid(100), uuid(101)],
      },
      { id: uuid(11), title: { en: "Math" }, lessons: [uuid(102)] },
    ],
  };
  const decode = Schema.decodeUnknownExit(CourseOutline);
  const with_ = (changes: object) => ({ ...outline, ...changes });

  it("accepts an outline and round-trips it", () => {
    assert.deepStrictEqual<unknown>(decode(outline), Exit.succeed(outline));
    const decoded = Schema.decodeUnknownSync(CourseOutline)(outline);
    assert.deepStrictEqual<unknown>(
      Schema.encodeSync(CourseOutline)(decoded),
      outline,
    );
  });

  it("accepts an unfinished draft", () => {
    for (const draft of [
      // The smallest outline there is.
      {
        languages: ["en"],
        programmingLanguage: null,
        title: {},
        description: {},
        parts: [],
      },
      // Empty texts, a part without lessons or a title, no German title.
      with_({
        title: { en: "", de: "" },
        description: {},
        parts: [{ id: uuid(10), title: {}, lessons: [] }],
      }),
      with_({ programmingLanguage: null }),
    ]) {
      assert.isTrue(Exit.isSuccess(decode(draft)), JSON.stringify(draft));
    }
  });

  it.each([
    ["no languages", with_({ languages: [] })],
    ["German only", with_({ languages: ["de"] })],
    ["a repeated language", with_({ languages: ["en", "en"] })],
    ["an unknown language", with_({ languages: ["en", "fr"] })],
    ["no languages key", with_({ languages: undefined })],
    ["an unknown programming language", with_({ programmingLanguage: "java" })],
    ["no programming language key", with_({ programmingLanguage: undefined })],
    ["a too long title", with_({ title: { en: "x".repeat(121) } })],
    ["NUL in a title", with_({ title: { en: "a\u0000b" } })],
    ["an unpaired surrogate", with_({ description: { en: "a\ud800b" } })],
    [
      "a too long description",
      with_({ description: { en: "x".repeat(1001) } }),
    ],
    [
      "a too long part title",
      with_({
        parts: [{ id: uuid(10), title: { en: "x".repeat(121) }, lessons: [] }],
      }),
    ],
    [
      "a part id that is not a UUID",
      with_({ parts: [{ id: "memory", title: {}, lessons: [] }] }),
    ],
    [
      "a lesson id that is not a UUID",
      with_({ parts: [{ id: uuid(10), title: {}, lessons: ["pointers"] }] }),
    ],
    [
      "a part without lessons key",
      with_({ parts: [{ id: uuid(10), title: {} }] }),
    ],
    [
      "a repeated part id",
      with_({
        parts: [
          { id: uuid(10), title: {}, lessons: [] },
          { id: uuid(10), title: {}, lessons: [] },
        ],
      }),
    ],
    [
      "a repeated part id in another case",
      with_({
        parts: [
          { id: uuid(10), title: {}, lessons: [] },
          { id: uuid(10).toUpperCase(), title: {}, lessons: [] },
        ],
      }),
    ],
    [
      "a lesson in two parts",
      with_({
        parts: [
          { id: uuid(10), title: {}, lessons: [uuid(100)] },
          { id: uuid(11), title: {}, lessons: [uuid(100)] },
        ],
      }),
    ],
    [
      "a lesson twice in one part",
      with_({
        parts: [{ id: uuid(10), title: {}, lessons: [uuid(100), uuid(100)] }],
      }),
    ],
    [
      "a lesson in two parts in another case",
      with_({
        parts: [
          { id: uuid(10), title: {}, lessons: [uuid(100)] },
          { id: uuid(11), title: {}, lessons: [uuid(100).toUpperCase()] },
        ],
      }),
    ],
  ])("rejects %s", (_, input) => {
    assert.isTrue(Exit.isFailure(decode(input)));
  });

  it("points at the second occurrence of a repeated id", () => {
    const exit = decode(
      with_({
        parts: [
          { id: uuid(10), title: {}, lessons: [uuid(100)] },
          { id: uuid(11), title: {}, lessons: [uuid(101), uuid(100)] },
        ],
      }),
    );
    assert.isTrue(Exit.isFailure(exit));
    if (Exit.isSuccess(exit)) return;
    assert.include(Cause.pretty(exit.cause), '["parts"][1]["lessons"][1]');
  });

  it("limits the number of parts and of lessons in a part", () => {
    const part = (n: number, lessons: ReadonlyArray<string> = []) => ({
      id: uuid(1000 + n),
      title: {},
      lessons,
    });
    const parts = (count: number) =>
      Array.from({ length: count }, (_, n) => part(n));
    assert.isTrue(
      Exit.isSuccess(decode(with_({ parts: parts(CourseLimits.maxParts) }))),
    );
    assert.isTrue(
      Exit.isFailure(
        decode(with_({ parts: parts(CourseLimits.maxParts + 1) })),
      ),
    );
    const lessons = (count: number) =>
      Array.from({ length: count }, (_, n) => uuid(5000 + n));
    assert.isTrue(
      Exit.isSuccess(
        decode(
          with_({ parts: [part(0, lessons(CourseLimits.maxPartLessons))] }),
        ),
      ),
    );
    assert.isTrue(
      Exit.isFailure(
        decode(
          with_({ parts: [part(0, lessons(CourseLimits.maxPartLessons + 1))] }),
        ),
      ),
    );
  });

  it("drops unknown keys", () => {
    assert.deepStrictEqual<unknown>(
      decode(with_({ version: 3, parts: [] })),
      Exit.succeed({ ...outline, parts: [] }),
    );
  });
});

describe("exports", () => {
  it("has a JSON Schema for every exported schema, without synthetic names", () => {
    const schemas = Object.entries(Course).filter(([, value]) =>
      Schema.isSchema(value),
    );
    assert.isAbove(schemas.length, 15);
    for (const [name, schema] of schemas) {
      const { definitions } = Schema.toJsonSchemaDocument(schema as Schema.Top);
      // `Arrays_`, `Foo_1`: names the generator makes up when a recursive or
      // shared schema has no identifier.
      assert.deepStrictEqual<unknown>(
        Object.keys(definitions).filter((key) => /_\d*$/u.test(key)),
        [],
        name,
      );
    }
  });
});
