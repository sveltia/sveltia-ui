/**
 * Keeping the backslashes that make text of Liquid code or an attribute list, as used by Jekyll, in
 * Markdown.
 */

import { TEXT_ESCAPE_PLACEHOLDER } from '../placeholder-chars.js';
import { findHtmlBlockLines } from './block-structure.js';
import { mapOutsideCodeBlocks } from './code-blocks.js';
import { mapCodeSpans } from './code-spans.js';
import { LINK_DESTINATION_REGEX } from './custom-syntax/tokens.js';

/**
 * Regular expression to match a backslash that keeps two characters from starting Liquid code. One
 * before both of them doesn’t, as Liquid knows no escapes. Also one that keeps an attribute list of
 * kramdown, like `\{: .class}`, from being one.
 */
const ESCAPE_REGEX = /(?<=\{)\\(?=[{%])|(?<=(?<!\\)(?:\\\\)*)\\(?=\{:)/g;
/**
 * Regular expression to match a `{` that is only kept from starting Liquid code by the way the next
 * character is written.
 */
const DESTINATION_BRACE_REGEX = /\{(?=\\[{%]|&#(?:0*(?:123|37)|[xX]0*(?:7[bB]|25));)/g;
/**
 * Global version of {@link LINK_DESTINATION_REGEX}.
 */
const LINK_DESTINATIONS_REGEX = new RegExp(LINK_DESTINATION_REGEX.source, 'g');

/**
 * Apply a function to the text in a Markdown string, other than code and HTML blocks, in which a
 * backslash is literal.
 * @param {string} value Markdown.
 * @param {(text: string) => string} callback Function that returns a processed piece of text.
 * @returns {string} Processed Markdown.
 */
export const mapMarkdownText = (value, callback) =>
  mapOutsideCodeBlocks(value, (part) => {
    const lines = part.split('\n');
    const htmlBlockLines = part.includes('<') ? findHtmlBlockLines(lines) : [];
    /** @type {string[]} */
    const output = [];
    let start = 0;

    while (start < lines.length) {
      const isHtml = !!htmlBlockLines[start];
      let end = start + 1;

      while (end < lines.length && !!htmlBlockLines[end] === isHtml) {
        end += 1;
      }

      const text = lines.slice(start, end).join('\n');

      output.push(isHtml ? text : mapCodeSpans(text, { outside: callback }));
      start = end;
    }

    return output.join('\n');
  });

/**
 * Put a placeholder before each backslash that keeps text like `{\{ a }}` from being Liquid code,
 * so it’s kept as written. Lexical would remove it otherwise. In the destination of a link, which
 * can’t have a placeholder, the brace is encoded instead. An HTML block is kept as written anyway.
 * @param {string} value Markdown.
 * @returns {string} Processed Markdown.
 */
export const markEscapedLiquid = (value) =>
  !/\{(?:\\|&#)|\\\{:/.test(value)
    ? value
    : mapMarkdownText(value, (text) =>
        text
          .replace(LINK_DESTINATIONS_REGEX, (destination) =>
            destination.replace(DESTINATION_BRACE_REGEX, '%7B'),
          )
          .replace(ESCAPE_REGEX, `${TEXT_ESCAPE_PLACEHOLDER}$&`),
      );
