/**
 * Leaving out the escape of a `~` that can’t be read as strikethrough, like in `~5 minutes` or
 * `https://example.com/~alice/`, where the backslash would be a part of the address.
 * @see https://github.github.com/gfm/#strikethrough-extension-
 */

import {
  $isElementNode as isElementNode,
  $isLineBreakNode as isLineBreakNode,
  $isTextNode as isTextNode,
} from 'lexical';

import { ASCII_PUNCTUATION_REGEX, LETTER_OR_DIGIT_REGEX } from '../markdown/syntax.js';
import { getCacheKey, getOrCacheResult } from './export-cache.js';

/**
 * @import { LexicalNode, TextNode } from 'lexical';
 */

/**
 * Character that stands for whatever is between two nodes, like the markers of a format.
 */
const BOUNDARY = '\uFFFF';

/**
 * Check if a `~` can start or end strikethrough, depending on the order of the characters.
 * @param {string} inner Character within the text that would be struck through.
 * @param {string} outer Character on the other side.
 * @returns {boolean} Result.
 */
const canDelimit = (inner, outer) =>
  /\S/.test(inner) && !(ASCII_PUNCTUATION_REGEX.test(inner) && LETTER_OR_DIGIT_REGEX.test(outer));

/**
 * Text of a node with what matters here, or `undefined` if anything could be read as strikethrough.
 * @param {LexicalNode} node Node.
 * @param {(key: string, length: number) => void} addText Function to call with each text node.
 * @returns {string | undefined} Text.
 */
const getText = (node, addText) => {
  if (isLineBreakNode(node)) {
    return '\n';
  }

  if (isTextNode(node)) {
    const text = node.getTextContent();

    if (node.hasFormat('strikethrough')) {
      return undefined;
    }

    addText(node.getKey(), text.length);

    return node.hasFormat('code') ? '`'.repeat(text.length) : text;
  }

  if (!isElementNode(node)) {
    return undefined;
  }

  let result = '';

  // eslint-disable-next-line no-restricted-syntax -- stops at the first one that can’t be told
  for (const [index, child] of node.getChildren().entries()) {
    addText('', 1);

    const text = getText(child, addText);
    const isBlockStart = isElementNode(child) ? !child.isInline() : !index && !node.isInline();

    if (text === undefined) {
      return undefined;
    }

    if (isLineBreakNode(child)) {
      addText('', 1);
    }

    result += `${isBlockStart ? '\n' : BOUNDARY}${text}`;
  }

  return result;
};

/**
 * Find the tildes in a block that can’t be read as strikethrough, by the key of their text node.
 * @param {LexicalNode} block Block.
 * @returns {Map<string, Set<number>>} Offsets in each node.
 */
const findLoneTildes = (block) => {
  /** @type {{ key: string, start: number }[]} */
  const parts = [];
  let size = 0;

  const text = getText(block, (key, length) => {
    parts.push({ key, start: size });
    size += length;
  });

  /** @type {Map<string, Set<number>>} */
  const result = new Map();

  if (text === undefined || /~~/.test(text.replaceAll(BOUNDARY, ''))) {
    return result;
  }

  const tildes = [...text.matchAll(/~/g)].map(({ index }) => {
    const previous = text[index - 1];
    const next = text[index + 1] ?? '\n';

    return {
      index,
      canOpen: canDelimit(next, previous),
      canClose: canDelimit(previous, next),
    };
  });

  const firstOpening = tildes.findIndex(({ canOpen }) => canOpen);
  const lastClosing = tildes.findLastIndex(({ canClose }) => canClose);
  let partIndex = 0;

  tildes.forEach(({ index, canOpen, canClose }, order) => {
    while (parts[partIndex + 1]?.start <= index) {
      partIndex += 1;
    }

    const isPaired =
      (canOpen && order < lastClosing) || (canClose && firstOpening > -1 && order > firstOpening);

    if (!isPaired) {
      const { key, start } = parts[partIndex];

      result.set(key, (result.get(key) ?? new Set()).add(index - start));
    }
  });

  return result;
};

/**
 * Get the offsets of the tildes in the given text node that can’t be read as strikethrough.
 * @param {TextNode} node Text node.
 * @returns {Set<number>} Offsets.
 */
export const getLoneTildes = (node) => {
  const block = node.getTopLevelElement();

  return (
    (node.getTextContent().includes('~') &&
      block &&
      getOrCacheResult(getCacheKey('tilde', block.getKey()), () => findLoneTildes(block)).get(
        node.getKey(),
      )) ||
    new Set()
  );
};
