/**
 * Adding converted nodes to the editor content.
 */

import {
  $createParagraphNode as createParagraphNode,
  $isDecoratorNode as isDecoratorNode,
  $isElementNode as isElementNode,
} from 'lexical';

/**
 * @import { ElementNode, LexicalNode } from 'lexical';
 */

/**
 * Append the given nodes to a node that can only have blocks, such as the root. Consecutive inline
 * nodes, like text and links, are wrapped in a paragraph. Call this within an editor update.
 * @param {ElementNode} parent Node to append the nodes to.
 * @param {LexicalNode[]} nodes Block and inline nodes.
 */
export const $appendBlocks = (parent, nodes) => {
  /** @type {ElementNode | null} */
  let paragraph = null;

  nodes.forEach((node) => {
    if ((isElementNode(node) || isDecoratorNode(node)) && !node.isInline()) {
      paragraph = null;
      parent.append(node);

      return;
    }

    if (!paragraph) {
      paragraph = createParagraphNode();
      parent.append(paragraph);
    }

    paragraph.append(node);
  });
};
