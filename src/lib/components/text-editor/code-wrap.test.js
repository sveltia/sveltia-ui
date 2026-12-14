import {
  CodeHighlightNode,
  CodeNode,
  $createCodeNode as createCodeNode,
  $isCodeNode as isCodeNode,
} from '@lexical/code-core';
import {
  $createLineBreakNode as createLineBreakNode,
  $createParagraphNode as createParagraphNode,
  $createTextNode as createTextNode,
  $getRoot as getRoot,
  createEditor,
} from 'lexical';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getWrappedGutter, registerWrappedGutter, WRAPPED_GUTTER_ATTR } from './code-wrap.js';

/**
 * @import { LexicalEditor } from 'lexical';
 */

/**
 * Tops of the rows each node spans, keyed by node, standing in for the layout that happy-dom
 * doesn’t do.
 * @type {Map<Node, number[]>}
 */
const rowTops = new Map();

/**
 * Get the boxes of a node from {@link rowTops}.
 * @param {Node} node Node.
 * @returns {DOMRectList} Boxes. An array, which is enough here.
 */
const getRects = (node) =>
  /** @type {any} */ ((rowTops.get(node) ?? []).map((top) => new DOMRect(0, top, 10, 20)));

/**
 * Create a code block element.
 * @param {(Node | string)[]} children Child nodes. `<br>` is a line break, other strings are spans.
 * @returns {HTMLElement} Code block element.
 */
const createCodeElement = (children) => {
  const element = document.createElement('code');

  element.style.lineHeight = '20px';
  element.append(
    ...children.map((child) => {
      if (typeof child !== 'string') {
        return child;
      }

      if (child === '<br>') {
        return document.createElement('br');
      }

      const span = document.createElement('span');

      span.textContent = child;

      return span;
    }),
  );
  // Attach it to the page for its computed style
  document.body.append(element);

  return element;
};

/** @type {ResizeObserverCallback | undefined} */
let resizeCallback;
const observe = vi.fn();
const unobserve = vi.fn();
const disconnect = vi.fn();

