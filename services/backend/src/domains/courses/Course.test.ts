import { assert, describe, it } from "@effect/vitest";
import { Option, Schema } from "effect";
import { course, editor, lesson, outlineRow, t0, t1 } from "#testing/Courses";
import {
  canEditorsDelete,
  canHaveSlug,
  CourseRow,
  DraftLessonRow,
  DraftOutlineRow,
  isLocked,
  isStale,
  nextVersion,
  takeDown,
  unlock,
  unpublishOnRequest,
} from "./Course.ts";

const published = CourseRow.make({
  ...course,
  latestVersion: Option.some(5),
  publicVersion: Option.some(5),
});

describe("saving", () => {
  it("is stale unless it started from the current version", () => {
    assert.isFalse(isStale(lesson, 7));
    assert.isTrue(isStale(lesson, 6));
    assert.isTrue(isStale(lesson, 8));
    assert.isFalse(isStale(outlineRow, 4));
    assert.isTrue(isStale(outlineRow, 3));
  });

  it("changes a lesson's slug only until it is first published", () => {
    assert.isTrue(canHaveSlug(lesson, "addresses"));
    const fixed = DraftLessonRow.make({
      ...lesson,
      firstPublishedIn: Option.some(1),
    });
    assert.isFalse(canHaveSlug(fixed, "addresses"));
    assert.isTrue(canHaveSlug(fixed, "pointers"));
  });
});

describe("deleting", () => {
  it("is for editors only while the course was never published", () => {
    assert.isTrue(canEditorsDelete(course));
    assert.isFalse(canEditorsDelete(published));
    // Offline again is still published once (D39).
    assert.isFalse(canEditorsDelete(takeDown(published, t0)));
    assert.isFalse(canEditorsDelete(unpublishOnRequest(published)));
  });
});

describe("versions", () => {
  it("start at 1 and go on from the newest, also while offline", () => {
    assert.strictEqual(nextVersion(course), 1);
    assert.strictEqual(nextVersion(published), 6);
    assert.strictEqual(nextVersion(takeDown(published, t0)), 6);
  });
});

describe("unpublishing", () => {
  it("locks when an admin takes the course down (D40)", () => {
    const down = takeDown(published, t0);
    assert.deepStrictEqual(down.publicVersion, Option.none());
    assert.deepStrictEqual(down.lockedAt, Option.some(t0));
    assert.deepStrictEqual(takeDown(down, t1).lockedAt, Option.some(t0));
  });

  it("does not lock when the editors asked for it (D46)", () => {
    const offline = unpublishOnRequest(published);
    assert.deepStrictEqual(offline.publicVersion, Option.none());
    assert.isFalse(isLocked(offline));
  });

  it("stays offline when unlocked", () => {
    const unlocked = unlock(takeDown(published, t0));
    assert.isFalse(isLocked(unlocked));
    assert.deepStrictEqual(unlocked.publicVersion, Option.none());
  });
});

describe("rows", () => {
  it("write the content as JSON text and read it back parsed", () => {
    const written = Schema.encodeSync(DraftLessonRow.insert)(
      DraftLessonRow.insert.make({ ...lesson }),
    );
    assert.strictEqual(typeof written.content, "string");
    const read = Schema.decodeSync(DraftLessonRow)({
      ...written,
      content: JSON.parse(written.content),
    });
    assert.deepStrictEqual(read.content, lesson.content);
    assert.deepStrictEqual(read.updatedBy, Option.some(editor));
  });

  it("write the outline the same way", () => {
    const written = Schema.encodeSync(DraftOutlineRow.insert)(
      DraftOutlineRow.insert.make({ ...outlineRow }),
    );
    assert.deepStrictEqual(JSON.parse(written.outline), outlineRow.outline);
  });

  it("never update what can't change", () => {
    assert.notProperty(CourseRow.update.fields, "slug");
    assert.notProperty(DraftLessonRow.update.fields, "courseId");
    assert.notProperty(DraftOutlineRow.update.fields, "courseId");
  });
});
