/**
 * Reading Markdown with real parsers to find what’s active in it. The parsers are only needed for
 * that, so load this module on demand.
 */

import { fromMarkdown } from 'mdast-util-from-markdown';
import { gfmFromMarkdown } from 'mdast-util-gfm';
import { mdxExpressionFromMarkdown } from 'mdast-util-mdx-expression';
import { mdxJsxFromMarkdown } from 'mdast-util-mdx-jsx';
import { gfm } from 'micromark-extension-gfm';
import { mdxExpression } from 'micromark-extension-mdx-expression';
import { mdxJsx } from 'micromark-extension-mdx-jsx';
import { skipGroup } from '../../syntaxes/mdx/javascript.js';
import { mdxSyntax } from '../../syntaxes/mdx/index.js';
import { withMath } from '../../syntaxes/math/index.js';
import { mapOutsideCodeBlocks } from '../markdown/code-blocks.js';
import { findSyntaxTokens } from '../markdown/custom-syntax/tokens.js';
import { getBlockquoteLevel, LIST_MARKER } from '../markdown/syntax.js';
import { findActiveHtml, findActiveMarkdown } from './inventory.js';
import { parseWithTagFix, removeTextMarks } from './misread-tags.js';
import { removeTemplateCode } from './template.js';

export { findRevivedLiquid } from './template.js';

/**
 * @import { Options } from 'mdast-util-from-markdown';
 * @import { TextEditorSyntax, TextEditorValueFormat } from '#lib/typedefs.js';
 * @import { ActiveContent } from './inventory.js';
 */

/**
 * The most braces that turn out not to end an expression in the same MDX. The expression is read
 * again from the start at each of them, so many of them would take quadratic time.
 */
const MAX_OPEN_COUNT = 2000;
/** Number of such braces found so far. */
let openCount = 0;

/**
 * Read JavaScript up to a brace that can be the end of it.
 * @param {string} code JavaScript.
 * @returns {{ start: number, end: number }} Position of the code.
 * @throws {Error} If something is left open, like a string or a bracket, so the brace is a part of
 * the code. An error that can’t be changed makes the MDX parser give up.
 */
const readCode = (code) => {
  if (skipGroup(`{${code}}`, 0) !== code.length + 2) {
    openCount += 1;

    const error = Object.assign(new Error('Unfinished code'), { pos: 0, raisedAt: code.length });

    throw openCount > MAX_OPEN_COUNT ? Object.freeze(error) : error;
  }

  return { start: 0, end: code.length };
};

/**
 * Read an expression, a comment, or an object made of the attributes in a tag, like `({...a})`.
 * What’s in it doesn’t matter.
 * @param {string} code JavaScript.
 * @returns {object} Syntax tree.
 */
const readExpression = (code) => {
  const position = readCode(code);

  return code.startsWith('({')
    ? { type: 'ObjectExpression', properties: [], ...position }
    : { type: 'Identifier', name: 'a', ...position };
};

/**
 * Stand-in for a JavaScript parser (acorn), which is much larger. The MDX parser only has to know
 * where an expression ends, like in `{'}'}`.
 */
const JAVASCRIPT_READER = {
  parseExpressionAt: readExpression,
  /**
   * Read a comment, which has no expression.
   * @param {string} code JavaScript.
   * @returns {object} Syntax tree.
   */
  parse: (code) => ({ type: 'Program', body: [], ...readCode(code) }),
};

/**
 * Get the options of a parser for MDX.
 * @param {object} [options] Options for the extensions.
 * @returns {Options} Options.
 */
const getMdxOptions = (options) => ({
  extensions: [
    gfm(),
    mdxExpression(options),
    mdxJsx(options),
    // Markdown syntax MDX doesn’t have
    { disable: { null: ['autolink', 'codeIndented', 'htmlFlow', 'htmlText'] } },
  ],
  mdastExtensions: [gfmFromMarkdown(), mdxExpressionFromMarkdown(), mdxJsxFromMarkdown()],
});

/**
 * Options of the parsers by the name of what they read. What’s inert in one can be active in
 * another, so the content has to be safe in each of them.
 * @type {Record<'markdown' | 'mdx' | 'mdxWithErrors', Record<string, Options>>}
 */
const PARSER_OPTIONS = {
  markdown: {
    CommonMark: {},
    GFM: { extensions: [gfm()], mdastExtensions: [gfmFromMarkdown()] },
  },
  mdx: {
    // The braces are only counted, whatever they’re in
    MDX: getMdxOptions(),
    // Those in a string or a comment aren’t, which takes some knowledge of JavaScript
    'MDX with JavaScript': getMdxOptions({ acorn: JAVASCRIPT_READER }),
  },
  mdxWithErrors: {
    // There’s no indented code in MDX, so what looks like it can be active
    'MDX with errors': {
      extensions: [gfm(), { disable: { null: ['codeIndented'] } }],
      mdastExtensions: [gfmFromMarkdown()],
    },
    // What’s between two tags is Markdown in MDX, not a part of an HTML block
    'MDX with errors, without HTML': {
      extensions: [gfm(), { disable: { null: ['codeIndented', 'htmlFlow', 'htmlText'] } }],
      mdastExtensions: [gfmFromMarkdown()],
    },
  },
};

