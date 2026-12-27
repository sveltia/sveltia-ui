/**
 * Keeping track of the link URLs and titles the editors of the page have from their Markdown or
 * from the user. Both are saved as they are, so pasted ones can’t have the syntax of a template
 * language, which the site would run.
 */

/**
 * @import { LinkNode } from '@lexical/link';
 * @import { TextEditorSyntax } from '#lib/typedefs.js';
 * @import { BuiltinSyntax } from '../../syntaxes/types.js';
 */

/**
 * URLs and titles.
 * @type {Set<string>}
 */
const trustedLinkParts = new Set();

/**
 * Trust the given URL or title.
 * @param {string | null | undefined} part URL or title.
 */
export const trustLinkPart = (part) => {
  if (part) {
    trustedLinkParts.add(part);
  }
};

/**
 * Check if the URL or the title of a link has syntax that the site would run and that isn’t
 * trusted. The parts aren’t read as Markdown, where a backtick or a backslash would hide syntax
 * that a template language still runs.
 * @param {LinkNode} link Link node.
 * @param {TextEditorSyntax | undefined} syntax Syntax that counts in a link; see `getLinkSyntax()`.
 * @returns {boolean} Result.
 */
export const hasUntrustedSyntax = (link, syntax) =>
  !!syntax &&
  !(/** @type {BuiltinSyntax} */ (syntax).hasInertLinks) &&
  [link.getURL(), link.getTitle() ?? ''].some(
    (part) =>
      !trustedLinkParts.has(part) &&
      [...syntax.startCharacters].some((char) => part.includes(char)),
  );
