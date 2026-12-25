/**
 * Line breaks in the table cells, which are written as break tags, as a table row is a single line.
 * They used to be written as `\n`, like in Lexical, so that’s still read as a line break.
 * @see https://github.com/facebook/lexical/issues/9323
 */

import {
  $createLineBreakNode as createLineBreakNode,
  $getState as getState,
  $isLineBreakNode as isLineBreakNode,
  $setState as setState,
  createState,
  LineBreakNode,
} from 'lexical';

import { readMathToken } from '../../syntaxes/math/token.js';
import { mapCodeSpans } from '../markdown/code-spans.js';
import { decodeSyntax, GLOBAL_MASKED_SYNTAX_REGEX } from '../markdown/custom-syntax/mask.js';
import { IMAGE_SOURCE, LINK_RESOURCE_SOURCE } from '../markdown/link-image-syntax.js';
import { INLINE_HTML_REGEX, UNESCAPED_LOOKBEHIND } from '../markdown/syntax.js';
import { LEGACY_LINE_BREAK_PLACEHOLDER } from '../placeholder-chars.js';

/**
 * @import { TextMatchTransformer } from '@lexical/markdown';
 */

/**
 * Regular expression to match a break tag without attributes, like `<br>` or `<BR />`.
 */
const BREAK_TAG_REG_EXP = /^<br *\/?>$/i;
/**
 * Regular expression to match a break tag that’s valid in MDX, where it has to be closed, and
 * where `<BR />` is a component.
 */
const MDX_BREAK_TAG_REG_EXP = /^<br *\/>$/;
/**
 * Stand-in for a line break written as `\n`; see {@link encodeCellLineBreaks}.
 */
const LEGACY_BREAK_TAG = `<br${LEGACY_LINE_BREAK_PLACEHOLDER}>`;

/**
 * Regular expression to match {@link LEGACY_BREAK_TAG} that hasn’t been imported as a line break,
 * like in a link URL, along with the escape added to it on export. Backslashes in pairs before it
 * are captured, as they’re escaped ones, like those in the source of a component.
 */
const LEFT_LEGACY_BREAK_TAG_REG_EXP = new RegExp(
  String.raw`(?<!\\)((?:\\\\)*)\\?${LEGACY_BREAK_TAG}`,
  'g',
);

/**
 * Source of a regular expression to match a break tag or {@link LEGACY_BREAK_TAG} that isn’t
 * escaped.
 */
const IMPORTED_BREAK_TAG = `(?=<)${UNESCAPED_LOOKBEHIND}(?:${LEGACY_BREAK_TAG}|<[Bb][Rr] *\\/?>)`;
/**
 * Global regular expression to match {@link IMPORTED_BREAK_TAG}.
 */
const GLOBAL_IMPORTED_BREAK_TAG_REG_EXP = new RegExp(IMPORTED_BREAK_TAG, 'g');
/**
 * Regular expression to match `\n` in a cell, which stands for a line break unless its backslash is
 * escaped, like `\\n`. The lookahead comes first, so the lookbehind is only tried before a `\n`.
 */
const CELL_LINE_BREAK_REG_EXP = new RegExp(String.raw`(?=\\n)${UNESCAPED_LOOKBEHIND}\\n`, 'g');

/**
 * Regular expression to match what is left as is: inline HTML, an image, or the destination and the
 * title of a link. Or `\n` that stands for a line break; see {@link CELL_LINE_BREAK_REG_EXP}.
 */
const SOURCE_OR_CELL_LINE_BREAK_REG_EXP = new RegExp(
  [
    INLINE_HTML_REGEX.source,
    `(?=!)${UNESCAPED_LOOKBEHIND}${IMAGE_SOURCE}`,
    String.raw`(?=\()(?<=${UNESCAPED_LOOKBEHIND}\])${LINK_RESOURCE_SOURCE}`,
    CELL_LINE_BREAK_REG_EXP.source,
  ].join('|'),
  'g',
);

/* cspell:disable */
/**
 * Regular expression to match a TeX command that starts with `n`, as supported by KaTeX or MathJax.
 * Any other word after `\n` in math is taken for text after a line break, like in `US$\nCA$`.
 */
const TEX_COMMAND_REG_EXP = new RegExp(
  `^\\\\(?:${[
    'nabla|natural|natnums|ncong|ne|nearrow|neg|neq|newcommand|newline|nexists|ngeq|ngeqq|ngeqslant',
    'ngtr|ni|nleftarrow|nLeftarrow|nleftrightarrow|nLeftrightarrow|nleq|nleqq|nleqslant|nless|nmid',
    'nobreak|nobreakspace|nolimits|nonumber|normalsize|not|notag|notin|notni|nparallel|nprec',
    'npreceq|nrightarrow|nRightarrow|nshortmid|nshortparallel|nsim|nsubseteq|nsubseteqq|nsucc',
    'nsucceq|nsupseteq|nsupseteqq|ntriangleleft|ntrianglelefteq|ntriangleright|ntrianglerighteq',
    'nu|nvdash|nvDash|nVdash|nVDash|nwarrow|negmedspace|negthickspace|negthinspace',
  ].join('|')})(?![A-Za-z])`,
);
/* cspell:enable */

