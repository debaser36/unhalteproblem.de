import type {
  BlockId,
  CourseOutline,
  Diagram,
  Exercise,
  ExerciseCheck,
  Gaps,
  Language,
  LessonBlock,
  LessonContent,
  LessonDocument,
  LessonNode,
  LessonRootNode,
  MemoryValue,
} from "@unhalteproblem.de/api";
import { type DateTime, Option, Result } from "effect";
import type { UserId } from "#domains/users/User";
import {
  CourseRow,
  CourseVersionRow,
  DraftLessonRow,
  type DraftOutlineRow,
  isLocked,
  type LessonId,
  nextVersion,
  VersionLessonRow,
} from "./Course.ts";

/**
 * What a draft needs to become a version: the first two checks of
 * "Publishing" in docs/courses/editor.md (the outline and the blocks are
 * complete). The other two need the runner: that solutions pass, starters
 * don't, and diagrams have recordings. Values of checks are parsed by their
 * C type there, too.
 */

export type ProblemCode =
  // The course
  | "courseLocked"
  | "courseTitleMissing"
  | "courseDescriptionMissing"
  | "courseEmpty"
  | "partTitleMissing"
  | "partEmpty"
  | "lessonMissing"
  | "lessonNotInOutline"
  | "lessonSlugTaken"
  // A lesson
  | "translationMissing"
  | "lessonTitleMissing"
  | "lessonEmpty"
  | "blocksDiffer"
  | "blockSettingsDiffer"
  // Its blocks
  | "sharedPartMissing"
  | "programmingLanguageMissing"
  | "questionMissing"
  | "videoMissing"
  | "diagramCodeMissing"
  | "choicesIncomplete"
  | "correctChoiceInvalid"
  | "acceptedAnswersIncomplete"
  | "numberInvalid"
  | "gapMissing"
  | "exerciseTitleMissing"
  | "hintMissing"
  | "sourceFileMissing"
  | "editablePartMissing"
  | "solutionMissing"
  | "checkIncomplete";

/** One reason not to publish, with where it is, so the editor can link to it. */
export interface Problem {
  readonly code: ProblemCode;
  readonly lessonId?: LessonId;
  readonly language?: Language;
  readonly blockId?: BlockId;
}

/** A course's whole draft. */
export interface Draft {
  readonly course: CourseRow;
  readonly outline: DraftOutlineRow;
  readonly lessons: ReadonlyArray<DraftLessonRow>;
}

// UUIDs are case insensitive, and Postgres returns them in lowercase while
// those inside jsonb keep the case they were saved with.
const key = (id: string) => id.toLowerCase();

const isBlank = (text: string | undefined) =>
  text === undefined || text.trim() === "";

// A list of answers that is empty or has an empty entry.
const isUnfinished = (values: ReadonlyArray<string>) =>
  values.length === 0 || values.some(isBlank);

// A question or task says something: text, or an image.
const hasContent = (nodes: ReadonlyArray<LessonNode> | undefined): boolean =>
  (nodes ?? []).some(
    (node) =>
      node.type === "image" ||
      (node.type === "text" ? !isBlank(node.text) : hasContent(node.content)),
  );

const isBlock = (node: LessonRootNode): node is LessonBlock =>
  node.type === "video" ||
  node.type === "diagram" ||
  node.type === "quiz" ||
  node.type === "answer" ||
  node.type === "gaps" ||
  node.type === "exercise";

const blocksOf = (document: LessonDocument): ReadonlyArray<LessonBlock> =>
  document.content.filter(isBlock);

// What has to be the same in every language: the blocks in their order, so
// that progress counts in all of them (harness.md, "Languages").
const shapeOf = (blocks: ReadonlyArray<LessonBlock>) =>
  blocks.map((block) => `${block.type} ${key(block.attrs.id)}`).join();

// The settings of a block that are stored in each text but decide what
// completes it.
const settingsOf = (block: LessonBlock): string => {
  switch (block.type) {
    case "quiz":
      return `${block.attrs.optional} ${block.attrs.multiple}`;
    case "answer":
      return `${block.attrs.optional} ${block.attrs.answer.kind}`;
    case "exercise":
      return `${block.attrs.hints.length}`;
    default:
      return "";
  }
};

