/**
 * Keeping the syntax valid while the content is edited, as a change around a piece of syntax can
 * put it where it’s an error.
 */

import { $isLinkNode as isLinkNode } from '@lexical/link';
import { registerMarkdownShortcuts } from '@lexical/markdown';
import {
  $findTableNode as findTableNode,
  $isTableCellNode as isTableCellNode,
} from '@lexical/table';
import {
  $copyNode as copyNode,
  $createParagraphNode as createParagraphNode,
  $isLineBreakNode as isLineBreakNode,
  $isParagraphNode as isParagraphNode,
  $isRootNode as isRootNode,
  $isTextNode as isTextNode,
  LineBreakNode,
  TextNode,
} from 'lexical';

import {
  isCodeBlockSource,
  isSingleLineSource,
} from '../conversion/markdown/custom-syntax/source.js';
import {
  $isSyntaxNode as isSyntaxNode,
  SyntaxNode,
  runShortcut,
} from '../conversion/transformers/syntax-node.js';
import { mergeUnregisters } from '../utils.js';

/**
 * @import { ElementNode, LexicalEditor, LexicalNode, TextFormatType } from 'lexical';
 * @import { Transformer } from '@lexical/markdown';
 */

/**
 * Text formats that have Markdown syntax.
 * @type {TextFormatType[]}
 */
const TEXT_FORMATS = ['bold', 'italic', 'strikethrough'];

/**
 * Check if the counterpart of a tag is among the siblings of the tag.
 * @param {SyntaxNode} node Node of an opening or closing tag.
 * @param {(sibling: LexicalNode) => boolean} isIncluded Function to check if the search goes on at
 * the given sibling.
 * @returns {boolean} Result.
 */
const $hasCounterpart = (node, isIncluded) => {
  const isOpening = node.getTagKind() === 'open';
  const method = isOpening ? 'getNextSibling' : 'getPreviousSibling';
  let depth = 1;
  let sibling = node[method]();

  while (sibling && isIncluded(sibling)) {
    const kind = isSyntaxNode(sibling) ? sibling.getTagKind() : undefined;

    if (kind) {
      depth += (kind === 'open') === isOpening ? 1 : -1;
    }

    if (!depth) {
      return true;
    }

    sibling = sibling[method]();
  }

  return false;
};

/**
 * Check if a tag and its counterpart are in the same run of text with the format of the tag. The
 * editor exports the format of a link, or of each line, apart from that of the text next to it, so
 * the tags would otherwise each get formatting markers of their own, which would split the element.
 * @param {SyntaxNode} node Node of an opening or closing tag.
 * @returns {boolean} Result.
 */
const $hasCounterpartInRun = (node) => {
  const formats = TEXT_FORMATS.filter((type) => node.hasFormat(type));

  return $hasCounterpart(
    node,
    (sibling) => isTextNode(sibling) && formats.every((type) => sibling.hasFormat(type)),
  );
};

/**
 * Take the given node out of the link it’s in if it can’t be there: a tag whose counterpart isn’t
 * in the link, as the element would be split, and a code block. The link is split at the node.
 * @param {SyntaxNode} node Node.
 */
const $normalizeSyntaxLink = (node) => {
  const link = node.getParent();

  if (
    !isLinkNode(link) ||
    !(
      isCodeBlockSource(node.getTextContent()) ||
      (node.getTagKind() && !$hasCounterpart(node, () => true))
    )
  ) {
    return;
  }

  const nextSiblings = node.getNextSiblings();

  link.insertAfter(node);

  if (nextSiblings.length) {
    node.insertAfter(copyNode(link).append(...nextSiblings));
  }

  if (link.isEmpty()) {
    link.remove();
  }
};

/**
 * Remove a format that would break the syntax from the given node: that of a tag formatted apart
 * from its counterpart, and the code format of syntax over lines, as they could start blocks.
 * @param {SyntaxNode} node Node.
 */
const $normalizeSyntaxFormat = (node) => {
  if (node.hasFormat('code') && node.getTextContent().includes('\n')) {
    node.toggleFormat('code');
  }

  if (
    node.getFormat() &&
    !node.hasFormat('code') &&
    node.getTagKind() &&
    !$hasCounterpartInRun(node)
  ) {
    node.setFormat(0);
    // The run is now split here, which can affect the tags that have been checked already
    // eslint-disable-next-line no-use-before-define -- the functions call each other
    $normalizeSiblingFormats(node);
  }
};

/**
 * Do the same as {@link $normalizeSyntaxFormat} for the tags of the elements the given node is in,
 * or is a tag of, as a change in it can split the run of text a tag and its counterpart are in.
 * @param {LexicalNode} node Text node or line break.
 */
function $normalizeSiblingFormats(node) {
  /** @type {const} */ (['getPreviousSibling', 'getNextSibling']).forEach((method) => {
    /** Kind of a tag on this side whose counterpart can be on the other side. */
    const outerKind = method === 'getPreviousSibling' ? 'open' : 'close';
    let depth = 0;
    let sibling = node[method]();

    while (isTextNode(sibling) && sibling.getFormat()) {
      // Get the next one first, as the run ends at a tag that loses its format
      const nextSibling = sibling[method]();
      const kind = isSyntaxNode(sibling) ? sibling.getTagKind() : undefined;

      if (kind) {
        depth += kind === outerKind ? -1 : 1;
      }

      // The other tags are those of an element next to the node
      if (depth < 0) {
        $normalizeSyntaxFormat(/** @type {SyntaxNode} */ (sibling));
        depth = 0;
      }

      sibling = nextSibling;
    }
  });
}

