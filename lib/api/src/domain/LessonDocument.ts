/**
 * The text of a lesson in one language: a TipTap (ProseMirror) document like
 * `Document`, plus the course blocks `video`, `diagram`, `quiz`, `answer`,
 * `gaps` and `exercise`.
 *
 * It shares the text nodes, the XSS whitelist and its properties with
 * `Document` (see there): unknown node types and marks fail decoding,
 * unknown attributes are dropped, links are a `SafeHref`, images a
 * `MediaUrl`, leaves never have `content`, and the tree is bounded
 * (`LessonDocumentLimits`, counting the nodes inside blocks as well). The
 * course blocks are not part of `Document`: a blog post can never contain
 * an exercise.
 *
 * Differences to `Document`:
 *
 * - Fewer text styles (D38): no underline, highlight, subscript or
 *   superscript mark (they fail decoding) and no `textAlign` (dropped, like
 *   any unknown attribute).
 * - **Blocks are direct children of the `doc` only**, never inside a list,
 *   a quote or another block. Every block has an `id` (`attrs.id`), unique
 *   within the document.
 * - A block's `content` is its question or task, as ordinary text nodes
 *   (but never blocks). The rest of its settings are `attrs`, which hold
 *   plain strings, not rich text.
 *
 * Like the other course schemas it describes what may be saved as a draft:
 * unfinished content is accepted (a quiz without a correct choice, a video
 * not chosen yet, an empty question). Whether a lesson may be published is
 * decided later.
 */
import { BlockId, VideoId } from "#domain/Course";
import {
  DocumentLimits,
  type HeadingNode,
  type HorizontalRuleNode,
  type ImageNode,
  LinkMark,
  noContent,
  type OrderedListNode,
  type CodeBlockNode,
  type TaskItemNode,
  textNodes,
  withinLimits,
} from "#domain/Document";
import { jsonString } from "#domain/Text";
import { duplicateIndexes, uuidKey } from "#domain/Unique";
import { Schema } from "effect";

/** Bounds of a `LessonDocument`, and of the settings of its blocks. */
export const LessonDocumentLimits = {
  /** Deepest nesting of nodes below the `doc` (its blocks are level 1). */
  maxDepth: 24,
  /** Most nodes below the `doc`, at all levels together, blocks included. */
  maxNodes: 10000,
  /**
   * Longest `text` of one text node: that of `DocumentLimits`, because the
   * text nodes are shared with `Document`. So are the longest link
   * (`maxHrefLength`) and image text (`maxImageTextLength`).
   */
  maxTextLength: DocumentLimits.maxTextLength,
  /** Most choices of a quiz. */
  maxChoices: 12,
  /** Longest text of a quiz choice. */
  choiceMaxLength: 500,
  /** Longest explanation of a quiz. */
  explanationMaxLength: 5000,
  /** Most accepted answers of a typed answer. */
  maxAccepted: 20,
  /** Longest accepted answer. */
  acceptedMaxLength: 200,
  /** Longest title of an exercise. */
  exerciseTitleMaxLength: 120,
  /** Most hints of an exercise. */
  maxHints: 10,
  /** Longest hint. */
  hintMaxLength: 1000,
} as const;

// ---------------------------------------------------------------------------
// Marks and text nodes

/** The marks without attributes: the ones Markdown has (D38). */
const LessonSimpleMark = Schema.Struct({
  type: Schema.Literals(["bold", "italic", "strike", "code"]),
}).annotate({
  identifier: "LessonSimpleMark",
  description: "A text mark without attributes in a lesson.",
});

/** A text mark of a lesson: bold, italic, strike, code or link. */
export const LessonMark = Schema.Union([LessonSimpleMark, LinkMark]).annotate({
  identifier: "LessonMark",
  description: "A text mark of a lesson: bold, italic, strike, code or link.",
});
export type LessonMark = typeof LessonMark.Type;

type Children = ReadonlyArray<LessonNode>;

interface Container<Type extends string> {
  readonly type: Type;
  readonly content?: Children;
}

/** Any node of a lesson's text, which is any node but a block. */
export type LessonNode =
  | Container<"paragraph">
  | (Container<"heading"> & {
      readonly attrs: Pick<HeadingNode["attrs"], "level">;
    })
  | Container<"blockquote">
  | Container<"bulletList">
  | (Container<"orderedList"> & { readonly attrs?: OrderedListNode["attrs"] })
  | Container<"listItem">
  | Container<"taskList">
  | (Container<"taskItem"> & { readonly attrs: TaskItemNode["attrs"] })
  | (Container<"codeBlock"> & { readonly attrs?: CodeBlockNode["attrs"] })
  | HorizontalRuleNode
  | {
      readonly type: "hardBreak";
      readonly marks?: ReadonlyArray<LessonMark>;
      readonly content?: never;
    }
  | ImageNode
  | {
      readonly type: "text";
      readonly text: string;
      readonly marks?: ReadonlyArray<LessonMark>;
      readonly content?: never;
    };

