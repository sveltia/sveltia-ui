/**
 * Helper to test editor components in a syntax like MDX, matched with a pattern like an app’s.
 */

import { DecoratorNode } from 'lexical';

/**
 * Create an editor component whose instances are matched with the given pattern.
 * @param {string} id Component ID.
 * @param {RegExp} pattern Pattern.
 * @param {object} [options] Options.
 * @param {boolean} [options.inline] Whether the component is inline.
 * @param {[string, string]} [options.around] Strings to put around the first captured string, to
 * write an instance as it was.
 * @param {(captures: string[]) => string} [options.getMarkdown] Function to get the Markdown of an
 * instance from the captured strings. By default, it’s the component ID and the strings in
 * brackets, unless the `around` option is given.
 * @returns {any} Component.
 */
export const createComponent = (
  id,
  pattern,
  {
    inline = true,
    around,
    getMarkdown = (captures) =>
      around ? around.join(captures[0]) : `[[${id}:${captures.join('|')}]]`,
  } = {},
) => {
  /**
   * Node holding the matched string and the captured ones.
   * @augments {DecoratorNode<null>}
   */
  class ComponentNode extends DecoratorNode {
    /**
     * Create a node.
     * @param {string[]} [match] Matched string and captured ones.
     * @param {string} [key] Node key.
     */
    constructor(match = [], key = undefined) {
      super(key);
      this.match = match;
    }

    /**
     * Get the node type.
     * @returns {string} Type.
     */
    static getType() {
      return id;
    }

    /**
     * Clone the given node.
     * @param {ComponentNode} node Node.
     * @returns {ComponentNode} New node.
     */
    static clone(node) {
      return new ComponentNode(node.match, node.__key);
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
      return document.createElement('div');
    }
  }

  /**
   * Export a node with the captured strings.
   * @param {any} node Node.
   * @returns {string | null} Markdown.
   */
  const exportNode = (node) =>
    node instanceof ComponentNode ? getMarkdown(node.match.slice(1)) : null;

  return {
    id,
    node: ComponentNode,
    transformer: inline
      ? {
          type: 'text-match',
          dependencies: [ComponentNode],
          regExp: pattern,
          importRegExp: pattern,
          export: exportNode,
          /**
           * Replace the text with a component.
           * @param {any} node Text node.
           * @param {RegExpMatchArray} match Match.
           */
          replace: (node, match) => {
            node.replace(new ComponentNode([...match]));
          },
        }
      : {
          type: 'multiline-element',
          dependencies: [ComponentNode],
          regExpStart: /^./,
          regExpEnd: { optional: true, regExp: /.$/ },
          export: exportNode,
          /**
           * Nothing, as the node is created on import below.
           * @returns {false} Always `false`.
           */
          replace: () => false,
          /**
           * Import a component spanning lines.
           * @param {any} args Arguments.
           * @returns {[boolean, number] | null} Result.
           */
          handleImportAfterStartMatch: ({ lines, rootNode, startLineIndex }) => {
            const string = lines.slice(startLineIndex).join('\n');
            const match = string.match(pattern);

            if (!match || match.index) {
              return null;
            }

            rootNode.append(new ComponentNode([...match]));

            return [true, startLineIndex + match[0].split('\n').length - 1];
          },
        },
  };
};
