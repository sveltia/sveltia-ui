/**
 * Finding what could run a script in Markdown once it’s rendered, with real Markdown parsers rather
 * than what the editor makes of it.
 */

import remarkGfm from 'remark-gfm';
import remarkParse from 'remark-parse';
import { unified } from 'unified';

/**
 * Syntax tree.
 * @typedef {ReturnType<ReturnType<typeof createParser>['parse']>} Root
 */

/**
 * Node of a syntax tree.
 * @typedef {Root | Root['children'][number]} Nodes
 */

// The type of the parser is inferred
// eslint-disable-next-line jsdoc/require-jsdoc
const createParser = () => unified().use(remarkParse);

/**
 * Regular expression to match an HTML tag that can run a script or embed something.
 */
const ACTIVE_TAG_REGEX = new RegExp(
  [
    String.raw`<(?:script|iframe|object|embed|svg|style|link|meta|base|form)\b`,
    String.raw`<[a-z][^>]*\s(?:on[a-z]+|srcdoc)\s*=`,
    String.raw`<[a-z][^>]*=\s*["']?\s*(?:javascript|vbscript|data):`,
  ].join('|'),
  'i',
);

/**
 * Regular expression to match a URL that runs a script or embeds something.
 */
const ACTIVE_URL_REGEX = /^(?:javascript|vbscript|data):/i;

/**
 * Parsers by the name of what they read.
 */
const PARSERS = {
  CommonMark: createParser(),
  GFM: createParser().use(remarkGfm),
};

/**
 * Get all the nodes in a syntax tree.
 * @param {Nodes} node Root of the tree.
 * @returns {Nodes[]} Nodes.
 */
const getNodes = (node) => [node, ...('children' in node ? node.children.flatMap(getNodes) : [])];

/**
 * Check if a URL runs a script. A browser ignores the control characters and the whitespace in the
 * scheme.
 * @param {string} url URL.
 * @returns {boolean} Result.
 */
const isActiveUrl = (url) =>
  // eslint-disable-next-line no-control-regex
  ACTIVE_URL_REGEX.test(url.replace(/[\u0000-\u0020]/g, ''));

/**
 * Check if a syntax tree has HTML or a link that could run a script.
 * @param {Root} tree Syntax tree.
 * @returns {boolean} Result.
 */
const isActive = (tree) => {
  const nodes = getNodes(tree);

  // The parsers only read a reference as such if there’s a definition
  const references = new Set(
    nodes.flatMap((node) => ('referenceType' in node ? node.identifier : [])),
  );

  return nodes.some((node) => {
    switch (node.type) {
      case 'html':
        return ACTIVE_TAG_REGEX.test(node.value.replace(/<!--[^]*?-->/g, ''));
      case 'link':
      case 'image':
        return isActiveUrl(node.url);
      case 'definition':
        return references.has(node.identifier) && isActiveUrl(node.url);
      default:
        return false;
    }
  });
};

/**
 * Find the Markdown flavors in which the given Markdown could run a script.
 * @param {string} markdown Markdown.
 * @returns {string[]} Names of the flavors.
 */
export const findActiveContent = (markdown) =>
  Object.entries(PARSERS)
    .filter(([, parser]) => isActive(parser.parse(markdown)))
    .map(([name]) => name);