// The array has an identifier of its own. Without one, JSON Schema generation
// (effect 4.0.5) gives it a synthetic name (`Arrays_`): the document lists
// the node types itself, next to the blocks, so a cycle (a node's content
// holds nodes) is entered at a node type and closes at this array.
const content = Schema.optionalKey(
  Schema.Array(
    Schema.suspend((): Schema.Codec<LessonNode> => LessonNode),
  ).annotate({
    identifier: "LessonChildren",
    description: "The text nodes inside a node or block of a lesson.",
  }),
);

const lessonTextNodes = textNodes({
  identifierPrefix: "Lesson",
  content,
  marks: Schema.optionalKey(Schema.Array(LessonMark)),
  // No `textAlign`: a paragraph has no attributes.
  paragraph: {},
  heading: {
    attrs: Schema.Struct({ level: Schema.Literals([1, 2, 3, 4]) }),
  },
});

/**
 * A node of a lesson's text below the `doc`, in a block or beside one: the
 * node types of `Document` without underline, highlight, subscript,
 * superscript and `textAlign`, and never a block.
 */
export const LessonNode: Schema.Codec<LessonNode> = Schema.Union(
  lessonTextNodes,
).annotate({
  identifier: "LessonNode",
  description:
    "A node of a lesson's text: the text nodes of a blog post's document " +
    "without underline, highlight, subscript, superscript and text " +
    "alignment. Leaves have no `content`.",
});

// ---------------------------------------------------------------------------
// Blocks

const AcceptedAnswers = Schema.Array(
  jsonString(LessonDocumentLimits.acceptedMaxLength),
).check(Schema.isMaxLength(LessonDocumentLimits.maxAccepted));

/** A video block: a registered video, not chosen yet while `null`. */
export const VideoBlock = Schema.Struct({
  type: Schema.Literal("video"),
  attrs: Schema.Struct({ id: BlockId, videoId: Schema.NullOr(VideoId) }),
  content: noContent,
}).annotate({
  identifier: "VideoBlock",
  description:
    "A self-hosted video, by the id of a registered video (`null` until " +
    "one is chosen).",
});
export type VideoBlock = typeof VideoBlock.Type;

/** A diagram block: its code and view are stored once, by this id. */
export const DiagramBlock = Schema.Struct({
  type: Schema.Literal("diagram"),
  attrs: Schema.Struct({ id: BlockId }),
  content: noContent,
}).annotate({
  identifier: "DiagramBlock",
  description:
    "A memory diagram; its code and view are in the lesson's shared " +
    "diagrams, by the same id.",
});
export type DiagramBlock = typeof DiagramBlock.Type;

/** A choice of a quiz. */
export const QuizChoice = Schema.Struct({
  text: jsonString(LessonDocumentLimits.choiceMaxLength),
  correct: Schema.Boolean,
}).annotate({
  identifier: "QuizChoice",
  description: "A choice of a quiz, and whether it is correct.",
});
export type QuizChoice = typeof QuizChoice.Type;

/** A quiz block; its `content` is the question. */
export const QuizBlock = Schema.Struct({
  type: Schema.Literal("quiz"),
  attrs: Schema.Struct({
    id: BlockId,
    /** Not needed to complete the lesson. */
    optional: Schema.Boolean,
    /** More than one choice may be selected. */
    multiple: Schema.Boolean,
    choices: Schema.Array(QuizChoice).check(
      Schema.isMaxLength(LessonDocumentLimits.maxChoices),
    ),
    explanation: jsonString(LessonDocumentLimits.explanationMaxLength),
  }),
  content,
}).annotate({
  identifier: "QuizBlock",
  description:
    "A single or multiple choice question with an explanation. Its " +
    "`content` is the question.",
});
export type QuizBlock = typeof QuizBlock.Type;

/** What a typed answer accepts, as text. */
export const TextAnswer = Schema.Struct({
  kind: Schema.Literal("text"),
  caseSensitive: Schema.Boolean,
  accepted: AcceptedAnswers,
}).annotate({
  identifier: "TextAnswer",
  description:
    "Typed text, compared without extra spaces at the start, at the end " +
    "and between words; upper and lower case matter if `caseSensitive`.",
});
export type TextAnswer = typeof TextAnswer.Type;

/** What a typed answer accepts, as a number. */
export const NumberAnswer = Schema.Struct({
  kind: Schema.Literal("number"),
  accepted: AcceptedAnswers,
}).annotate({
  identifier: "NumberAnswer",
  description:
    "A typed number, compared by value (`42` and `0x2A` are the same). " +
    "Numbers are strings.",
});
export type NumberAnswer = typeof NumberAnswer.Type;

/** What a typed answer accepts: text or a number. */
export const TypedAnswer = Schema.Union([TextAnswer, NumberAnswer]).annotate({
  identifier: "TypedAnswer",
  description: "What a typed answer accepts: `text` or a `number`.",
});
export type TypedAnswer = typeof TypedAnswer.Type;

