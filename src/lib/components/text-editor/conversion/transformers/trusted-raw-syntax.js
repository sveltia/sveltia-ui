/**
 * Keeping track of the raw syntax the editors of the page have, which is saved without escaping.
 * Lexical data can come from anywhere, like the clipboard, so no other raw syntax is taken from it.
 */

/**
 * Kind of what is kept as it was written: the Markdown of raw syntax, or how a code block or a link
 * was written.
 * @typedef {'text' | 'code' | 'link'} RawSyntaxKind
 */

/**
 * Raw syntax of each kind the editors of the page have written to JSON.
 * @type {Record<RawSyntaxKind, Set<string>>}
 */
const trustedRawSyntax = { text: new Set(), code: new Set(), link: new Set() };
/**
 * Text of the edited raw syntax that has been copied from the editors of the page, by the Markdown
 * it was imported from.
 * @type {Map<string, Set<string>>}
 */
const trustedEdits = new Map();

/**
 * Trust the given raw syntax.
 * @param {string} markdown Markdown the raw syntax was imported from.
 * @param {RawSyntaxKind} [kind] Kind.
 */
export const trustRawSyntax = (markdown, kind = 'text') => {
  trustedRawSyntax[kind].add(markdown);
};

/**
 * Check if the given raw syntax is trusted.
 * @param {string} markdown Markdown the raw syntax was imported from.
 * @param {RawSyntaxKind} [kind] Kind.
 * @returns {boolean} Result.
 */
export const isTrustedRawSyntax = (markdown, kind = 'text') => trustedRawSyntax[kind].has(markdown);

/**
 * Trust the text that raw syntax has been edited to.
 * @param {string} markdown Markdown the raw syntax was imported from.
 * @param {string} text Edited text.
 */
export const trustRawSyntaxEdit = (markdown, text) => {
  trustedEdits.set(markdown, (trustedEdits.get(markdown) ?? new Set()).add(text));
};

/**
 * Check if the text that raw syntax has been edited to is trusted.
 * @param {string} markdown Markdown the raw syntax was imported from.
 * @param {string} text Edited text.
 * @returns {boolean} Result.
 */
export const isTrustedRawSyntaxEdit = (markdown, text) => !!trustedEdits.get(markdown)?.has(text);