/**
 * Syntax to read MDX with errors with, where a backslash makes the characters inert.
 */
const LENIENT_MDX_SYNTAX = { ...mdxSyntax, escapeCharacters: '<{' };

/**
 * Find what’s active in Markdown with each parser of the format.
 * @param {string} markdown Markdown.
 * @param {'markdown' | 'mdx' | 'mdxWithErrors'} format Format.
 * @param {TextEditorSyntax} [syntax] Registered syntax.
 * @param {string[]} [names] Names of the parsers to use. All of them by default.
 * @returns {Record<string, ActiveContent[] | undefined>} Active content by the name of the parser.
 */
const parseMarkdown = (markdown, format, syntax, names = Object.keys(PARSER_OPTIONS[format])) =>
  Object.fromEntries(
    names.map((name) => {
      const options = PARSER_OPTIONS[format][name];
      const isMdx = format === 'mdx';
      /**
       * Parse Markdown.
       * @param {string} source Markdown.
       * @returns {any} Syntax tree.
       */
      const parse = (source) => fromMarkdown(source, options);
      /** @type {{ tree: any, markdown: string }} */
      let result;

      openCount = 0;

      try {
        // MDX has no HTML blocks to misread
        result = isMdx ? { tree: parse(markdown), markdown } : parseWithTagFix(markdown, parse);
      } catch {
        return [name, undefined];
      }

      return [
        name,
        findActiveMarkdown(result.tree, result.markdown, {
          isMdx,
          syntax,
          skipsErrors: format === 'mdxWithErrors',
        }).map((item) => ({
          ...item,
          description: removeTextMarks(item.description),
        })),
      ];
    }),
  );

/**
 * Regular expression to match the line break before a line that isn’t in the same paragraph.
 */
const KRAMDOWN_BLOCK_START_REGEX = new RegExp(`(\\n(?=[ \\t]*(?:\\n|>|#|${LIST_MARKER}[ \\t])))`);

/**
 * Take the tags and the links out of what’s only a code span for kramdown, which Jekyll uses. It
 * ends a code span at any backticks that include as many as the first ones, as in `` `a`` ``, where
 * other parsers have text. Their backticks are escaped once the value is changed.
 * @param {string} markdown Markdown.
 * @returns {string} Markdown of the same length.
 * @see https://kramdown.gettalong.org/syntax.html#code-spans
 */
const hideKramdownCode = (markdown) =>
  !markdown.includes('`')
    ? markdown
    : mapOutsideCodeBlocks(markdown, (part) =>
        part
          .split(KRAMDOWN_BLOCK_START_REGEX)
          .map((paragraph) => {
            const regex = /\\[^]|`+/g;
            /** Backticks without any more of them, which aren’t looked for again. */
            const unclosed = new Set();
            let result = '';
            let position = 0;
            let match = regex.exec(paragraph);

            while (match) {
              const [marker] = match;
              const start = regex.lastIndex;

              const isText =
                marker.startsWith('\\') ||
                unclosed.has(marker) ||
                // One between spaces is only a backtick
                (marker === '`' && /^(?:^|\s)`\s/.test(paragraph.slice(Math.max(start - 2, 0))));

              const end = isText ? -1 : paragraph.indexOf(marker, start);

              if (end !== -1) {
                result +=
                  paragraph.slice(position, start) +
                  paragraph.slice(start, end).replace(/[<>[\]]|\{(?=:)/g, '.');
                position = end;
                regex.lastIndex = end + marker.length;
              } else if (!isText) {
                unclosed.add(marker);
              }

              match = regex.exec(paragraph);
            }

            return result + paragraph.slice(position);
          })
          .join(''),
      );

/**
 * Regular expression to match what comes before a block in a list item or a blockquote.
 */
const CONTAINER_PREFIX_REGEX = new RegExp(`^(?:[ \\t>]|${LIST_MARKER}(?=[ \\t]))+$`);

/**
 * Get the end of a math block. One in a list item or a blockquote ends along with it, whether
 * it’s closed or not, while the editor looks for the closing `$$` further down.
 * @param {string} mdx MDX.
 * @param {{ start: number, end: number }} token Position of the equation.
 * @returns {number} Offset.
 */
const getEquationEnd = (mdx, { start, end }) => {
  const prefix = mdx.slice(mdx.lastIndexOf('\n', start - 1) + 1, start);

  if (!mdx.startsWith('$$', start) || !CONTAINER_PREFIX_REGEX.test(prefix)) {
    return end;
  }

  const level = getBlockquoteLevel(prefix);
  let lineStart = mdx.indexOf('\n', start) + 1;

  while (lineStart && lineStart < end) {
    const nextLineStart = mdx.indexOf('\n', lineStart) + 1;
    const line = mdx.slice(lineStart, nextLineStart ? nextLineStart - 1 : undefined);
    const [markers] = /** @type {RegExpMatchArray} */ (line.match(/^[ \t>]*/));

    if (getBlockquoteLevel(markers) < level || (!!line.trim() && markers.length < prefix.length)) {
      return lineStart;
    }

    lineStart = nextLineStart;
  }

  return end;
};

