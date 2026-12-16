import { assert, describe, it } from "@effect/vitest";
import type {
  CourseOutline,
  Exercise,
  ExerciseCheck,
  LessonBlock,
  LessonContent,
  MemoryValue,
} from "@unhalteproblem.de/api";
import { BlockId, CoursePartId, LessonId } from "@unhalteproblem.de/api";
import { Option, Result } from "effect";
import {
  blocks,
  content,
  course,
  editor,
  english,
  ids,
  lesson,
  lessonId,
  otherLessonId,
  outline,
  outlineRow,
  partId,
  t0,
  t1,
} from "#testing/Courses";
import { DraftLessonRow, DraftOutlineRow, takeDown } from "./Course.ts";
import {
  type Draft,
  type ProblemCode,
  publish,
  publishProblems,
} from "./Publishing.ts";

const emptyPartId = CoursePartId.make("bbbbbbbb-0000-4000-8000-000000000002");

const draftOf = (
  lessonContent: LessonContent = content,
  courseOutline: CourseOutline = outline,
): Draft => ({
  course,
  outline: DraftOutlineRow.make({ ...outlineRow, outline: courseOutline }),
  lessons: [DraftLessonRow.make({ ...lesson, content: lessonContent })],
});

const codes = (draft: Draft): ReadonlyArray<ProblemCode> =>
  publishProblems(draft).map((problem) => problem.code);

const withOutline = (changes: Partial<CourseOutline>) =>
  draftOf(content, { ...outline, ...changes });

// The lesson with one block replaced.
const withBlock = (replacement: LessonBlock) =>
  draftOf({
    ...content,
    texts: {
      en: {
        ...english,
        document: {
          type: "doc",
          content: english.document.content.map((node) =>
            node.type === replacement.type ? replacement : node,
          ),
        },
      },
    },
  });

const exercise = content.shared.exercises[0]!;

const withExercise = (changes: Partial<Exercise>) =>
  draftOf({
    ...content,
    shared: { ...content.shared, exercises: [{ ...exercise, ...changes }] },
  });

const withCheck = (check: ExerciseCheck) => withExercise({ checks: [check] });

const expecting = (value: MemoryValue) =>
  withCheck({
    kind: "memory",
    at: null,
    expect: [{ name: "v", value }],
    changes: [],
    forbid: [],
  });

const quiz = (changes: {
  readonly choices: ReadonlyArray<{ text: string; correct: boolean }>;
}) =>
  withBlock({ ...blocks.quiz, attrs: { ...blocks.quiz.attrs, ...changes } });

const numbers = (...accepted: ReadonlyArray<string>) =>
  withBlock({
    ...blocks.answer,
    attrs: { ...blocks.answer.attrs, answer: { kind: "number", accepted } },
  });

const gaps = content.shared.gaps[0]!;

// A bilingual course whose German text has the given blocks.
const bilingual = (german: ReadonlyArray<LessonBlock>) =>
  draftOf(
    {
      ...content,
      texts: {
        en: english,
        de: { title: "Zeiger", document: { type: "doc", content: german } },
      },
    },
    {
      ...outline,
      languages: ["en", "de"],
      title: { en: "C", de: "C" },
      description: { en: "Memory first", de: "Zuerst der Speicher" },
      parts: [
        {
          id: partId,
          title: { en: "Memory", de: "Speicher" },
          lessons: [lessonId],
        },
      ],
    },
  );