// Decimal, with an optional fraction and exponent, or hexadecimal (D62).
const NUMBER = /^[+-]?(?:0x[0-9a-f]+|(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)$/iu;

const isUnfinishedValue = (value: MemoryValue): boolean => {
  switch (value.kind) {
    case "value":
      return isBlank(value.value);
    case "array":
      return value.items.length === 0 || value.items.some(isUnfinishedValue);
    case "struct":
      return (
        value.fields.length === 0 ||
        value.fields.some(
          (field) => isBlank(field.name) || isUnfinishedValue(field.value),
        )
      );
    case "pointsTo":
      return isBlank(value.target);
    case "heap":
      return isUnfinishedValue(value.value);
    case "null":
      return false;
  }
};

const isUnfinishedCheck = (check: ExerciseCheck): boolean => {
  switch (check.kind) {
    case "output":
      // Printing nothing can be what is expected.
      return false;
    case "function":
      return (
        isBlank(check.name) ||
        check.cases.length === 0 ||
        check.cases.some(({ args }) => args.length !== check.params.length)
      );
    case "tests":
      return isBlank(check.code);
    case "memory":
      return (
        (check.at !== null && isBlank(check.at)) ||
        (check.expect.length === 0 && check.changes.length === 0) ||
        check.expect.some(
          ({ name, value }) => isBlank(name) || isUnfinishedValue(value),
        ) ||
        check.changes.some(
          ({ name, values }) => isBlank(name) || isUnfinished(values),
        ) ||
        check.forbid.some(isBlank)
      );
  }
};

const exerciseProblems = (exercise: Exercise): ReadonlyArray<ProblemCode> => {
  const codes: Array<ProblemCode> = [];
  if (!exercise.files.some((file) => file.name.endsWith(".c"))) {
    codes.push("sourceFileMissing");
  }
  const editable = exercise.files
    .flatMap((file) => file.parts)
    .flatMap((part) => (part.locked ? [] : [part]));
  if (editable.length === 0) codes.push("editablePartMissing");
  // Without checks there is only Run, and no solution (D49).
  if (
    exercise.checks.length > 0 &&
    editable.length > 0 &&
    editable.every((part) => isBlank(part.solution))
  ) {
    codes.push("solutionMissing");
  }
  if (exercise.checks.some(isUnfinishedCheck)) codes.push("checkIncomplete");
  return codes;
};

const diagramProblems = (diagram: Diagram): ReadonlyArray<ProblemCode> =>
  isBlank(diagram.code) ? ["diagramCodeMissing"] : [];

const gapsProblems = (gaps: Gaps): ReadonlyArray<ProblemCode> => {
  const accepted = gaps.code.flatMap((segment) =>
    segment.kind === "gap" ? [segment.accepted] : [],
  );
  if (accepted.length === 0) return ["gapMissing"];
  return accepted.some(isUnfinished) ? ["acceptedAnswersIncomplete"] : [];
};

// What is wrong with a block in one language.
const textProblems = (block: LessonBlock): ReadonlyArray<ProblemCode> => {
  const codes: Array<ProblemCode> = [];
  switch (block.type) {
    case "video":
      if (block.attrs.videoId === null) codes.push("videoMissing");
      break;
    case "diagram":
      break;
    case "quiz": {
      if (!hasContent(block.content)) codes.push("questionMissing");
      const { choices, multiple } = block.attrs;
      if (choices.length < 2 || choices.some(({ text }) => isBlank(text))) {
        codes.push("choicesIncomplete");
      }
      const correct = choices.filter((choice) => choice.correct).length;
      if (correct === 0 || (!multiple && correct > 1)) {
        codes.push("correctChoiceInvalid");
      }
      break;
    }
    case "answer": {
      if (!hasContent(block.content)) codes.push("questionMissing");
      const { answer } = block.attrs;
      if (isUnfinished(answer.accepted)) {
        codes.push("acceptedAnswersIncomplete");
      } else if (
        answer.kind === "number" &&
        !answer.accepted.every((value) => NUMBER.test(value.trim()))
      ) {
        codes.push("numberInvalid");
      }
      break;
    }
    case "gaps":
      if (!hasContent(block.content)) codes.push("questionMissing");
      break;
    case "exercise":
      if (!hasContent(block.content)) codes.push("questionMissing");
      if (isBlank(block.attrs.title)) codes.push("exerciseTitleMissing");
      if (block.attrs.hints.some(isBlank)) codes.push("hintMissing");
      break;
  }
  return codes;
};

// What is wrong with the part of a block that exists once (D55, D63).
const sharedProblems = (
  block: LessonBlock,
  { shared }: LessonContent,
  outline: CourseOutline,
): ReadonlyArray<ProblemCode> => {
  const id = key(block.attrs.id);
  const own = <A extends { readonly id: string }>(parts: ReadonlyArray<A>) =>
    parts.find((part) => key(part.id) === id);
  // Exercises and diagrams run code, so the course needs a language for it.
  const language: ReadonlyArray<ProblemCode> =
    outline.programmingLanguage === null ? ["programmingLanguageMissing"] : [];
  switch (block.type) {
    case "exercise": {
      const exercise = own(shared.exercises);
      return exercise === undefined
        ? ["sharedPartMissing"]
        : [...language, ...exerciseProblems(exercise)];
    }
    case "diagram": {
      const diagram = own(shared.diagrams);
      return diagram === undefined
        ? ["sharedPartMissing"]
        : [...language, ...diagramProblems(diagram)];
    }
    case "gaps": {
      const gaps = own(shared.gaps);
      return gaps === undefined ? ["sharedPartMissing"] : gapsProblems(gaps);
    }
    default:
      return [];
  }
};

const lessonProblems = (
  { id: lessonId, content }: DraftLessonRow,
  outline: CourseOutline,
): ReadonlyArray<Problem> => {
  const problems: Array<Problem> = [];
  // English is in every course (D64), so it is what the others compare to.
  const english = content.texts.en;
  const englishBlocks = english ? blocksOf(english.document) : [];
  for (const language of outline.languages) {
    const text = content.texts[language];
    if (text === undefined) {
      problems.push({ code: "translationMissing", lessonId, language });
      continue;
    }
    if (isBlank(text.title)) {
      problems.push({ code: "lessonTitleMissing", lessonId, language });
    }
    const blocks = blocksOf(text.document);
    const prose = text.document.content.flatMap(
      (node): ReadonlyArray<LessonNode> => (isBlock(node) ? [] : [node]),
    );
    if (blocks.length === 0 && !hasContent(prose)) {
      problems.push({ code: "lessonEmpty", lessonId, language });
    }
    for (const block of blocks) {
      for (const code of textProblems(block)) {
        problems.push({ code, lessonId, language, blockId: block.attrs.id });
      }
    }
    if (language === "en" || english === undefined) continue;
    if (shapeOf(blocks) !== shapeOf(englishBlocks)) {
      problems.push({ code: "blocksDiffer", lessonId, language });
      continue;
    }
    blocks.forEach((block, index) => {
      const original = englishBlocks[index];
      if (original && settingsOf(block) !== settingsOf(original)) {
        problems.push({
          code: "blockSettingsDiffer",
          lessonId,
          language,
          blockId: block.attrs.id,
        });
      }
    });
  }
  // Once per block, however many languages there are.
  for (const block of englishBlocks) {
    for (const code of sharedProblems(block, content, outline)) {
      problems.push({ code, lessonId, blockId: block.attrs.id });
    }
  }
  return problems;
};

/**
 * Every reason why the draft can't be published as it is, as far as that can
 * be told without the runner. Empty if there is none.
 */
export const publishProblems = ({
  course,
  outline: { outline },
  lessons,
}: Draft): ReadonlyArray<Problem> => {
  const problems: Array<Problem> = [];
  if (isLocked(course)) problems.push({ code: "courseLocked" });
  for (const language of outline.languages) {
    if (isBlank(outline.title[language])) {
      problems.push({ code: "courseTitleMissing", language });
    }
    if (isBlank(outline.description[language])) {
      problems.push({ code: "courseDescriptionMissing", language });
    }
    for (const part of outline.parts) {
      if (isBlank(part.title[language])) {
        problems.push({ code: "partTitleMissing", language });
      }
    }
  }

  const listed = outline.parts.flatMap((part) => part.lessons);
  if (listed.length === 0) problems.push({ code: "courseEmpty" });
  else {
    for (const part of outline.parts) {
      if (part.lessons.length === 0) problems.push({ code: "partEmpty" });
    }
  }
  const existing = new Set(lessons.map((lesson) => key(lesson.id)));
  for (const lessonId of listed) {
    if (!existing.has(key(lessonId))) {
      problems.push({ code: "lessonMissing", lessonId });
    }
  }

  const inOutline = new Set(listed.map(key));
  const slugs = new Set<string>();
  for (const lesson of lessons) {
    if (!inOutline.has(key(lesson.id))) {
      problems.push({ code: "lessonNotInOutline", lessonId: lesson.id });
    }
    if (slugs.has(lesson.slug)) {
      problems.push({ code: "lessonSlugTaken", lessonId: lesson.id });
    }
    slugs.add(lesson.slug);
    problems.push(...lessonProblems(lesson, outline));
  }
  return problems;
};

const onlyLanguages = <A>(
  values: { readonly en?: A; readonly de?: A },
  languages: ReadonlyArray<Language>,
): { readonly en?: A; readonly de?: A } => {
  const kept: { en?: A; de?: A } = {};
  for (const language of languages) {
    const value = values[language];
    if (value !== undefined) kept[language] = value;
  }
  return kept;
};

// A version is public, so it gets only what learners are meant to see: no
// translation that isn't offered yet, no part of a block that was deleted.
const publicOutline = (outline: CourseOutline): CourseOutline => ({
  ...outline,
  title: onlyLanguages(outline.title, outline.languages),
  description: onlyLanguages(outline.description, outline.languages),
  parts: outline.parts.map((part) => ({
    ...part,
    title: onlyLanguages(part.title, outline.languages),
  })),
});

const publicContent = (
  { format, texts, shared }: LessonContent,
  outline: CourseOutline,
): LessonContent => {
  const blocks = texts.en ? blocksOf(texts.en.document) : [];
  const usedBy = (type: LessonBlock["type"]) => {
    const ids = new Set(
      blocks
        .filter((block) => block.type === type)
        .map((block) => key(block.attrs.id)),
    );
    return (part: { readonly id: string }) => ids.has(key(part.id));
  };
  return {
    format,
    texts: onlyLanguages(texts, outline.languages),
    shared: {
      exercises: shared.exercises.filter(usedBy("exercise")),
      diagrams: shared.diagrams.filter(usedBy("diagram")),
      gaps: shared.gaps.filter(usedBy("gaps")),
    },
  };
};

/** What publishing a draft writes. */
export interface Publication {
  readonly course: CourseRow;
  readonly version: CourseVersionRow;
  readonly versionLessons: ReadonlyArray<VersionLessonRow>;
  /** The draft's lessons, their slugs now fixed. Their versions are unchanged. */
  readonly draftLessons: ReadonlyArray<DraftLessonRow>;
}

/**
 * The draft as the next public version, or every problem that prevents it.
 * The caller must have had the runner check the same draft first.
 */
export const publish = (
  draft: Draft,
  by: UserId,
  now: DateTime.Utc,
): Result.Result<Publication, ReadonlyArray<Problem>> => {
  const problems = publishProblems(draft);
  if (problems.length > 0) return Result.fail(problems);
  const { course, outline, lessons } = draft;
  const number = nextVersion(course);
  return Result.succeed({
    course: CourseRow.make({
      ...course,
      latestVersion: Option.some(number),
      publicVersion: Option.some(number),
    }),
    version: CourseVersionRow.make({
      courseId: course.id,
      number,
      outline: publicOutline(outline.outline),
      publishedAt: now,
      publishedBy: Option.some(by),
    }),
    versionLessons: lessons.map((lesson) =>
      VersionLessonRow.make({
        courseId: course.id,
        number,
        lessonId: lesson.id,
        slug: lesson.slug,
        content: publicContent(lesson.content, outline.outline),
      }),
    ),
    draftLessons: lessons.map((lesson) =>
      DraftLessonRow.make({
        ...lesson,
        firstPublishedIn: Option.some(
          Option.getOrElse(lesson.firstPublishedIn, () => number),
        ),
      }),
    ),
  });
};