/**
 * Take the braces and the angle brackets out of the equations in MDX, as a site that renders math
 * reads them as TeX, like in `$\frac{a}{b}$`, rather than as an expression or a tag. They’re found
 * the way the editor does, which leaves out code, expressions and tags with a `$` in them.
 * @param {string} mdx MDX.
 * @returns {string} MDX of the same length.
 */
const neutralizeEquations = (mdx) => {
  let index = 0;
  let result = '';

  findSyntaxTokens(mdx, withMath(mdxSyntax)).tokens.forEach((token) => {
    const { start } = token;

    if (mdx[start] === '$') {
      const end = getEquationEnd(mdx, token);

      result += mdx.slice(index, start) + mdx.slice(start, end).replace(/[{}<>]/g, '.');
      index = end;
    }
  });

  return result + mdx.slice(index);
};

/**
 * Take care of a byte order mark. The parsers leave it out, so the positions would be off. Another
 * one is text.
 * @param {string} value Value.
 * @returns {string} Value without the mark.
 */
const removeByteOrderMark = (value) => value.replace(/^\uFEFF/, '').replace(/^\uFEFF/, '\uFFFD');

/**
 * Find what’s active in MDX. An HTML comment isn’t allowed there, but some sites turn it into one
 * that is, like Docusaurus, so that’s done for the parsers that can’t read the value otherwise.
 * @param {string} mdx MDX.
 * @param {boolean} math Whether the site renders math.
 * @returns {Record<string, ActiveContent[] | undefined>} Active content by the name of the parser.
 */
const findActiveMdx = (mdx, math) => {
  /**
   * Parse MDX.
   * @param {string} value MDX.
   * @returns {Record<string, ActiveContent[] | undefined>} Active content.
   */
  const parse = (value) => parseMarkdown(math ? neutralizeEquations(value) : value, 'mdx');
  const content = parse(mdx);
  const rewritten = mdx.replace(/<!--([^]*?)-->/g, '{/* $1*/}');

  if (rewritten === mdx || Object.values(content).every((items) => !!items)) {
    return content;
  }

  const rewrittenContent = parse(rewritten);

  return Object.fromEntries(
    Object.entries(content).map(([name, items]) => [name, items ?? rewrittenContent[name]]),
  );
};

/**
 * Find what’s active in a value.
 * @param {string} source Markdown or HTML value.
 * @param {TextEditorValueFormat} format Value format.
 * @param {TextEditorSyntax} [syntax] Registered syntax of a template language in the Markdown,
 * other than MDX.
 * @param {object} [options] Options.
 * @param {boolean} [options.math] Whether the site renders math.
 * @returns {Record<string, ActiveContent[] | undefined>} Active content by the name of the parser,
 * or `undefined` for one that can’t read the value, which is only the case with MDX. For Markdown,
 * there’s also `kramdown`, with what’s active there; see {@link hideKramdownCode}. For Markdown and
 * HTML, there’s also `template`, with what’s active once all the template code has rendered as
 * nothing.
 */
export const findActiveContent = (source, format, syntax, { math = false } = {}) => {
  const value = removeByteOrderMark(source);

  if (format === 'html') {
    return { HTML: findActiveHtml(value), template: findActiveHtml(removeTemplateCode(value)) };
  }

  if (format === 'mdx') {
    return findActiveMdx(value, math);
  }

  const content = parseMarkdown(value, format, syntax);
  const rendered = removeTemplateCode(value, syntax);
  // The mark is text for kramdown and some others, so there can’t be a definition after it
  const kramdown = hideKramdownCode(source.startsWith('\uFEFF') ? `\uFFFD${value}` : value);

  return {
    ...content,
    kramdown:
      kramdown === value ? content.GFM : parseMarkdown(kramdown, format, syntax, ['GFM']).GFM,
    template: Object.values(rendered === value ? content : parseMarkdown(rendered, format)).flatMap(
      (items) => items ?? [],
    ),
  };
};

/**
 * Find what’s active in MDX that no parser can read, like with a `<br>`. It’s read as Markdown with
 * the syntax of MDX, going past what can’t be read. That can miss something, like after a backtick
 * in an expression, so it’s only for a value that can’t be rendered as MDX either.
 * @param {string} source MDX.
 * @param {object} [options] Options.
 * @param {boolean} [options.math] Whether the site renders math.
 * @returns {Record<string, ActiveContent[] | undefined>} Active content by the name of the parser.
 */
export const findActiveContentWithErrors = (source, { math = false } = {}) => {
  const mdx = removeByteOrderMark(source);

  return parseMarkdown(math ? neutralizeEquations(mdx) : mdx, 'mdxWithErrors', LENIENT_MDX_SYNTAX);
};