describe("publishProblems", () => {
  it("finds nothing in a complete draft", () => {
    assert.deepStrictEqual(publishProblems(draftOf()), []);
  });

  it.each<[ProblemCode, Draft]>([
    ["courseLocked", { ...draftOf(), course: takeDown(course, t0) }],
    ["courseTitleMissing", withOutline({ title: {} })],
    ["courseTitleMissing", withOutline({ title: { en: "  " } })],
    ["courseDescriptionMissing", withOutline({ description: {} })],
    [
      "partTitleMissing",
      withOutline({ parts: [{ id: partId, title: {}, lessons: [lessonId] }] }),
    ],
    ["courseEmpty", { ...withOutline({ parts: [] }), lessons: [] }],
    [
      "partEmpty",
      withOutline({
        parts: [
          ...outline.parts,
          { id: emptyPartId, title: { en: "Math" }, lessons: [] },
        ],
      }),
    ],
    ["lessonMissing", { ...draftOf(), lessons: [] }],
    [
      "lessonNotInOutline",
      {
        ...draftOf(),
        lessons: [
          lesson,
          DraftLessonRow.make({ ...lesson, id: otherLessonId, slug: "other" }),
        ],
      },
    ],
    [
      "lessonSlugTaken",
      {
        ...withOutline({
          parts: [
            {
              id: partId,
              title: { en: "Memory" },
              lessons: [lessonId, otherLessonId],
            },
          ],
        }),
        lessons: [
          lesson,
          DraftLessonRow.make({ ...lesson, id: otherLessonId }),
        ],
      },
    ],
    ["translationMissing", draftOf({ ...content, texts: {} })],
    [
      "lessonTitleMissing",
      draftOf({ ...content, texts: { en: { ...english, title: "" } } }),
    ],
    [
      "lessonEmpty",
      draftOf({
        ...content,
        texts: {
          en: {
            title: "Empty",
            document: { type: "doc", content: [{ type: "paragraph" }] },
          },
        },
      }),
    ],
    [
      "videoMissing",
      withBlock({
        ...blocks.video,
        attrs: { ...blocks.video.attrs, videoId: null },
      }),
    ],
    ["questionMissing", withBlock({ ...blocks.quiz, content: [] })],
    ["questionMissing", withBlock({ ...blocks.answer, content: [] })],
    ["questionMissing", withBlock({ ...blocks.gaps, content: [] })],
    ["questionMissing", withBlock({ ...blocks.exercise, content: [] })],
    ["choicesIncomplete", quiz({ choices: [{ text: "A", correct: true }] })],
    [
      "choicesIncomplete",
      quiz({
        choices: [
          { text: "A", correct: true },
          { text: " ", correct: false },
        ],
      }),
    ],
    [
      "correctChoiceInvalid",
      quiz({
        choices: [
          { text: "A", correct: false },
          { text: "B", correct: false },
        ],
      }),
    ],
    [
      "correctChoiceInvalid",
      quiz({
        choices: [
          { text: "A", correct: true },
          { text: "B", correct: true },
        ],
      }),
    ],
    ["acceptedAnswersIncomplete", numbers()],
    ["acceptedAnswersIncomplete", numbers("42", "")],
    ["numberInvalid", numbers("forty-two")],
    ["numberInvalid", numbers("0x")],
    ["numberInvalid", numbers("4 2")],
    [
      "exerciseTitleMissing",
      withBlock({
        ...blocks.exercise,
        attrs: { ...blocks.exercise.attrs, title: "" },
      }),
    ],
    [
      "hintMissing",
      withBlock({
        ...blocks.exercise,
        attrs: { ...blocks.exercise.attrs, hints: [""] },
      }),
    ],
    [
      "gapMissing",
      draftOf({
        ...content,
        shared: {
          ...content.shared,
          gaps: [{ ...gaps, code: [{ kind: "code", text: "int x;" }] }],
        },
      }),
    ],
    [
      "acceptedAnswersIncomplete",
      draftOf({
        ...content,
        shared: {
          ...content.shared,
          gaps: [{ ...gaps, code: [{ kind: "gap", accepted: [] }] }],
        },
      }),
    ],
    [
      "diagramCodeMissing",
      draftOf({
        ...content,
        shared: {
          ...content.shared,
          diagrams: [{ id: ids.diagram, code: "\n", view: "bytes" }],
        },
      }),
    ],
    [
      "sourceFileMissing",
      withExercise({
        files: [{ name: "only.h", parts: exercise.files[0]!.parts }],
      }),
    ],
    [
      "editablePartMissing",
      withExercise({
        files: [{ name: "main.c", parts: [{ locked: true, code: "int x;" }] }],
      }),
    ],
    [
      "solutionMissing",
      withExercise({
        files: [
          {
            name: "main.c",
            parts: [{ locked: false, starter: "", solution: " " }],
          },
        ],
      }),
    ],
    [
      "checkIncomplete",
      withCheck({
        kind: "function",
        name: "",
        params: [],
        returns: "int",
        cases: [{ args: [], expect: "1" }],
      }),
    ],
    [
      "checkIncomplete",
      withCheck({
        kind: "function",
        name: "one",
        params: [],
        returns: "int",
        cases: [],
      }),
    ],
    [
      "checkIncomplete",
      withCheck({
        kind: "function",
        name: "add",
        params: ["int", "int"],
        returns: "int",
        cases: [{ args: ["1"], expect: "1" }],
      }),
    ],
    ["checkIncomplete", withCheck({ kind: "tests", code: "" })],
    [
      "checkIncomplete",
      withCheck({
        kind: "memory",
        at: null,
        expect: [],
        changes: [],
        forbid: [],
      }),
    ],
    [
      "checkIncomplete",
      withCheck({
        kind: "memory",
        at: "",
        expect: [{ name: "p", value: { kind: "null" } }],
        changes: [],
        forbid: [],
      }),
    ],
    [
      "checkIncomplete",
      withCheck({
        kind: "memory",
        at: null,
        expect: [],
        changes: [{ name: "x", values: [] }],
        forbid: [],
      }),
    ],
    [
      "checkIncomplete",
      withCheck({
        kind: "memory",
        at: null,
        expect: [],
        changes: [{ name: "x", values: ["7"] }],
        forbid: [""],
      }),
    ],
    ["checkIncomplete", expecting({ kind: "value", value: "" })],
    ["checkIncomplete", expecting({ kind: "array", items: [] })],
    ["checkIncomplete", expecting({ kind: "struct", fields: [] })],
    ["checkIncomplete", expecting({ kind: "pointsTo", target: "" })],
    [
      "checkIncomplete",
      expecting({ kind: "heap", value: { kind: "value", value: "" } }),
    ],
  ])("reports %s", (code, draft) => {
    assert.deepStrictEqual(codes(draft), [code]);
  });

  it.each(["42", "-1", "+3", "0x2A", "3.5", ".5", "1.", "6e3", " 7 "])(
    "takes %s as a number",
    (value) => {
      assert.deepStrictEqual(codes(numbers(value)), []);
    },
  );

  it("needs no solution for an exercise without checks (D49)", () => {
    const draft = withExercise({
      checks: [],
      files: [
        {
          name: "main.c",
          parts: [{ locked: false, starter: "", solution: "" }],
        },
      ],
    });
    assert.deepStrictEqual(codes(draft), []);
  });

  it("needs a shared part for each exercise, diagram and gaps", () => {
    const draft = draftOf({
      ...content,
      shared: { exercises: [], diagrams: [], gaps: [] },
    });
    assert.deepStrictEqual(
      publishProblems(draft),
      [ids.diagram, ids.gaps, ids.exercise].map((blockId) => ({
        code: "sharedPartMissing" as const,
        lessonId,
        blockId,
      })),
    );
  });

  it("needs a programming language only for code that runs", () => {
    const draft = withOutline({ programmingLanguage: null });
    assert.deepStrictEqual(
      publishProblems(draft).map((problem) => problem.blockId),
      [ids.diagram, ids.exercise],
    );
  });

  it("says where a problem is", () => {
    assert.deepStrictEqual(publishProblems(numbers("x")), [
      { code: "numberInvalid", lessonId, language: "en", blockId: ids.answer },
    ]);
  });

  it("matches ids whatever their case", () => {
    const draft = draftOf(
      {
        ...content,
        shared: {
          ...content.shared,
          diagrams: content.shared.diagrams.map((diagram) => ({
            ...diagram,
            id: BlockId.make(diagram.id.toUpperCase()),
          })),
        },
      },
      {
        ...outline,
        parts: [
          {
            id: partId,
            title: { en: "Memory" },
            lessons: [LessonId.make(lessonId.toUpperCase())],
          },
        ],
      },
    );
    assert.deepStrictEqual(codes(draft), []);
  });

  describe("languages (D20)", () => {
    const all = Object.values(blocks);

    it("accepts a complete translation", () => {
      assert.deepStrictEqual(codes(bilingual(all)), []);
    });

    it("needs every listed language everywhere", () => {
      const draft = withOutline({ languages: ["en", "de"] });
      assert.deepStrictEqual(codes(draft), [
        "courseTitleMissing",
        "courseDescriptionMissing",
        "partTitleMissing",
        "translationMissing",
      ]);
    });

    it("needs the same blocks in the same order", () => {
      assert.deepStrictEqual(codes(bilingual([...all].reverse())), [
        "blocksDiffer",
      ]);
      assert.deepStrictEqual(codes(bilingual(all.slice(1))), ["blocksDiffer"]);
    });

    it.each<LessonBlock>([
      { ...blocks.quiz, attrs: { ...blocks.quiz.attrs, optional: true } },
      { ...blocks.quiz, attrs: { ...blocks.quiz.attrs, multiple: true } },
      { ...blocks.answer, attrs: { ...blocks.answer.attrs, optional: true } },
      { ...blocks.exercise, attrs: { ...blocks.exercise.attrs, hints: [] } },
    ])("needs the same settings of a $type", (changed) => {
      const german = all.map((block) =>
        block.type === changed.type ? changed : block,
      );
      assert.deepStrictEqual(codes(bilingual(german)), ["blockSettingsDiffer"]);
    });
  });
});