/**
 * Replace each `\n` that stands for a line break in the given text. It’s literal in inline HTML, an
 * image, and the destination and the title of a link, and in TeX math, where it starts a command
 * like `\nu` or `\neq`. Math is found here even if the editor doesn’t have the `math` option, as
 * it’s plain text then.
 * @param {string} text Text outside inline code.
 * @param {string} replacement Replacement.
 * @returns {string} Text.
 */
const replaceLineBreaks = (text, replacement) => {
  /** Index after the last math found, and the index to look for more math from. */
  let mathEnd = 0;
  let mathIndex = 0;

  /**
   * Check if the given index is within math. The indexes have to be given in order.
   * @param {number} index Index.
   * @returns {boolean} Result.
   */
  const isInMath = (index) => {
    while (mathIndex < index) {
      const char = text[mathIndex];
      const token = char === '$' ? readMathToken(text, mathIndex) : null;

      if (token) {
        mathEnd = token.end;
        mathIndex = mathEnd;
      } else {
        // An escaped `$` doesn’t start math
        mathIndex += char === '\\' ? 2 : 1;
      }
    }

    return index < mathEnd;
  };

  return text.replace(SOURCE_OR_CELL_LINE_BREAK_REG_EXP, (match, ...args) => {
    // The index comes after the captured strings
    const index = /** @type {number} */ (args.find((arg) => typeof arg === 'number'));

    if (
      match !== '\\n' ||
      (TEX_COMMAND_REG_EXP.test(text.slice(index, index + 20)) && isInMath(index))
    ) {
      return match;
    }

    return replacement;
  });
};

/**
 * State of a line break node holding the break tag it was imported from, so it’s written the same
 * way.
 */
const breakTagState = createState('suiTableBreakTag', {
  /**
   * Parse the state value.
   * @param {unknown} value Value.
   * @returns {string} Break tag, or an empty string.
   */
  parse: (value) => (typeof value === 'string' && BREAK_TAG_REG_EXP.test(value) ? value : ''),
});

/**
 * Get the break tag written for a line break.
 * @param {boolean} isMdx Whether the format is MDX, where a tag has to be closed.
 * @returns {string} Break tag.
 */
export const getBreakTag = (isMdx) => (isMdx ? '<br />' : '<br>');

/**
 * Create the transformer for the line breaks in a table cell, which can only be written as break
 * tags. It comes before the line break export of Lexical, so the Markdown of a hard line break,
 * like a backslash, isn’t written before the tag, which would escape it.
 * @param {boolean} isMdx Whether the format is MDX.
 * @returns {TextMatchTransformer} Transformer.
 */
export const createLineBreakTransformer = (isMdx) => ({
  dependencies: [LineBreakNode],
  /**
   * Export a node.
   * @param {Parameters<NonNullable<TextMatchTransformer['export']>>[0]} node Node.
   * @returns {string | null} Break tag, or `null` for any other node.
   */
  export: (node) => {
    if (!isLineBreakNode(node)) {
      return null;
    }

    const tag = getState(node, breakTagState);

    // A tag copied from a Markdown editor may not be valid in MDX
    if (tag && (!isMdx || MDX_BREAK_TAG_REG_EXP.test(tag))) {
      return tag;
    }

    return getBreakTag(isMdx);
  },
  importRegExp: new RegExp(IMPORTED_BREAK_TAG),
  // Never used as a shortcut
  regExp: /(?!)/,
  /**
   * Replace the tag with a line break.
   * @param {Parameters<NonNullable<TextMatchTransformer['replace']>>[0]} node Text node with the
   * matched text.
   * @param {RegExpMatchArray} match Match, with the tag.
   */
  replace: (node, [tag]) => {
    node.replace(
      setState(createLineBreakNode(), breakTagState, tag === LEGACY_BREAK_TAG ? '' : tag),
    );
  },
  type: 'text-match',
});

/**
 * Make the regular expression of an editor component read a break tag like the end of a line, so a
 * pattern with an open end, like `@(\S+)`, or one followed by whitespace, like `@(\w+)(?=\s|$)`,
 * ends there. A tag within delimiters, like `[[a<br>b]]`, is part of the match.
 * @param {RegExp} regExp Regular expression without the `g` flag.
 * @returns {RegExp} Regular expression.
 */
