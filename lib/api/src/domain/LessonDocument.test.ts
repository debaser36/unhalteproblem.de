import { assert, describe, it } from "@effect/vitest";
import { Cause, Exit, Schema } from "effect";
import { Document, DocumentLimits } from "./Document.ts";
import * as LessonDocuments from "./LessonDocument.ts";
import {
  emptyLessonDocument,
  LessonDocument,
  LessonDocumentLimits,
  LessonNode,
} from "./LessonDocument.ts";

const id = (n: number) =>
  `3f0c6a8e-2b1d-4c5e-9f7a-${n.toString(16).padStart(12, "0")}`;
const mediaId = "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d";

const p = (...children: ReadonlyArray<unknown>) => ({
  type: "paragraph",
  content: children,
});
const t = (text: string, marks?: ReadonlyArray<unknown>) =>
  marks === undefined ? { type: "text", text } : { type: "text", text, marks };

const video = (n: number, videoId: string | null = id(900)) => ({
  type: "video",
  attrs: { id: id(n), videoId },
});
const diagram = (n: number) => ({ type: "diagram", attrs: { id: id(n) } });
const quiz = (n: number, content?: ReadonlyArray<unknown>) => ({
  type: "quiz",
  attrs: {
    id: id(n),
    optional: false,
    multiple: true,
    choices: [
      { text: "A pointer holds an address", correct: true },
      { text: "A pointer holds a copy of the value", correct: false },
    ],
    explanation: "It holds the address of the variable.",
  },
  ...(content === undefined ? {} : { content }),
});
const answer = (
  n: number,
  spec: unknown,
  content?: ReadonlyArray<unknown>,
) => ({
  type: "answer",
  attrs: { id: id(n), optional: true, answer: spec },
  ...(content === undefined ? {} : { content }),
});
const gaps = (n: number, content?: ReadonlyArray<unknown>) => ({
  type: "gaps",
  attrs: { id: id(n) },
  ...(content === undefined ? {} : { content }),
});
const exercise = (n: number, content?: ReadonlyArray<unknown>) => ({
  type: "exercise",
  attrs: { id: id(n), title: "Point somewhere else", hints: ["Use &"] },
  ...(content === undefined ? {} : { content }),
});

const doc = (...content: ReadonlyArray<unknown>) => ({ type: "doc", content });

// As TipTap's `getJSON()` emits it: only the whitelisted attributes, link
// marks with `target`, `rel` and `class`, no `textAlign`.
const lesson = doc(
  { type: "heading", attrs: { level: 2 }, content: [t("Pointers")] },
  p(
    t("A "),
    t("pointer", [{ type: "bold" }, { type: "italic" }]),
    t(" holds an address, see "),
    t("the C standard", [
      {
        type: "link",
        attrs: {
          href: "https://www.iso.org/",
          target: "_blank",
          rel: "noopener noreferrer",
          class: null,
        },
      },
    ]),
    { type: "hardBreak" },
    t("int *p;", [{ type: "code" }]),
    t(" and ", [{ type: "strike" }]),
  ),
  {
    type: "bulletList",
    content: [{ type: "listItem", content: [p(t("one"))] }],
  },
  { type: "codeBlock", attrs: { language: "c" }, content: [t("int x = 1;")] },
  {
    type: "image",
    attrs: { src: `/api/media/${mediaId}`, alt: "A box", title: null },
  },
  video(1),
  video(2, null),
  diagram(3),
  quiz(4, [p(t("What does a pointer hold?"))]),
  answer(5, { kind: "text", caseSensitive: true, accepted: ["address"] }, [
    p(t("What does `&x` give you?")),
  ]),
  answer(6, { kind: "number", accepted: ["42", "0x2A"] }, [
    p(t("The answer?")),
  ]),
  gaps(7, [p(t("Fill the gap."))]),
  exercise(8, [
    p(t("Make "), t("p", [{ type: "code" }]), t(" point to x.")),
    { type: "orderedList", attrs: { start: 1, type: null }, content: [] },
    { type: "codeBlock", content: [t("int x;")] },
  ]),
);

const decode = Schema.decodeUnknownExit(LessonDocument);
const accepts = (input: unknown) => Exit.isSuccess(decode(input));
const failure = (input: unknown): string => {
  const exit = decode(input);
  assert.isTrue(Exit.isFailure(exit));
  return Exit.isFailure(exit) ? Cause.pretty(exit.cause) : "";
};