beforeEach(() => {
  rowTops.clear();
  resizeCallback = undefined;
  vi.spyOn(Element.prototype, 'getClientRects').mockImplementation(
    /**
     * Get the boxes of the element.
     * @returns {DOMRectList} Boxes.
     * @this {Element}
     */
    function getClientRects() {
      return getRects(this);
    },
  );
  vi.spyOn(Range.prototype, 'getClientRects').mockImplementation(
    /**
     * Get the boxes of the node the range selects.
     * @returns {DOMRectList} Boxes.
     * @this {Range}
     */
    function getClientRects() {
      return getRects(this.startContainer);
    },
  );
  vi.stubGlobal(
    'ResizeObserver',
    /**
     * Stand-in that keeps the callback to call it from the tests.
     */
    class {
      /**
       * Keep the callback.
       * @param {ResizeObserverCallback} callback Callback.
       */
      constructor(callback) {
        resizeCallback = callback;
      }

      observe = observe;

      unobserve = unobserve;

      disconnect = disconnect;
    },
  );
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe('getWrappedGutter()', () => {
  it('leaves an empty row in the gutter for every extra row of a line', () => {
    const element = createCodeElement(['short', '<br>', 'long', 'line', '<br>', '<br>', 'last']);
    const [short, , long, line, , , last] = element.childNodes;

    rowTops.set(short, [0]);
    rowTops.set(long, [20, 40]);
    rowTops.set(line, [40, 60, 80]);
    rowTops.set(last, [120]);

    expect(getWrappedGutter(element, 4)).toBe('1\n2\n\n\n\n3\n4');
  });

  it('measures a text node that is not wrapped in an element', () => {
    const text = document.createTextNode('text');
    const element = createCodeElement([text]);

    rowTops.set(text, [0, 20]);

    expect(getWrappedGutter(element, 1)).toBe('1\n');
  });

  it('counts one row for a line that is not laid out', () => {
    // Nothing in `rowTops`, as in a hidden editor
    const element = createCodeElement(['a', '<br>', 'b']);

    expect(getWrappedGutter(element, 2)).toBe('1\n2');
  });

  it('counts one row for each line without a row height to measure with', () => {
    const element = createCodeElement(['a']);

    rowTops.set(element.childNodes[0], [0, 20]);
    element.style.lineHeight = 'normal';

    expect(getWrappedGutter(element, 1)).toBe('1');
  });

  it('follows the line count rather than the line breaks rendered', () => {
    // The editor renders an extra line break after a trailing one
    const element = createCodeElement(['a', '<br>', '<br>']);

    expect(getWrappedGutter(element, 2)).toBe('1\n2');
    // A line the editor has yet to render counts as one row
    expect(getWrappedGutter(element, 4)).toBe('1\n2\n3\n4');
  });
});

describe('registerWrappedGutter()', () => {
  /** @type {LexicalEditor} */
  let editor;
  /** @type {HTMLElement} */
  let rootElement;

  /**
   * Replace the editor content with a code block of the given lines.
   * @param {string[]} lines Lines.
   */
  const setLines = (lines) => {
    editor.update(
      () => {
        const code = createCodeNode();

        lines.forEach((line, index) => {
          if (index) {
            code.append(createLineBreakNode());
          }

          if (line) {
            code.append(createTextNode(line));
          }
        });

        getRoot().clear().append(code);
      },
      { discrete: true },
    );
  };

  /**
   * Get the code block element.
   * @returns {HTMLElement} Element.
   */
  const getCodeElement = () => /** @type {HTMLElement} */ (rootElement.firstElementChild);

  beforeEach(() => {
    editor = createEditor({
      nodes: [CodeNode, CodeHighlightNode],
      /**
       * Rethrow an error.
       * @param {Error} error Error.
       * @throws {Error} Always.
       */
      onError: (error) => {
        throw error;
      },
    });
    rootElement = document.createElement('div');
    rootElement.style.lineHeight = '20px';
    document.body.append(rootElement);
    editor.setRootElement(rootElement);
  });

  afterEach(() => {
    editor.setRootElement(null);
  });

  it('numbers the rows of the code block and keeps them up to date', () => {
    setLines(['a', 'b']);

    const stop = registerWrappedGutter(editor);
    const element = getCodeElement();

    expect(element.getAttribute(WRAPPED_GUTTER_ATTR)).toBe('1\n2');
    expect(observe).toHaveBeenCalledWith(element);

    // The first line wraps once the editor gets narrower
    rowTops.set(/** @type {Node} */ (element.firstChild), [0, 20]);
    resizeCallback?.([], /** @type {any} */ ({ observe, unobserve, disconnect }));
    expect(element.getAttribute(WRAPPED_GUTTER_ATTR)).toBe('1\n\n2');

    // A new line
    editor.update(
      () => {
        const code = getRoot().getFirstChild();

        if (isCodeNode(code)) {
          code.append(createLineBreakNode(), createTextNode('c'));
        }
      },
      { discrete: true },
    );
    expect(element.getAttribute(WRAPPED_GUTTER_ATTR)).toBe('1\n\n2\n3');

    stop();
    expect(element.hasAttribute(WRAPPED_GUTTER_ATTR)).toBe(false);
    expect(disconnect).toHaveBeenCalled();
  });

  it('skips an update that only moves the selection', () => {
    setLines(['a']);
    registerWrappedGutter(editor);

    const element = getCodeElement();
    const setAttribute = vi.spyOn(element, 'setAttribute');

    editor.update(
      () => {
        getRoot().selectEnd();
      },
      { discrete: true },
    );
    expect(setAttribute).not.toHaveBeenCalledWith(WRAPPED_GUTTER_ATTR, expect.anything());
  });

  it('follows the code block when it’s replaced', () => {
    setLines(['a']);
    registerWrappedGutter(editor);

    const oldElement = getCodeElement();

    setLines(['b', 'c']);

    const newElement = getCodeElement();

    expect(newElement).not.toBe(oldElement);
    expect(unobserve).toHaveBeenCalledWith(oldElement);
    expect(observe).toHaveBeenCalledWith(newElement);
    expect(newElement.getAttribute(WRAPPED_GUTTER_ATTR)).toBe('1\n2');
  });

  it('does nothing without a code block', () => {
    editor.update(
      () => {
        getRoot().clear().append(createParagraphNode());
      },
      { discrete: true },
    );

    const stop = registerWrappedGutter(editor);

    expect(rootElement.querySelector(`[${WRAPPED_GUTTER_ATTR}]`)).toBeNull();
    expect(observe).not.toHaveBeenCalled();

    // The code block is removed while the gutter is kept up to date
    setLines(['a']);
    expect(observe).toHaveBeenCalledTimes(1);
    editor.update(
      () => {
        getRoot().clear().append(createParagraphNode());
      },
      { discrete: true },
    );
    expect(unobserve).toHaveBeenCalledTimes(1);
    stop();
  });

  it('does nothing while the editor is not on the page', () => {
    setLines(['a']);
    editor.setRootElement(null);

    const stop = registerWrappedGutter(editor);

    expect(observe).not.toHaveBeenCalled();
    stop();
  });
});
