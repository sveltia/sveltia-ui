/**
 * Finding what can run a script, or load something that does, in Markdown once it’s rendered. The
 * Markdown is read with real parsers rather than the way the editor does, and the HTML in it the
 * way a browser does, so there’s no need to know how a tag can be written. This needs a DOM.
 */

import remarkGfm from 'remark-gfm';
import remarkMdx from 'remark-mdx';
import remarkParse from 'remark-parse';
import { unified } from 'unified';

import { findActiveMarkdown } from '#lib/components/text-editor/conversion/active-content/inventory.js';
import {
  parseWithTagFix,
  removeTextMarks,
} from '#lib/components/text-editor/conversion/active-content/misread-tags.js';

/**
 * Parsers by the name of what they read. What’s inert in one can be active in another, so the
 * content has to be safe in each of them. The one for MDX reads the JavaScript as well, unlike that
 * of the editor.
 */
const PARSERS = {
  markdown: {
    CommonMark: unified().use(remarkParse),
    GFM: unified().use(remarkParse).use(remarkGfm),
  },
  mdx: {
    MDX: unified().use(remarkParse).use(remarkGfm).use(remarkMdx),
  },
};

/**
 * List what’s active in Markdown. A definition isn’t until there’s a reference to it.
 * @param {string} markdown Markdown.
 * @param {object} [options] Options.
 * @param {'markdown' | 'mdx'} [options.format] Format.
 * @returns {string[]} Descriptions, with the name of the parser. One that can’t read the Markdown,
 * which is only the case with MDX, gives only that. The whitespace is left out of account, as the
 * editor can change how code is indented, or join its lines.
 */
export const listActiveContent = (markdown, { format = 'markdown' } = {}) =>
  Object.entries(PARSERS[format]).flatMap(([parserName, parser]) => {
    const isMdx = format === 'mdx';
    /** @type {{ tree: any, markdown: string }} */
    let result;

    try {
      result = isMdx
        ? { tree: parser.parse(markdown), markdown }
        : parseWithTagFix(markdown, (source) => parser.parse(source));
    } catch {
      return [`${parserName}: unreadable`];
    }

    return findActiveMarkdown(result.tree, result.markdown, { isMdx }).map(
      ({ description }) => `${parserName}: ${removeTextMarks(description)}`,
    );
  });

/**
 * List what’s active in saved Markdown but wasn’t in the Markdown it was made from. The same
 * content in another place isn’t new.
 * @param {string | string[]} sources Original Markdown, along with any pasted one.
 * @param {string} markdown Saved Markdown.
 * @param {object} [options] Options for `listActiveContent()`.
 * @param {'markdown' | 'mdx'} [options.format] Format.
 * @returns {string[]} Descriptions.
 */
export const listNewActiveContent = (sources, markdown, options) => {
  const known = new Set([sources].flat().flatMap((source) => listActiveContent(source, options)));

  return listActiveContent(markdown, options).filter((description) => !known.has(description));
};
