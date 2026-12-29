/**
 * Walking through the nodes on a line of a paragraph, which ends at a line break.
 */

import { $isLineBreakNode as isLineBreakNode } from 'lexical';

/**
 * @import { LexicalNode } from 'lexical';
 */

/**
 * Number of nodes to look back at on a line where a long run of them isn’t worth looking further
 * into, so the time it takes to export the line stays linear.
 */
export const MAX_LINE_NODES = 100;

/**
 * Get the siblings before the given node on the same line, nearest first.
 * @param {LexicalNode} node Node.
 * @param {object} [options] Options for a caller to stop early on a long line.
 * @param {(sibling: LexicalNode) => boolean} [options.isLast] Function to check if a sibling is the
 * last one to get.
 * @param {number} [options.limit] Number of siblings to get at most.
 * @returns {LexicalNode[]} Siblings.
 */
export const getNodesBeforeOnLine = (node, { isLast = () => false, limit = Infinity } = {}) => {
  /** @type {LexicalNode[]} */
  const siblings = [];
  let previous = node.getPreviousSibling();

  while (previous && !isLineBreakNode(previous)) {
    siblings.push(previous);

    if (siblings.length === limit || isLast(previous)) {
      break;
    }

    previous = previous.getPreviousSibling();
  }

  return siblings;
};

/**
 * Get the nodes on the line the given node is on, in order.
 * @param {LexicalNode} node Node.
 * @returns {LexicalNode[]} The node and its siblings on the line.
 */
export const getNodesOnLine = (node) => {
  const nodes = [...getNodesBeforeOnLine(node).reverse(), node];
  let next = node.getNextSibling();

  while (next && !isLineBreakNode(next)) {
    nodes.push(next);
    next = next.getNextSibling();
  }

  return nodes;
};