const createLineRegExp = (regExp) => {
  /**
   * Match the text.
   * @param {string} text Text.
   * @returns {RegExpMatchArray | null} Match.
   */
  const matchText = (text) => {
    const match = regExp.exec(text);
    const breaks = [...text.matchAll(GLOBAL_IMPORTED_BREAK_TAG_REG_EXP)];

    if (!breaks.length) {
      return match;
    }

    // Whitespace of the same length, so the indexes stay the same
    const lineMatch = regExp.exec(
      text.replace(GLOBAL_IMPORTED_BREAK_TAG_REG_EXP, (tag) => '\n'.padEnd(tag.length)),
    );

    if (!lineMatch || (match && match.index < lineMatch.index)) {
      return match;
    }

    const { index: start } = lineMatch;
    const end = start + lineMatch[0].length;
    const hasBreak = breaks.some(({ index, 0: tag }) => index < end && index + tag.length > start);

    return hasBreak ? match : Object.assign(lineMatch, { input: text });
  };

  // Lexical calls either of these
  return Object.assign(new RegExp(regExp), { exec: matchText, [Symbol.match]: matchText });
};

/**
 * Make the given transformer, like that of an editor component, get and write a `\n` as is instead
 * of the stand-in for a line break; see {@link encodeCellLineBreaks}.
 * @param {TextMatchTransformer} transformer Transformer.
 * @returns {TextMatchTransformer} Transformer.
 */
export const keepLineBreakSource = (transformer) => {
  const { export: exportNode, importRegExp, replace } = transformer;

  return {
    ...transformer,
    export:
      exportNode &&
      ((...args) => {
        const markdown = exportNode(...args);

        // Not only outside math or HTML, as what’s around it in the cell can make it another thing
        return markdown && markdown.replace(CELL_LINE_BREAK_REG_EXP, LEGACY_BREAK_TAG);
      }),
    importRegExp: importRegExp && createLineRegExp(importRegExp),
    replace:
      replace &&
      ((node, match) => {
        if (!match[0].includes(LEGACY_BREAK_TAG)) {
          return replace(node, match);
        }

        /**
         * Restore each `\n`.
         * @param {string | undefined} text Text, or `undefined` for a group that didn’t match.
         * @returns {any} Text.
         */
        const restore = (text) => text?.replaceAll(LEGACY_BREAK_TAG, '\\n');
        const { groups } = match;

        node.setTextContent(restore(node.getTextContent()));

        return replace(
          node,
          /** @type {RegExpMatchArray} */ (
            Object.assign(match.map(restore), {
              index: match.index,
              input: match.input,
              groups:
                groups &&
                Object.fromEntries(
                  Object.entries(groups).map(([name, value]) => [name, restore(value)]),
                ),
            })
          ),
        );
      }),
  };
};

/**
 * Prepare the line breaks in the Markdown of a cell for the import. A `\n` is a line break, except
 * within inline code, inline HTML or math, where it’s literal, or after an escaped backslash. It’s
 * turned into a tag, so the formatting around it is read.
 * @param {string} markdown Markdown of the cell.
 * @param {boolean} hasTransformers Whether there are transformers to read the tag. Without any, a
 * `\n` is turned into a newline instead.
 * @returns {string} Markdown to import with {@link createLineBreakTransformer}.
 */
export const encodeCellLineBreaks = (markdown, hasTransformers) => {
  // A break tag is syntax in MDX, so it has been hidden from the import
  const unmasked = markdown.replace(GLOBAL_MASKED_SYNTAX_REGEX, (match, letters) => {
    const source = decodeSyntax(letters);

    return MDX_BREAK_TAG_REG_EXP.test(source) ? source : match;
  });

  const lineBreak = hasTransformers ? LEGACY_BREAK_TAG : '\n';

  return mapCodeSpans(unmasked, {
    /**
     * Replace each `\n` with a line break.
     * @param {string} text Text outside inline code.
     * @returns {string} Text.
     */
    outside: (text) => replaceLineBreaks(text, lineBreak),
  });
};

/**
 * Finish the line breaks in the Markdown exported from a cell, which can have several blocks. A
 * backslash followed by `n` in text, like that in `C:\new`, is escaped, so it’s not read as a line
 * break; it means the same in Markdown. Inline code, inline HTML and math are left as is, as `\n`
 * is literal there.
 * @param {string} markdown Markdown exported with {@link createLineBreakTransformer}.
 * @param {string} breakTag Tag written between the blocks.
 * @returns {string} Markdown on a single line.
 */
export const decodeCellLineBreaks = (markdown, breakTag) =>
  mapCodeSpans(markdown, {
    /**
     * Escape each `\n`.
     * @param {string} text Text outside inline code.
     * @returns {string} Text.
     */
    outside: (text) => replaceLineBreaks(text.replace(/\n\n?/g, breakTag), '\\\\n'),
  })
    // A code span can’t have a newline, unless its backticks are in different blocks
    .replace(/\n\n?/g, breakTag)
    .replace(LEFT_LEGACY_BREAK_TAG_REG_EXP, '$1\\n');
