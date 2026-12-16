import {
  BlockId,
  CourseId,
  type CourseOutline,
  CoursePartId,
  LessonId,
  type LessonBlock,
  type LessonContent,
  type LessonText,
  VideoId,
} from "@unhalteproblem.de/api";
import { DateTime, Option } from "effect";
import { UserId } from "#domains/users/User";
import {
  CourseRow,
  DraftLessonRow,
  DraftOutlineRow,
} from "#domains/courses/Course";

// A course that can be published: one lesson with every kind of block.

export const t0 = DateTime.makeUnsafe("2026-01-01T00:00:00Z");
export const t1 = DateTime.makeUnsafe("2026-02-01T00:00:00Z");
export const editor = UserId.make("8f3c2a4e-5b6d-4e7f-8a9b-0c1d2e3f4a5b");
export const lessonId = LessonId.make("aaaaaaaa-0000-4000-8000-000000000001");
export const otherLessonId = LessonId.make(
  "aaaaaaaa-0000-4000-8000-000000000002",
);
export const partId = CoursePartId.make("bbbbbbbb-0000-4000-8000-000000000001");
const block = (n: number) =>
  BlockId.make(`cccccccc-0000-4000-8000-00000000000${n}`);
export const ids = {
  video: block(1),
  diagram: block(2),
  quiz: block(3),
  answer: block(4),
  gaps: block(5),
  exercise: block(6),
  deleted: block(7),
};

const says = (text: string) => [
  { type: "paragraph" as const, content: [{ type: "text" as const, text }] },
];

export const blocks = {
  video: {
    type: "video",
    attrs: {
      id: ids.video,
      videoId: VideoId.make("dddddddd-0000-4000-8000-000000000001"),
    },
  },
  diagram: { type: "diagram", attrs: { id: ids.diagram } },
  quiz: {
    type: "quiz",
    attrs: {
      id: ids.quiz,
      optional: false,
      multiple: false,
      choices: [
        { text: "An address", correct: true },
        { text: "A file", correct: false },
      ],
      explanation: "",
    },
    content: says("What does a pointer hold?"),
  },
  answer: {
    type: "answer",
    attrs: {
      id: ids.answer,
      optional: false,
      answer: { kind: "number", accepted: ["42", "0x2A"] },
    },
    content: says("What is x?"),
  },
  gaps: {
    type: "gaps",
    attrs: { id: ids.gaps },
    content: says("Take the address of x."),
  },
  exercise: {
    type: "exercise",
    attrs: { id: ids.exercise, title: "Point at x", hints: ["Use &"] },
    content: says("Make p point at x."),
  },
} as const satisfies { [T in LessonBlock["type"]]: LessonBlock };

export const english: LessonText = {
  title: "Pointers",
  document: {
    type: "doc",
    content: [...says("Pointers hold addresses."), ...Object.values(blocks)],
  },
};

export const content: LessonContent = {
  format: 1,
  texts: { en: english },
  shared: {
    exercises: [
      {
        id: ids.exercise,
        optional: false,
        sanitizer: true,
        files: [
          {
            name: "main.c",
            parts: [
              { locked: true, code: "int main(void) { int x = 42; " },
              { locked: false, starter: "", solution: "int *p = &x;" },
              { locked: true, code: " }" },
            ],
          },
        ],
        checks: [
          {
            kind: "memory",
            at: null,
            expect: [{ name: "p", value: { kind: "pointsTo", target: "x" } }],
            changes: [],
            forbid: [],
          },
        ],
      },
    ],
    diagrams: [{ id: ids.diagram, code: "int main(void) {}", view: "boxes" }],
    gaps: [
      {
        id: ids.gaps,
        optional: false,
        code: [
          { kind: "code", text: "int *p = " },
          { kind: "gap", accepted: ["&x"] },
        ],
      },
    ],
  },
};

export const outline: CourseOutline = {
  languages: ["en"],
  programmingLanguage: "c",
  title: { en: "C" },
  description: { en: "C, starting with memory." },
  parts: [{ id: partId, title: { en: "Memory" }, lessons: [lessonId] }],
};

const courseId = CourseId.make("eeeeeeee-0000-4000-8000-000000000001");

export const course = CourseRow.make({
  id: courseId,
  slug: "c",
  latestVersion: Option.none(),
  publicVersion: Option.none(),
  lockedAt: Option.none(),
  createdAt: t0,
  createdBy: Option.some(editor),
});

export const outlineRow = DraftOutlineRow.make({
  courseId,
  outline,
  version: 4,
  updatedAt: t0,
  updatedBy: Option.some(editor),
});

export const lesson = DraftLessonRow.make({
  id: lessonId,
  courseId,
  slug: "pointers",
  content,
  firstPublishedIn: Option.none(),
  version: 7,
  createdAt: t0,
  updatedAt: t0,
  updatedBy: Option.some(editor),
});
