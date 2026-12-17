/**
 * Walking through the nodes on a line of a paragraph, which ends at a line break.
 */

import { $isLineBreakNode as isLineBreakNode } from 'lexical';

/**
 * @import { LexicalNode } from 'lexical';
 */

/**
 * Get the siblings before the given node on the same line, nearest first.
 * @param {LexicalNode} node Node.
 * @param {(sibling: LexicalNode) => boolean} [isLast] Function to check if a sibling is the last
 * one to get, so a caller can stop early on a long line.
 * @returns {LexicalNode[]} Siblings.
 */
export const getNodesBeforeOnLine = (node, isLast = () => false) => {
  /** @type {LexicalNode[]} */
  const siblings = [];
  let previous = node.getPreviousSibling();

  while (previous && !isLineBreakNode(previous)) {
    siblings.push(previous);

    if (isLast(previous)) {
      break;
    }

    previous = previous.getPreviousSibling();
  }

  return siblings;
};
