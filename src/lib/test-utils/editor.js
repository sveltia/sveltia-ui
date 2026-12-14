/**
 * Helpers for testing the text editor components.
 */

import { sleep } from '@sveltia/utils/misc';
import { DecoratorNode } from 'lexical';
import { setCodeHighlighterLoaders } from '../components/text-editor/shiki/loader.js';

/**
 * @import { ComponentProps } from 'svelte';
 * @import { TextEditorComponent, TextEditorStore } from '#lib/typedefs.js';
 * @import EditorFixture from '#lib/components/text-editor/editor-fixture.test.svelte';
 */

/**
 * Get the editor store the fixture has bound to its props. The fixture creates the store as it
 * initializes, so it’s always there once the fixture has rendered.
 * @param {ComponentProps<typeof EditorFixture>} props Fixture props.
 * @returns {TextEditorStore} Store.
 */
export const getEditorStore = ({ store }) => /** @type {TextEditorStore} */ (store);

/**
 * Create an editor component for testing: a decorator node that is exported as the given Markdown.
 * @param {object} args Arguments.
 * @param {string} args.id Component ID.
 * @param {string} args.label Component label.
 * @param {string | (() => string)} args.markdown Markdown the node is exported as, or a function
 * returning it.
 * @param {boolean} [args.inline] Whether the component is inline, matched by a single-line pattern.
 * @param {RegExp} [args.pattern] Pattern an inline component is imported from. By default, the
 * component is never imported.
 * @param {(element: HTMLElement) => void} [args.onCreateDOM] Function called with the element
 * created for the node, like rendering a nested editor in it.
 * @returns {TextEditorComponent} Component.
 */
export const createTestComponent = ({
  id,
  label,
  markdown,
  inline = false,
  pattern = /(?!)/,
  onCreateDOM = undefined,
}) => {
  /**
   * Decorator node rendering the component label.
   * @augments {DecoratorNode<null>}
   */
  class TestNode extends DecoratorNode {
    /**
     * Get the node type.
     * @returns {string} Type.
     */
    static getType() {
      return id;
    }

    /**
     * Clone the given node.
     * @param {TestNode} node Node.
     * @returns {TestNode} New node.
     */
    static clone(node) {
      return new TestNode(node.__key);
    }

    /**
     * Whether the node is inline.
     * @returns {boolean} Result.
     */
    isInline() {
      return inline;
    }

    /**
     * Create the DOM.
     * @returns {HTMLElement} Element.
     */
    createDOM() {
      const element = document.createElement(inline ? 'span' : 'div');

      element.textContent = label;
      onCreateDOM?.(element);

      return element;
    }

    /**
     * The DOM never has to be recreated.
     * @returns {boolean} Result.
     */
    updateDOM() {
      return false;
    }

    /**
     * Nothing to decorate.
     * @returns {null} Nothing.
     */
    decorate() {
      return null;
    }
  }

  /**
   * Export a node to Markdown.
   * @param {any} node Node.
   * @returns {string | null} Markdown, if the node is a test node.
   */
  const exportNode = (node) => {
    if (!(node instanceof TestNode)) {
      return null;
    }

    return typeof markdown === 'function' ? markdown() : markdown;
  };

  return {
    id,
    label,
    node: /** @type {any} */ (TestNode),
    /**
     * Create a new node.
     * @returns {TestNode} Node.
     */
    createNode: () => new TestNode(),
    transformer: /** @type {any} */ (
      inline
        ? {
            type: 'text-match',
            dependencies: [TestNode],
            importRegExp: pattern,
            regExp: pattern,
            /**
             * Replace the matched text with a new node.
             * @param {import('lexical').TextNode} textNode Text node.
             */
            replace: (textNode) => {
              textNode.replace(new TestNode());
            },
            export: exportNode,
          }
        : {
            type: 'multiline-element',
            dependencies: [TestNode],
            regExpStart: /^$/,
            /**
             * Never import the node from Markdown.
             * @returns {boolean} Result.
             */
            replace: () => false,
            export: exportNode,
          }
    ),
  };
};

/**
 * Create a `paste` event carrying the given data. The data is set on the event after it’s created,
 * because Firefox ignores the `clipboardData` given to the `ClipboardEvent` constructor.
 * @param {DataTransfer} clipboardData Pasted data.
 * @returns {ClipboardEvent} Event.
 */
export const createPasteEvent = (clipboardData) => {
  const event = new ClipboardEvent('paste', { bubbles: true, cancelable: true });

  Object.defineProperty(event, 'clipboardData', { value: clipboardData });

  return event;
};

/**
 * Keep the syntax highlighter off the network: the engine fails to load, so code stays plain text.
 * Call it from `beforeAll()`.
 * @param {object} [options] Options.
 * @param {number} [options.delay] Milliseconds to wait before failing, e.g. To keep an import
 * waiting for the engine for a while.
 */
export const disableCodeHighlighter = ({ delay = 0 } = {}) => {
  setCodeHighlighterLoaders({
    /**
     * Fail to load the engine.
     * @throws {Error} Always.
     */
    loadEngine: async () => {
      if (delay) {
        await sleep(delay);
      }

      throw new Error('Not available in tests');
    },
  });
};