/** A typed answer block; its `content` is the question. */
export const AnswerBlock = Schema.Struct({
  type: Schema.Literal("answer"),
  attrs: Schema.Struct({
    id: BlockId,
    /** Not needed to complete the lesson. */
    optional: Schema.Boolean,
    answer: TypedAnswer,
  }),
  content,
}).annotate({
  identifier: "AnswerBlock",
  description:
    "A question answered by typing text or a number, with a list of " +
    "accepted answers. Its `content` is the question.",
});
export type AnswerBlock = typeof AnswerBlock.Type;

/** A gaps block; its `content` is the task. */
export const GapsBlock = Schema.Struct({
  type: Schema.Literal("gaps"),
  attrs: Schema.Struct({ id: BlockId }),
  content,
}).annotate({
  identifier: "GapsBlock",
  description:
    "Code with blanks; the code, its accepted answers and its settings are " +
    "in the lesson's shared gaps, by the same id. Its `content` is the task.",
});
export type GapsBlock = typeof GapsBlock.Type;

/** An exercise block; its `content` is the task. */
export const ExerciseBlock = Schema.Struct({
  type: Schema.Literal("exercise"),
  attrs: Schema.Struct({
    id: BlockId,
    title: jsonString(LessonDocumentLimits.exerciseTitleMaxLength),
    /** Shown one by one. */
    hints: Schema.Array(jsonString(LessonDocumentLimits.hintMaxLength)).check(
      Schema.isMaxLength(LessonDocumentLimits.maxHints),
    ),
  }),
  content,
}).annotate({
  identifier: "ExerciseBlock",
  description:
    "A code exercise; its files and checks are in the lesson's shared " +
    "exercises, by the same id. Its `content` is the task.",
});
export type ExerciseBlock = typeof ExerciseBlock.Type;

const blocks = [
  VideoBlock,
  DiagramBlock,
  QuizBlock,
  AnswerBlock,
  GapsBlock,
  ExerciseBlock,
] as const;

/** A course block: video, diagram, quiz, answer, gaps or exercise. */
export const LessonBlock = Schema.Union(blocks).annotate({
  identifier: "LessonBlock",
  description:
    "A course block: `video`, `diagram`, `quiz`, `answer`, `gaps` or " +
    "`exercise`. Blocks are only allowed directly in the `doc`.",
});
export type LessonBlock = typeof LessonBlock.Type;

const BLOCK_TYPES: ReadonlySet<string> = new Set(
  blocks.map((block) => block.fields.type.literal),
);

const isBlock = (node: { readonly type: string }): node is LessonBlock =>
  BLOCK_TYPES.has(node.type);

// ---------------------------------------------------------------------------
// Document

/**
 * A direct child of a lesson's `doc`: a text node or a course block. The
 * only place where a block is accepted (one flat union of both).
 */
export const LessonRootNode = Schema.Union([
  ...lessonTextNodes,
  ...blocks,
]).annotate({
  identifier: "LessonRootNode",
  description:
    "A direct child of a lesson's `doc`: a text node or a course block.",
});
export type LessonRootNode = typeof LessonRootNode.Type;

/**
 * The text of a lesson in one language: a `doc` whose `content` holds text
 * nodes and course blocks, with the blocks directly in the `doc`. At most 24
 * levels of nodes below the `doc` and 10000 nodes in total, those inside
 * blocks included (`LessonDocumentLimits`). Block ids are unique.
 */
export const LessonDocument = Schema.Struct({
  type: Schema.Literal("doc"),
  content: Schema.Array(LessonRootNode),
})
  .check(
    withinLimits(LessonDocumentLimits),
    Schema.makeFilter(
      ({ content }) =>
        duplicateIndexes(content, (node) =>
          isBlock(node) ? uuidKey(node.attrs.id) : undefined,
        ).map((index): Schema.FilterIssue => ({
          path: ["content", index, "attrs", "id"],
          issue: "a block id occurs twice",
        })),
      { expected: "a document whose block ids are unique" },
    ),
  )
  .annotate({
    identifier: "LessonDocument",
    description:
      "The text of a lesson in one language, as TipTap JSON: a `doc` node " +
      "whose `content` holds text nodes and the course blocks `video`, " +
      "`diagram`, `quiz`, `answer`, `gaps` and `exercise`. Blocks are only " +
      "allowed directly in the `doc`, and their ids are unique. Only " +
      "whitelisted node types, marks and attributes are accepted; unknown " +
      "attributes are dropped. At most 24 levels of nodes below the `doc` " +
      "and 10000 nodes in total.",
  });
export type LessonDocument = typeof LessonDocument.Type;

/** A document with one empty paragraph, like a fresh editor's. */
export const emptyLessonDocument: LessonDocument = {
  type: "doc",
  content: [{ type: "paragraph" }],
};
