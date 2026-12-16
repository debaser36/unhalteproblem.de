import {
  CourseId,
  CourseOutline,
  CourseSlug,
  CourseVersionNumber,
  DraftVersion,
  LessonContent,
  LessonId,
  LessonSlug,
} from "@unhalteproblem.de/api";
import { type DateTime, Option, Schema } from "effect";
import { Model } from "effect/schema";
import { UserId } from "#domains/users/User";
import { jsonColumn } from "#infrastructure/Columns";

/**
 * Courses (docs/courses/). Editors change a draft: the outline and each
 * lesson are saved on their own, each guarded by a version number.
 * Publishing copies the whole draft into a new, numbered version (see
 * `Publishing.ts`), and learners only ever see the public version.
 */

export { CourseId, CourseSlug, CourseVersionNumber, LessonId, LessonSlug };

const OutlineColumn = jsonColumn(CourseOutline);
const LessonContentColumn = jsonColumn(LessonContent);

/** A course as stored. The slug never changes: it is in URLs and in roles. */
export class CourseRow extends Model.Class<CourseRow>("CourseRow")({
  id: CourseId.pipe(Model.FieldExcept(["update", "jsonUpdate"])),
  slug: CourseSlug.pipe(Model.FieldExcept(["update", "jsonUpdate"])),
  /**
   * The newest version ever published. Kept when the course goes offline:
   * it tells whether the course was ever published (D39), and which number
   * the next version gets.
   */
  latestVersion: Schema.OptionFromNullOr(CourseVersionNumber),
  /** The version learners see; none while the course is offline. */
  publicVersion: Schema.OptionFromNullOr(CourseVersionNumber),
  /** Since when editors can't publish, after an admin unpublished it (D40). */
  lockedAt: Schema.OptionFromNullOr(Schema.DateTimeUtcFromDate),
  createdAt: Schema.DateTimeUtcFromDate.pipe(
    Model.FieldExcept(["update", "jsonUpdate"]),
  ),
  createdBy: Schema.OptionFromNullOr(UserId).pipe(
    Model.FieldExcept(["update", "jsonUpdate"]),
  ),
}) {}

/** The draft of a course's outline. */
export class DraftOutlineRow extends Model.Class<DraftOutlineRow>(
  "DraftOutlineRow",
)({
  courseId: CourseId.pipe(Model.FieldExcept(["update", "jsonUpdate"])),
  outline: OutlineColumn,
  version: DraftVersion,
  updatedAt: Schema.DateTimeUtcFromDate,
  updatedBy: Schema.OptionFromNullOr(UserId),
}) {}

/** The draft of one lesson, with a version of its own. */
export class DraftLessonRow extends Model.Class<DraftLessonRow>(
  "DraftLessonRow",
)({
  id: LessonId.pipe(Model.FieldExcept(["update", "jsonUpdate"])),
  courseId: CourseId.pipe(Model.FieldExcept(["update", "jsonUpdate"])),
  slug: LessonSlug,
  content: LessonContentColumn,
  /** The version the lesson was first published in; it fixes the slug. */
  firstPublishedIn: Schema.OptionFromNullOr(CourseVersionNumber),
  version: DraftVersion,
  createdAt: Schema.DateTimeUtcFromDate.pipe(
    Model.FieldExcept(["update", "jsonUpdate"]),
  ),
  updatedAt: Schema.DateTimeUtcFromDate,
  updatedBy: Schema.OptionFromNullOr(UserId),
}) {}

/**
 * A published outline. It is never edited; only a migration of the format
 * may rewrite it (D53).
 */
export class CourseVersionRow extends Model.Class<CourseVersionRow>(
  "CourseVersionRow",
)({
  courseId: CourseId,
  number: CourseVersionNumber,
  outline: OutlineColumn,
  publishedAt: Schema.DateTimeUtcFromDate,
  publishedBy: Schema.OptionFromNullOr(UserId),
}) {}

/** A lesson of a published version, stored by itself so that one loads alone. */
export class VersionLessonRow extends Model.Class<VersionLessonRow>(
  "VersionLessonRow",
)({
  courseId: CourseId,
  number: CourseVersionNumber,
  lessonId: LessonId,
  slug: LessonSlug,
  content: LessonContentColumn,
}) {}