/** `levels` blockquotes around a paragraph with one text node. */
const quoted = (levels: number): unknown => {
  let node: unknown = p(t("deep"));
  for (let i = 0; i < levels; i++) {
    node = { type: "blockquote", content: [node] };
  }
  return node;
};

describe("LessonDocument", () => {
  it("accepts a realistic lesson with all six blocks and round-trips it", () => {
    assert.deepStrictEqual<unknown>(decode(lesson), Exit.succeed(lesson));
    const decoded = Schema.decodeUnknownSync(LessonDocument)(lesson);
    assert.deepStrictEqual<unknown>(
      Schema.encodeSync(LessonDocument)(decoded),
      lesson,
    );
  });

  it("accepts the empty document and a document without blocks", () => {
    assert.deepStrictEqual<unknown>(
      decode(emptyLessonDocument),
      Exit.succeed(emptyLessonDocument),
    );
    assert.isTrue(accepts(doc()));
  });

  it("accepts unfinished blocks", () => {
    for (const unfinished of [
      video(1, null),
      // No question, no choices, no correct choice.
      {
        type: "quiz",
        attrs: {
          id: id(1),
          optional: false,
          multiple: false,
          choices: [],
          explanation: "",
        },
      },
      {
        ...quiz(1),
        attrs: {
          ...quiz(1).attrs,
          choices: [{ text: "", correct: false }],
          explanation: "",
        },
        content: [],
      },
      // Two correct choices in a single choice quiz is a publishing problem.
      {
        ...quiz(1),
        attrs: { ...quiz(1).attrs, multiple: false },
      },
      answer(1, { kind: "text", caseSensitive: false, accepted: [] }),
      answer(1, { kind: "number", accepted: [""] }),
      gaps(1),
      {
        type: "exercise",
        attrs: { id: id(1), title: "", hints: [] },
      },
    ]) {
      assert.isTrue(accepts(doc(unfinished)), JSON.stringify(unfinished));
    }
  });

  it("drops unknown attributes and keys, textAlign included", () => {
    const exit = decode(
      doc(
        {
          type: "paragraph",
          attrs: { textAlign: "center", style: "color: red" },
          id: "p1",
          content: [t("x")],
        },
        {
          type: "heading",
          attrs: { level: 1, textAlign: "right" },
          content: [t("x")],
        },
        { type: "gaps", attrs: { id: id(1), code: "int x;", onclick: "x()" } },
      ),
    );
    assert.deepStrictEqual<unknown>(
      exit,
      Exit.succeed(
        doc(
          { type: "paragraph", content: [t("x")] },
          { type: "heading", attrs: { level: 1 }, content: [t("x")] },
          gaps(1),
        ),
      ),
    );
  });

  describe("text styles", () => {
    const marked = (mark: unknown) => doc(p(t("x", [mark])));

    it.each(["bold", "italic", "strike", "code"])(
      "accepts the %s mark",
      (type) => {
        assert.isTrue(accepts(marked({ type })));
      },
    );

    it.each(["underline", "highlight", "subscript", "superscript"])(
      "rejects the %s mark",
      (type) => {
        assert.isFalse(accepts(marked({ type })));
        assert.isFalse(accepts(doc({ type: "hardBreak", marks: [{ type }] })));
      },
    );

    it("rejects an unknown mark", () => {
      assert.isFalse(accepts(marked({ type: "script" })));
    });

    it("rejects underline and highlight inside a block too", () => {
      assert.isFalse(
        accepts(doc(quiz(1, [p(t("x", [{ type: "underline" }]))]))),
      );
    });
  });

  describe("the XSS whitelist of Document", () => {
    const link = (href: unknown) =>
      doc(p(t("x", [{ type: "link", attrs: { href } }])));

    it.each([
      ["a javascript: link", link("javascript:alert(1)")],
      ["a java\\nscript: link", link(" java\nscript:alert(1)")],
      ["a data: link", link("data:text/html,<script>alert(1)</script>")],
      ["a protocol-relative link", link("//evil.example")],
      ["a backslash link", link("/\\evil.example")],
      ["an empty link", link("")],
      [
        "a link with a class",
        doc(p(t("x", [{ type: "link", attrs: { href: "/", class: "btn" } }]))),
      ],
      [
        "an external image",
        doc({ type: "image", attrs: { src: "https://evil.example/x.gif" } }),
      ],
      [
        "an image path that is not a media id",
        doc({ type: "image", attrs: { src: "/api/media/../admin" } }),
      ],
      [
        "an unknown node type",
        doc({ type: "iframe", attrs: { src: "https://evil.example" } }),
      ],
      ["a script node", doc({ type: "script", content: [t("alert(1)")] })],
      ["a nested doc", doc({ type: "doc", content: [] })],
      [
        "a text node with content",
        doc(p({ type: "text", text: "x", content: [t("y")] })),
      ],
      ["a hard break with content", doc(p({ type: "hardBreak", content: [] }))],
      [
        "a horizontal rule with content",
        doc({ type: "horizontalRule", content: [] }),
      ],
      [
        "an image with content",
        doc({
          type: "image",
          attrs: { src: `/api/media/${mediaId}` },
          content: [],
        }),
      ],
      ["an empty text node", doc(p(t("")))],
      ["text with NUL", doc(p(t("a\u0000b")))],
      ["text with an unpaired surrogate", doc(p(t("a\ud800b")))],
      ["a heading of level 5", doc({ type: "heading", attrs: { level: 5 } })],
      ["a heading without attrs", doc({ type: "heading" })],
      ["a task item without checked", doc({ type: "taskItem" })],
      ["a root that is not a doc", { type: "paragraph", content: [] }],
      ["a doc without content", { type: "doc" }],
    ])("rejects %s", (_, input) => {
      assert.isFalse(accepts(input));
    });

    it("applies the same rules inside the content of a block", () => {
      for (const bad of [
        p(t("x", [{ type: "link", attrs: { href: "javascript:alert(1)" } }])),
        { type: "image", attrs: { src: "https://evil.example/x.gif" } },
        { type: "iframe" },
        p(t("a\u0000")),
      ]) {
        assert.isFalse(accepts(doc(quiz(1, [bad]))), JSON.stringify(bad));
        assert.isFalse(accepts(doc(exercise(1, [bad]))), JSON.stringify(bad));
      }
    });

    it("rejects NUL and unpaired surrogates in the settings of blocks", () => {
      assert.isFalse(
        accepts(
          doc({
            ...quiz(1),
            attrs: { ...quiz(1).attrs, explanation: "a\u0000" },
          }),
        ),
      );
      assert.isFalse(
        accepts(
          doc({
            ...quiz(1),
            attrs: {
              ...quiz(1).attrs,
              choices: [{ text: "\udc00", correct: true }],
            },
          }),
        ),
      );
      assert.isFalse(
        accepts(doc(answer(1, { kind: "number", accepted: ["4\u00002"] }))),
      );
      assert.isFalse(
        accepts(
          doc({
            type: "exercise",
            attrs: { id: id(1), title: "a\u0000", hints: [] },
          }),
        ),
      );
      assert.isFalse(
        accepts(
          doc({
            type: "exercise",
            attrs: { id: id(1), title: "", hints: ["\ud800"] },
          }),
        ),
      );
    });
  });

  describe("blocks", () => {
    const blocks = [
      ["video", video(1)],
      ["diagram", diagram(1)],
      ["quiz", quiz(1)],
      ["answer", answer(1, { kind: "number", accepted: [] })],
      ["gaps", gaps(1)],
      ["exercise", exercise(1)],
    ] as const;

    it.each(blocks)("accepts a %s block directly in the doc", (_, block) => {
      assert.deepStrictEqual<unknown>(
        decode(doc(block)),
        Exit.succeed(doc(block)),
      );
    });

    it.each(blocks)("refuses to nest a %s block", (_, block) => {
      for (const container of [
        (child: unknown) => ({ type: "blockquote", content: [child] }),
        (child: unknown) => ({
          type: "bulletList",
          content: [{ type: "listItem", content: [child] }],
        }),
        (child: unknown) => ({
          type: "orderedList",
          content: [{ type: "listItem", content: [child] }],
        }),
        (child: unknown) => ({
          type: "taskList",
          content: [
            { type: "taskItem", attrs: { checked: false }, content: [child] },
          ],
        }),
        (child: unknown) => ({ type: "paragraph", content: [child] }),
        (child: unknown) => ({
          type: "heading",
          attrs: { level: 1 },
          content: [child],
        }),
        (child: unknown) => ({ type: "codeBlock", content: [child] }),
        // Not even a block in a block.
        (child: unknown) => quiz(50, [child]),
        (child: unknown) => exercise(50, [child]),
        (child: unknown) => gaps(50, [child]),
        (child: unknown) =>
          answer(50, { kind: "number", accepted: [] }, [child]),
      ]) {
        assert.isFalse(
          accepts(doc(container(block))),
          JSON.stringify(container(block)),
        );
      }
    });

    it("keeps blocks out of Document", () => {
      for (const [, block] of blocks) {
        assert.isFalse(
          Exit.isSuccess(Schema.decodeUnknownExit(Document)(doc(block))),
        );
        // Nor does the shared text node accept them.
        assert.isFalse(
          Exit.isSuccess(Schema.decodeUnknownExit(LessonNode)(block)),
        );
      }
    });

    it.each([
      ["a video", { ...video(1), content: [] }],
      ["a diagram", { ...diagram(1), content: [] }],
    ])("rejects content on %s", (_, block) => {
      assert.isFalse(accepts(doc(block)));
    });

    it("requires a block id that is a UUID", () => {
      for (const [, block] of blocks) {
        assert.isFalse(
          accepts(doc({ ...block, attrs: { ...block.attrs, id: undefined } })),
        );
        assert.isFalse(
          accepts(doc({ ...block, attrs: { ...block.attrs, id: "q1" } })),
        );
        assert.isFalse(accepts(doc({ ...block, attrs: undefined })));
      }
    });

    it("requires ids that are unique in the document", () => {
      assert.isTrue(accepts(doc(video(1), quiz(2), gaps(3))));
      assert.include(
        failure(doc(video(1), quiz(2), gaps(1))),
        '["content"][2]["attrs"]["id"]',
      );
      // Also with different kinds, and in another case.
      assert.isFalse(accepts(doc(video(1), diagram(1))));
      assert.isFalse(
        accepts(
          doc(video(1), { ...diagram(1), attrs: { id: id(1).toUpperCase() } }),
        ),
      );
      // Text nodes need none.
      assert.isTrue(accepts(doc(p(t("a")), p(t("a")), video(1), p(t("a")))));
    });

    it("requires videoId to be a UUID or null", () => {
      assert.isTrue(accepts(doc(video(1, null))));
      assert.isFalse(accepts(doc(video(1, "intro.mp4"))));
      assert.isFalse(accepts(doc({ type: "video", attrs: { id: id(1) } })));
    });

    it("takes the question or task as text nodes", () => {
      for (const make of [
        (c: ReadonlyArray<unknown>) => quiz(1, c),
        (c: ReadonlyArray<unknown>) =>
          answer(1, { kind: "number", accepted: [] }, c),
        (c: ReadonlyArray<unknown>) => gaps(1, c),
        (c: ReadonlyArray<unknown>) => exercise(1, c),
      ]) {
        const rich = [
          p(t("Use "), t("p", [{ type: "code" }]), { type: "hardBreak" }),
          { type: "heading", attrs: { level: 3 }, content: [t("Hint")] },
          {
            type: "bulletList",
            content: [{ type: "listItem", content: [p(t("x"))] }],
          },
          {
            type: "codeBlock",
            attrs: { language: "c" },
            content: [t("int x;")],
          },
          { type: "image", attrs: { src: `/api/media/${mediaId}` } },
        ];
        assert.deepStrictEqual<unknown>(
          decode(doc(make(rich))),
          Exit.succeed(doc(make(rich))),
        );
        assert.isTrue(accepts(doc(make([]))));
        assert.isTrue(accepts(doc(make([t("inline text")]))));
      }
    });
  });

  describe("quiz", () => {
    const withAttrs = (attrs: object) =>
      doc({ ...quiz(1), attrs: { ...quiz(1).attrs, ...attrs } });

    it.each([
      ["no optional", { optional: undefined }],
      ["no multiple", { multiple: undefined }],
      ["no choices", { choices: undefined }],
      ["no explanation", { explanation: undefined }],
      ["a choice without correct", { choices: [{ text: "a" }] }],
      [
        "a choice with a number as text",
        { choices: [{ text: 1, correct: true }] },
      ],
      [
        "a too long choice",
        {
          choices: [
            {
              text: "x".repeat(LessonDocumentLimits.choiceMaxLength + 1),
              correct: true,
            },
          ],
        },
      ],
      [
        "too many choices",
        {
          choices: Array.from(
            { length: LessonDocumentLimits.maxChoices + 1 },
            () => ({
              text: "a",
              correct: false,
            }),
          ),
        },
      ],
      [
        "a too long explanation",
        {
          explanation: "x".repeat(
            LessonDocumentLimits.explanationMaxLength + 1,
          ),
        },
      ],
    ])("rejects %s", (_, attrs) => {
      assert.isFalse(accepts(withAttrs(attrs)));
    });

    it("accepts the maximum number of choices and the longest texts", () => {
      assert.isTrue(
        accepts(
          withAttrs({
            choices: Array.from(
              { length: LessonDocumentLimits.maxChoices },
              () => ({
                text: "x".repeat(LessonDocumentLimits.choiceMaxLength),
                correct: false,
              }),
            ),
            explanation: "x".repeat(LessonDocumentLimits.explanationMaxLength),
          }),
        ),
      );
    });
  });

  describe("answer", () => {
    const withAnswer = (spec: unknown) => doc(answer(1, spec));

    it("accepts text and number answers", () => {
      for (const spec of [
        {
          kind: "text",
          caseSensitive: true,
          accepted: ["address", "an address"],
        },
        { kind: "text", caseSensitive: false, accepted: [] },
        { kind: "number", accepted: ["42", "0x2A", "-7"] },
      ]) {
        assert.deepStrictEqual<unknown>(
          decode(withAnswer(spec)),
          Exit.succeed(withAnswer(spec)),
        );
      }
    });

    it.each([
      ["an unknown kind", { kind: "regex", accepted: [] }],
      ["no kind", { accepted: [] }],
      ["text without caseSensitive", { kind: "text", accepted: [] }],
      ["no accepted answers key", { kind: "number" }],
      ["numbers as accepted answers", { kind: "number", accepted: [42] }],
      [
        "a too long accepted answer",
        {
          kind: "text",
          caseSensitive: true,
          accepted: ["x".repeat(LessonDocumentLimits.acceptedMaxLength + 1)],
        },
      ],
      [
        "too many accepted answers",
        {
          kind: "number",
          accepted: Array.from(
            { length: LessonDocumentLimits.maxAccepted + 1 },
            () => "1",
          ),
        },
      ],
    ])("rejects %s", (_, spec) => {
      assert.isFalse(accepts(withAnswer(spec)));
    });

    it("drops caseSensitive from a number answer", () => {
      assert.deepStrictEqual<unknown>(
        decode(
          withAnswer({ kind: "number", caseSensitive: true, accepted: [] }),
        ),
        Exit.succeed(withAnswer({ kind: "number", accepted: [] })),
      );
    });
  });

  describe("exercise", () => {
    const withAttrs = (attrs: object) =>
      doc({
        type: "exercise",
        attrs: { id: id(1), title: "T", hints: [], ...attrs },
      });

    it.each([
      ["no title", { title: undefined }],
      ["no hints", { hints: undefined }],
      [
        "a too long title",
        { title: "x".repeat(LessonDocumentLimits.exerciseTitleMaxLength + 1) },
      ],
      ["a hint that is not a string", { hints: [1] }],
      [
        "a too long hint",
        { hints: ["x".repeat(LessonDocumentLimits.hintMaxLength + 1)] },
      ],
      [
        "too many hints",
        {
          hints: Array.from(
            { length: LessonDocumentLimits.maxHints + 1 },
            () => "h",
          ),
        },
      ],
    ])("rejects %s", (_, attrs) => {
      assert.isFalse(accepts(withAttrs(attrs)));
    });

    it("keeps its files and checks out of the document", () => {
      assert.deepStrictEqual<unknown>(
        decode(withAttrs({ files: [], checks: [], optional: true })),
        Exit.succeed(withAttrs({})),
      );
    });
  });

  describe("limits", () => {
    it("bounds the depth, counting the levels inside blocks", () => {
      // Without a block: blockquotes, a paragraph and a text.
      const top = (levels: number) => doc(quoted(levels));
      assert.isTrue(accepts(top(LessonDocumentLimits.maxDepth - 2)));
      assert.include(
        failure(top(LessonDocumentLimits.maxDepth - 1)),
        "levels deep",
      );
      // In a quiz: the block is level 1, so one level less is left.
      const inQuiz = (levels: number) => doc(quiz(1, [quoted(levels)]));
      assert.isTrue(accepts(inQuiz(LessonDocumentLimits.maxDepth - 3)));
      assert.include(
        failure(inQuiz(LessonDocumentLimits.maxDepth - 2)),
        "levels deep",
      );
      assert.isFalse(
        accepts(doc(exercise(1, [quoted(LessonDocumentLimits.maxDepth - 2)]))),
      );
    });

    it("bounds the number of nodes, counting the nodes inside blocks", () => {
      const paragraphs = (count: number) =>
        Array.from({ length: count }, () => ({ type: "paragraph" }));
      // `maxNodes` at the top level is fine, one more is not.
      assert.isTrue(accepts(doc(...paragraphs(LessonDocumentLimits.maxNodes))));
      assert.include(
        failure(doc(...paragraphs(LessonDocumentLimits.maxNodes + 1))),
        "nodes",
      );
      // The quiz itself is a node, and so is everything in it.
      assert.isTrue(
        accepts(doc(quiz(1, paragraphs(LessonDocumentLimits.maxNodes - 1)))),
      );
      assert.include(
        failure(doc(quiz(1, paragraphs(LessonDocumentLimits.maxNodes)))),
        "nodes",
      );
      // Spread over several blocks.
      const half = LessonDocumentLimits.maxNodes / 2;
      assert.isFalse(
        accepts(doc(quiz(1, paragraphs(half)), exercise(2, paragraphs(half)))),
      );
    });

    it("bounds the length of text", () => {
      const long = (length: number) => doc(p(t("x".repeat(length))));
      assert.isTrue(accepts(long(LessonDocumentLimits.maxTextLength)));
      assert.isFalse(accepts(long(LessonDocumentLimits.maxTextLength + 1)));
      assert.strictEqual(
        LessonDocumentLimits.maxTextLength,
        DocumentLimits.maxTextLength,
      );
    });
  });

  describe("JSON Schema", () => {
    it("is recursive and lists the blocks, the nodes and the marks of a lesson", () => {
      const { schema, definitions } =
        Schema.toJsonSchemaDocument(LessonDocument);
      assert.deepStrictEqual<unknown>(schema, {
        $ref: "#/$defs/LessonDocument",
      });
      assert.containsAllKeys(definitions, [
        "LessonDocument",
        "LessonRootNode",
        "LessonNode",
        "LessonChildren",
        "LessonParagraphNode",
        "LessonTextNode",
        "LessonMark",
        "LessonSimpleMark",
        "VideoBlock",
        "DiagramBlock",
        "QuizBlock",
        "AnswerBlock",
        "GapsBlock",
        "ExerciseBlock",
        "SafeHref",
        "MediaUrl",
      ]);
      const paragraph = definitions["LessonParagraphNode"] as {
        readonly properties: Record<string, unknown>;
      };
      assert.deepStrictEqual<unknown>(paragraph.properties["content"], {
        $ref: "#/$defs/LessonChildren",
      });
      assert.deepStrictEqual<unknown>(definitions["LessonChildren"], {
        type: "array",
        items: { $ref: "#/$defs/LessonNode" },
        description: "The text nodes inside a node or block of a lesson.",
      });
    });

    it("does not define the same name as Document", () => {
      const lessonNames = Object.keys(
        Schema.toJsonSchemaDocument(LessonDocument).definitions,
      );
      const documentNames = new Set(
        Object.keys(Schema.toJsonSchemaDocument(Document).definitions),
      );
      // The links and images are the same schemas, and may be shared.
      const shared = ["SafeHref", "LinkMark", "MediaUrl"];
      assert.deepStrictEqual<unknown>(
        lessonNames.filter(
          (name) => documentNames.has(name) && !shared.includes(name),
        ),
        [],
      );
    });

    it("exists for every exported schema, without synthetic names", () => {
      const schemas = Object.entries(LessonDocuments).filter(([, value]) =>
        Schema.isSchema(value),
      );
      assert.isAtLeast(schemas.length, 15);
      for (const [name, schema] of schemas) {
        const { definitions } = Schema.toJsonSchemaDocument(
          schema as Schema.Top,
        );
        assert.deepStrictEqual<unknown>(
          Object.keys(definitions).filter((key) => /_\d*$/u.test(key)),
          [],
          name,
        );
      }
    });
  });
});
