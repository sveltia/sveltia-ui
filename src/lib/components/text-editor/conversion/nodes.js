/**
 * Finding nodes around or in another one.
 */

import {
  $isElementNode as isElementNode,
  $isLineBreakNode as isLineBreakNode,
  $isTextNode as isTextNode,
} from 'lexical';

/**
 * @import { ElementNode, LexicalNode, TextNode } from 'lexical';
 */

/**
 * Check if the given node is inline code.
 * @param {LexicalNode} node Node.
 * @returns {node is TextNode} Result.
 */
export const isInlineCode = (node) => isTextNode(node) && node.hasFormat('code');

/**
 * Get the block the given node is in, out of any link.
 * @param {LexicalNode} node Node.
 * @returns {ElementNode | null} Block.
 */
export const getBlock = (node) => {
  let block = node.getParent();

  while (block?.isInline()) {
    block = block.getParent();
  }

  return block;
};

/**
 * Get the nodes in the line of the given element, including those in links.
 * @param {ElementNode} element Element.
 * @returns {LexicalNode[]} Nodes.
 */
export const getInlineNodes = (element) =>
  element
    .getChildren()
    .flatMap((child) =>
      isElementNode(child) ? (child.isInline() ? getInlineNodes(child) : []) : [child],
    );

/**
 * Get the text nodes and decorators in the given element.
 * @param {ElementNode} element Element.
 * @returns {LexicalNode[]} Nodes.
 */
export const getLeafNodes = (element) =>
  element
    .getChildren()
    .filter((node) => !isLineBreakNode(node))
    .flatMap((node) => (isElementNode(node) ? getLeafNodes(node) : node));

/**
 * Get the given nodes and all the nodes in them.
 * @param {LexicalNode[]} nodes Nodes.
 * @returns {LexicalNode[]} Nodes.
 */
export const getAllNodes = (nodes) =>
  nodes.flatMap((node) => [node, ...(isElementNode(node) ? getAllNodes(node.getChildren()) : [])]);
