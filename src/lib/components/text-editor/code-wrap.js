/**
 * Line numbers for a code block whose long lines are soft-wrapped.
 *
 * The gutter of a code block is a single `::before` pseudo-element that shows the `data-gutter`
 * attribute, one number per line. Once long lines wrap, a line can take up several rows, so the
 * numbers would no longer line up with the lines they belong to. A wrapped code block shows the
 * `data-wrapped-gutter` attribute instead, in which each number is followed by an empty row for
 * every extra row its line takes up.
 */

import { $isCodeNode as isCodeNode } from '@lexical/code-core';
import { $getRoot as getRoot, $isLineBreakNode as isLineBreakNode } from 'lexical';

/**
 * @import { LexicalEditor } from 'lexical';
 */

/**
 * Attribute that holds the line numbers of a wrapped code block.
 */
export const WRAPPED_GUTTER_ATTR = 'data-wrapped-gutter';

/**
 * Get the boxes of a node in the code block, one for each row it spans.
 * @param {Node} node Element or text node.
 * @returns {DOMRectList | DOMRect[]} Boxes.
 */
const getRects = (node) => {
  if (node instanceof Element) {
    return node.getClientRects();
  }

  const range = document.createRange();

  range.selectNodeContents(node);

  return range.getClientRects();
};

/**
 * Split the content of a code block into lines, at its line breaks.
 * @param {HTMLElement} codeElement Code block element.
 * @returns {Node[][]} Nodes on each line. A line with no content is an empty list.
 */
const getLines = (codeElement) => {
  /** @type {Node[][]} */
  const lines = [[]];

  codeElement.childNodes.forEach((node) => {
    if (node.nodeName === 'BR') {
      lines.push([]);
    } else {
      /** @type {Node[]} */ (lines.at(-1)).push(node);
    }
  });

  return lines;
};

/**
 * Count the rows a line of a code block takes up, by comparing the first row of its first node with
 * the last row of its last node.
 * @param {Node[]} nodes Nodes on the line.
 * @param {number} lineHeight Height of a row, in pixels.
 * @returns {number} Number of rows, at least 1.
 */
const countRows = (nodes, lineHeight) => {
  const [firstNode] = nodes;
  const lastNode = nodes.at(-1);

  if (!firstNode || !lastNode || !lineHeight) {
    return 1;
  }

  const firstRect = getRects(firstNode)[0];
  const lastRect = Array.from(getRects(lastNode)).at(-1);

  if (!firstRect || !lastRect) {
    return 1;
  }

  return Math.max(1, Math.round((lastRect.top - firstRect.top) / lineHeight) + 1);
};

/**
 * Get the line numbers of a wrapped code block, as they’re rendered: each number is followed by an
 * empty row for every extra row its line takes up.
 * @param {HTMLElement} codeElement Code block element.
 * @param {number} lineCount Number of lines in the code block. The editor may render an extra line
 * break after the last one, to give an empty last line a height, so the lines are counted in the
 * editor rather than in the DOM.
 * @returns {string} Line numbers, separated by line breaks.
 */
export const getWrappedGutter = (codeElement, lineCount) => {
  const lineHeight = Number.parseFloat(getComputedStyle(codeElement).lineHeight);
  const lines = getLines(codeElement);

  return Array.from({ length: lineCount }, (_, index) => {
    const rows = countRows(lines[index] ?? [], lineHeight);

    return `${index + 1}${'\n'.repeat(rows - 1)}`;
  }).join('\n');
};

/**
 * Get the code block of a code editor, and the number of lines in it.
 * @param {LexicalEditor} editor Editor.
 * @returns {{ element: HTMLElement, lineCount: number } | undefined} Code block element and line
 * count, or `undefined` if the editor has no code block on the page.
 */
const getCodeBlock = (editor) =>
  editor.getEditorState().read(() => {
    const node = getRoot().getFirstChild();

    if (!isCodeNode(node)) {
      return undefined;
    }

    const element = editor.getElementByKey(node.getKey());

    if (!element) {
      return undefined;
    }

    const lineCount = node.getChildren().filter((child) => isLineBreakNode(child)).length + 1;

    return { element, lineCount };
  });

/**
 * Keep the line numbers of a code editor’s wrapped code block in line with its rows, as the code
 * is edited and as the editor is resized, which moves the points at which the lines wrap.
 * @param {LexicalEditor} editor Code editor, which has a single code block.
 * @returns {() => void} Function to stop, which also removes the line numbers.
 */
export const registerWrappedGutter = (editor) => {
  /** @type {HTMLElement | undefined} */
  let observedElement;

  /**
   * Update the line numbers, and watch the code block for a change in size, which moves the points
   * at which the lines wrap.
   * @param {ResizeObserver} resizeObserver Observer.
   */
  const update = (resizeObserver) => {
    const codeBlock = getCodeBlock(editor);

    if (codeBlock?.element !== observedElement) {
      if (observedElement) {
        resizeObserver.unobserve(observedElement);
      }

      observedElement = codeBlock?.element;

      if (observedElement) {
        resizeObserver.observe(observedElement);
      }
    }

    if (codeBlock) {
      const { element, lineCount } = codeBlock;

      element.setAttribute(WRAPPED_GUTTER_ATTR, getWrappedGutter(element, lineCount));
    }
  };

  const resizeObserver = new ResizeObserver((_entries, observer) => {
    update(observer);
  });

  const removeUpdateListener = editor.registerUpdateListener(({ dirtyElements, dirtyLeaves }) => {
    // Skip a change of the selection only, which doesn’t move the text
    if (dirtyElements.size || dirtyLeaves.size) {
      update(resizeObserver);
    }
  });

  update(resizeObserver);

  return () => {
    removeUpdateListener();
    resizeObserver.disconnect();
    observedElement?.removeAttribute(WRAPPED_GUTTER_ATTR);
  };
};
