/**
 * The stored format of a lesson's content (D55, D60, D61): its texts, one per
 * language, and the parts that exist once however many languages there are.
 *
 * ```text
 * lesson     id, slug and version are columns of the lesson, not content
 * content    format   version of this format
 *            texts    en: the title and the document with its blocks
 *                     de: the same for German, later
 *            shared   exercises, diagrams and gaps, by block id
 * ```
 *
 * `format` is 1. A change that only adds optional parts keeps it; any other
 * change raises it and comes with an upgrade of all stored lessons (D53),
 * which is why the decoding test keeps a literal example of every format.
 *
 * Like the other course schemas it describes what may be saved as a draft.
 * Completeness is not checked here: that every text has the same blocks in
 * the same order, that every block has its shared part, that an exercise
 * has files and a passing solution. Those are the rules of publishing.
 */
import { localized } from "#domain/Course";
import { Diagram, Exercise, Gaps } from "#domain/Exercise";
import { emptyLessonDocument, LessonDocument } from "#domain/LessonDocument";
import { jsonString } from "#domain/Text";
import { duplicateIndexes, uuidKey } from "#domain/Unique";
import { Schema } from "effect";

/** Bounds of a lesson's content. */
export const LessonLimits = {
  /** Longest title of a lesson, in one language. */
  titleMaxLength: 120,
  /** Most exercises in a lesson. */
  maxExercises: 30,
  /** Most diagrams in a lesson. */
  maxDiagrams: 50,
  /** Most gaps blocks in a lesson. */
  maxGaps: 50,
} as const;

/** The title of a lesson in one language: at most 120 characters. */
export const LessonTitle = jsonString(LessonLimits.titleMaxLength).annotate({
  identifier: "LessonTitle",
  description: "The title of a lesson in one language: at most 120 characters.",
});
export type LessonTitle = typeof LessonTitle.Type;

/** A lesson in one language: its title and its text with the blocks. */
export const LessonText = Schema.Struct({
  title: LessonTitle,
  document: LessonDocument,
}).annotate({
  identifier: "LessonText",
  description:
    "A lesson in one language: its title, and its text as a document with " +
    "the course blocks in order. Everything that is translated is here.",
});
export type LessonText = typeof LessonText.Type;

/**
 * What exists once per lesson, however many languages it has. Arrays of
 * entries with their ids, not records keyed by id: a bad id fails decoding
 * instead of being dropped.
 */
export const LessonShared = Schema.Struct({
  exercises: Schema.Array(Exercise).check(
    Schema.isMaxLength(LessonLimits.maxExercises),
  ),
  diagrams: Schema.Array(Diagram).check(
    Schema.isMaxLength(LessonLimits.maxDiagrams),
  ),
  gaps: Schema.Array(Gaps).check(Schema.isMaxLength(LessonLimits.maxGaps)),
})
  .check(
    Schema.makeFilter(
      ({ exercises, diagrams, gaps }) => {
        // One set for all three: a block id belongs to one block.
        const seen = new Set<string>();
        const issues: Array<Schema.FilterIssue> = [];
        const check = (
          field: "exercises" | "diagrams" | "gaps",
          entries: ReadonlyArray<{ readonly id: string }>,
        ) => {
          for (const index of duplicateIndexes(
            entries,
            ({ id }) => uuidKey(id),
            seen,
          )) {
            issues.push({
              path: [field, index, "id"],
              issue: "an id occurs twice in the shared parts",
            });
          }
        };
        check("exercises", exercises);
        check("diagrams", diagrams);
        check("gaps", gaps);
        return issues;
      },
      { expected: "shared parts with unique ids" },
    ),
  )
  .annotate({
    identifier: "LessonShared",
    description:
      "The parts of a lesson that exist once however many languages it " +
      "has: exercises, diagrams and gaps, each with the id of its block. " +
      "Ids are unique across all three.",
  });
export type LessonShared = typeof LessonShared.Type;

/**
 * The stored content of a lesson, format 1: a text per language (`en`, and
 * `de` later) and the shared parts. The lesson's id, slug and version are
 * not part of it.
 */
export const LessonContent = Schema.Struct({
  format: Schema.Literal(1),
  texts: localized(LessonText),
  shared: LessonShared,
}).annotate({
  identifier: "LessonContent",
  description:
    "The stored content of a lesson, format 1: its title and document per " +
    "language, and the exercises, diagrams and gaps that exist once. A " +
    "draft may be unfinished.",
});
export type LessonContent = typeof LessonContent.Type;

/** The content of a new lesson: an English text with no title and no blocks. */
export const emptyLessonContent: LessonContent = {
  format: 1,
  texts: { en: { title: "", document: emptyLessonDocument } },
  shared: { exercises: [], diagrams: [], gaps: [] },
};