// Events

export class CourseCreated extends Schema.TaggedClass<
  CourseCreated,
  { readonly brand: unique symbol }
>()("CourseCreated", { course: CourseSlug, by: UserId }) {}

export class OutlineSaved extends Schema.TaggedClass<
  OutlineSaved,
  { readonly brand: unique symbol }
>()("OutlineSaved", {
  course: CourseSlug,
  version: DraftVersion,
  by: UserId,
}) {}

export class LessonSaved extends Schema.TaggedClass<
  LessonSaved,
  { readonly brand: unique symbol }
>()("LessonSaved", {
  course: CourseSlug,
  lessonId: LessonId,
  version: DraftVersion,
  by: UserId,
}) {}

export class LessonDeleted extends Schema.TaggedClass<
  LessonDeleted,
  { readonly brand: unique symbol }
>()("LessonDeleted", { course: CourseSlug, lessonId: LessonId, by: UserId }) {}

export class CoursePublished extends Schema.TaggedClass<
  CoursePublished,
  { readonly brand: unique symbol }
>()("CoursePublished", {
  course: CourseSlug,
  number: CourseVersionNumber,
  by: UserId,
}) {}

export class CourseUnpublished extends Schema.TaggedClass<
  CourseUnpublished,
  { readonly brand: unique symbol }
>()("CourseUnpublished", {
  course: CourseSlug,
  locked: Schema.Boolean,
  by: UserId,
}) {}

export class CourseUnlocked extends Schema.TaggedClass<
  CourseUnlocked,
  { readonly brand: unique symbol }
>()("CourseUnlocked", { course: CourseSlug, by: UserId }) {}

export class CourseDeleted extends Schema.TaggedClass<
  CourseDeleted,
  { readonly brand: unique symbol }
>()("CourseDeleted", { course: CourseSlug, by: UserId }) {}

export type CourseEvent =
  | CourseCreated
  | OutlineSaved
  | LessonSaved
  | LessonDeleted
  | CoursePublished
  | CourseUnpublished
  | CourseUnlocked
  | CourseDeleted;

// Rules

/**
 * Whether an editor who started from `version` may not save over `current`,
 * because somebody saved in between. For the outline and for each lesson.
 */
export const isStale = (
  current: DraftOutlineRow | DraftLessonRow,
  version: DraftVersion,
): boolean => current.version !== version;

/** Whether the lesson may get `slug`: any, until it is first published. */
export const canHaveSlug = (
  lesson: DraftLessonRow,
  slug: LessonSlug,
): boolean => lesson.slug === slug || Option.isNone(lesson.firstPublishedIn);

/**
 * Whether the course's editors may delete it: only if it was never
 * published (D39). Any other course takes a superAdmin.
 */
export const canEditorsDelete = (course: CourseRow): boolean =>
  Option.isNone(course.latestVersion);

/** Whether the course is locked against publishing (D40). */
export const isLocked = (course: CourseRow): boolean =>
  Option.isSome(course.lockedAt);

/** The number the next published version gets. */
export const nextVersion = (course: CourseRow): CourseVersionNumber =>
  Option.match(course.latestVersion, {
    onNone: () => 1,
    onSome: (latest) => latest + 1,
  });

/**
 * The course, taken offline by an admin on their own: locked since `now`
 * (D40), or since it was first locked.
 */
export const takeDown = (course: CourseRow, now: DateTime.Utc): CourseRow =>
  CourseRow.make({
    ...course,
    publicVersion: Option.none(),
    lockedAt: Option.some(Option.getOrElse(course.lockedAt, () => now)),
  });

/** The course, taken offline at its editors' request: not locked (D46). */
export const unpublishOnRequest = (course: CourseRow): CourseRow =>
  CourseRow.make({ ...course, publicVersion: Option.none() });

/** The course, unlocked. It stays offline until it is published again. */
export const unlock = (course: CourseRow): CourseRow =>
  CourseRow.make({ ...course, lockedAt: Option.none() });