/**
 * Move the given node to a new paragraph before the block or the table it’s in, and remove the rest
 * of the block the node was in if it has no text, unless that’s in a table cell, which can’t be
 * empty.
 * @param {SyntaxNode} node Node.
 */
const $moveToParagraph = (node) => {
  const parent = /** @type {ElementNode} */ (node.getParent());
  // Each table cell is a root of its own for Lexical, so its top-level element is within the table
  const block = findTableNode(node) ?? node.getTopLevelElement();

  block?.insertBefore(createParagraphNode().append(node));

  if (!parent.getTextContent().trim() && !isTableCellNode(parent.getParent())) {
    parent.remove();
  }
};

/**
 * Keep a block of `import` and `export` statements in a paragraph of its own, as it’s only read at
 * the start of a block and runs to a blank line. Text typed before or after it, or a paragraph
 * merged with it, is moved to another paragraph. If the user turns the paragraph into a heading, a
 * list or a blockquote, or pastes the statements into a table cell, they’re moved out. So is a code
 * block in a heading or a table cell, which can only have one line, and any other syntax that can’t
 * be put on one, except a tag, which has to stay with its counterpart.
 * @param {SyntaxNode} node Node.
 */
const $isolateBlock = (node) => {
  const parent = node.getParent();
  const isStatement = node.isStatement();
  const isInTable = isTableCellNode(parent?.getParent());
  const isInTopParagraph = isParagraphNode(parent) && isRootNode(parent.getParent());

  if (
    (isStatement && !isInTopParagraph) ||
    ((isInTable || parent?.getType() === 'heading') &&
      !isSingleLineSource(node.getTextContent()) &&
      !node.getTagKind())
  ) {
    $moveToParagraph(node);

    return;
  }

  if (!isStatement || !isInTopParagraph) {
    return;
  }

  /**
   * Get the siblings to be moved to another paragraph, and remove the line break next to the
   * statements, if any.
   * @param {LexicalNode[]} siblings Siblings, starting with the one next to the statements.
   * @returns {LexicalNode[]} Siblings to be moved to another paragraph.
   */
  const takeSiblings = ([first, ...rest]) => {
    if (!isLineBreakNode(first)) {
      return [first, ...rest];
    }

    first.remove();

    return rest;
  };

  if (node.getNextSibling()) {
    const siblings = takeSiblings(node.getNextSiblings());

    if (siblings.length) {
      parent.insertAfter(copyNode(parent).append(...siblings));
    }
  }

  if (node.getPreviousSibling()) {
    const siblings = takeSiblings(node.getPreviousSiblings().reverse()).reverse();

    if (siblings.length) {
      parent.insertBefore(copyNode(parent).append(...siblings));
    }
  }
};

/**
 * Register the transforms that keep the syntax valid.
 * @param {LexicalEditor} editor Editor.
 * @param {object} options Options.
 * @param {boolean} options.multiline Whether the editor can have several blocks. A single-line
 * editor joins the paragraphs, so nothing can be kept in one of its own.
 * @returns {() => void} Cleanup handler.
 */
export const registerSyntaxEditing = (editor, { multiline }) =>
  mergeUnregisters(
    editor.registerNodeTransform(SyntaxNode, $normalizeSyntaxLink),
    editor.registerNodeTransform(SyntaxNode, $normalizeSyntaxFormat),
    editor.registerNodeTransform(SyntaxNode, $normalizeSiblingFormats),
    editor.registerNodeTransform(TextNode, $normalizeSiblingFormats),
    editor.registerNodeTransform(LineBreakNode, $normalizeSiblingFormats),
    multiline ? editor.registerNodeTransform(SyntaxNode, $isolateBlock) : undefined,
  );

/**
 * Register the Markdown shortcuts of Lexical, but leave syntax alone; see
 * {@link runShortcut}.
 * @param {LexicalEditor} editor Editor.
 * @param {Transformer[]} transformers Transformers.
 * @param {() => boolean} [isHeld] Function to check if the shortcuts have to be left alone, like
 * within math being typed. It’s called within the update of a shortcut.
 * @returns {() => void} Cleanup handler.
 */
export const registerSyntaxShortcuts = (editor, transformers, isHeld) =>
  registerMarkdownShortcuts(
    new Proxy(editor, {
      /**
       * Get a property of the editor.
       * @param {any} target Editor.
       * @param {string} key Key.
       * @returns {any} Value.
       */
      get: (target, key) => {
        const value = target[key];

        if (typeof value !== 'function') {
          return value;
        }

        if (key !== 'update') {
          return value.bind(target);
        }

        // A shortcut runs in an update of its own
        return (/** @type {() => void} */ callback, /** @type {any} */ options) => {
          target.update(() => {
            if (!isHeld?.()) {
              runShortcut(callback);
            }
          }, options);
        };
      },
    }),
    transformers,
  );