describe("publish", () => {
  const publication = (draft: Draft) =>
    Result.getOrThrow(publish(draft, editor, t1));

  it("makes the draft the first, public version", () => {
    const result = publication(draftOf());
    assert.deepStrictEqual(result.course.latestVersion, Option.some(1));
    assert.deepStrictEqual(result.course.publicVersion, Option.some(1));
    assert.strictEqual(result.version.number, 1);
    assert.deepStrictEqual(result.version.publishedAt, t1);
    assert.deepStrictEqual(result.version.outline, outline);
    assert.strictEqual(result.versionLessons.length, 1);
    assert.deepStrictEqual(result.versionLessons[0]?.content, content);
  });

  it("fixes slugs without a new draft version", () => {
    const [first] = publication(draftOf()).draftLessons;
    assert.deepStrictEqual(first?.firstPublishedIn, Option.some(1));
    assert.strictEqual(first?.version, lesson.version);
  });

  it("counts on and keeps when a lesson was first published", () => {
    const first = publication(draftOf());
    const second = publication({
      ...draftOf(),
      course: first.course,
      lessons: first.draftLessons,
    });
    assert.strictEqual(second.version.number, 2);
    assert.deepStrictEqual(
      second.draftLessons[0]?.firstPublishedIn,
      Option.some(1),
    );
  });

  it("leaves unlisted languages and deleted blocks out of the version", () => {
    const draft = draftOf(
      {
        ...content,
        texts: { en: english, de: { ...english, title: "Zeiger" } },
        shared: {
          ...content.shared,
          exercises: [
            ...content.shared.exercises,
            { ...exercise, id: ids.deleted },
          ],
        },
      },
      { ...outline, title: { en: "C", de: "C (Entwurf)" } },
    );
    const result = publication(draft);
    assert.deepStrictEqual(result.version.outline, outline);
    assert.deepStrictEqual(result.versionLessons[0]?.content, content);
    // The draft itself keeps both.
    assert.deepStrictEqual(
      result.draftLessons[0]?.content,
      draft.lessons[0]?.content,
    );
  });

  it("publishes nothing if anything is wrong", () => {
    const result = publish(numbers("x"), editor, t1);
    assert.isTrue(Result.isFailure(result));
  });
});
