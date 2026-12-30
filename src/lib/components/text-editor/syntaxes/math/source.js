/**
 * Reading and writing the Markdown of an equation and what’s around it.
 */

import { hasUnsafeLink } from '../../conversion/link-safety.js';
import { hasActiveAttributeList } from '../../conversion/markdown/attribute-lists.js';
import { ATX_HEADING_REGEX, TABLE_ROW_REGEX } from '../../conversion/markdown/block-structure.js';
import { getBlockquoteLevel, LIST_MARKER } from '../../conversion/markdown/syntax.js';

/**
 * Regular expression to match what a line of Markdown starts with in a blockquote or a list item.
 */
const CONTAINER_PREFIX_REGEX = new RegExp(`^(?:[ \\t]*>)*[ \\t]*(?:${LIST_MARKER}[ \\t]+)*`);

/**
 * Join the lines of an equation that goes in a heading or a table cell, which can only have one.
 * @param {string} source Source.
 * @returns {string} Source.
 */
export const joinLines = (source) => source.replace(/\s*\n\s*/g, ' ');

/**
 * Put a space after each `<` in an equation that could be the start of a tag, a comment or an
 * autolink, which makes no difference in TeX. Math is saved as is, and a site that doesn’t read it
 * would take it for HTML, which can end after the equation.
 * @param {string} source Source.
 * @returns {string} Source.
 */
export const separateLessThan = (source) => source.replace(/<(?=[!?/_:\p{L}])/gu, '< ');

/**
 * Check if an equation has what would run a script on a site that doesn’t read math: a link, or an
 * attribute list of kramdown.
 * @param {string} source Source.
 * @returns {boolean} Result.
 */
export const isUnsafeMath = (source) => hasUnsafeLink(source) || hasActiveAttributeList(source);

/**
 * Markdown around an equation in the source.
 * @typedef {object} RawContext
 * @property {string} prefix What the lines after the first of an equation start with, like the `>`
 * of a blockquote.
 * @property {boolean} isTableRow Whether it’s in a table row.
 * @property {boolean} isSingleLine Whether it’s in a block that can only have one line.
 */

/**
 * Get the Markdown around the given place in the source, which an equation there has to fit in.
 * @param {string} value Source.
 * @param {number} index Index.
 * @returns {RawContext} Context.
 */
export const getRawContext = (value, index) => {
  const lineStart = value.slice(0, index).lastIndexOf('\n') + 1;
  const [line] = value.slice(lineStart).split('\n');
  const [markers] = /** @type {RegExpExecArray} */ (CONTAINER_PREFIX_REGEX.exec(line));
  const content = line.slice(markers.length);
  const isTableRow = TABLE_ROW_REGEX.test(content);

  return {
    // A list marker is only on the first line, and is replaced with indentation below it
    prefix: markers.replace(/[^>\t]/g, ' '),
    isTableRow,
    isSingleLine: isTableRow || ATX_HEADING_REGEX.test(content),
  };
};

/**
 * Take the Markdown around an equation in the source off it.
 * @param {string} source Source of the equation.
 * @param {RawContext} context Markdown around it.
 * @returns {string} Equation as the app gets it.
 */
export const unwrapSource = (source, { prefix, isTableRow }) => {
  const depth = getBlockquoteLevel(prefix);
  const pattern = depth ? `\\n(?:[ \\t]*>){1,${depth}}[ \\t]?` : `\\n${prefix}`;
  const unquoted = prefix ? source.replace(new RegExp(pattern, 'g'), '\n') : source;

  return isTableRow ? unquoted.replaceAll('\\|', '|') : unquoted;
};

/**
 * Put the equation from the app in the Markdown around it.
 * @param {string} source Equation.
 * @param {RawContext} context Markdown around it.
 * @returns {string} Source.
 */
export const wrapSource = (source, { prefix, isTableRow, isSingleLine }) => {
  if (!isSingleLine) {
    return source.replaceAll('\n', `\n${prefix}`);
  }

  const line = joinLines(source);

  return isTableRow ? line.replaceAll('|', '\\|') : line;
};

/**
 * Put the source of a block equation in a blockquote or list item on lines of its own, apart from
 * any text before and after it.
 * @param {string} source Source, its lines after the first already starting with the prefix.
 * @param {object} range Place the source goes.
 * @param {string} range.value Markdown.
 * @param {number} range.start Start index.
 * @param {number} range.end End index.
 * @param {string} range.prefix What a new line starts with.
 * @returns {string} Source with line breaks.
 */
export const addLineBreaks = (source, { value, start, end, prefix }) => {
  const before = value.slice(value.slice(0, start).lastIndexOf('\n') + 1, start);
  const [after] = value.slice(end).split('\n');

  return [
    before.replace(CONTAINER_PREFIX_REGEX, '').trim() ? `\n${prefix}` : '',
    source,
    after.trim() ? `\n${prefix}` : '',
  ].join('');
};

/**
 * Indent the lines of a new block equation like those of the one it replaces, such as one in a list
 * item.
 * @param {string} source New source.
 * @param {string} oldSource Source it replaces.
 * @returns {string} Source.
 */
export const keepIndent = (source, oldSource) => {
  const indent = /\n([ \t]+)\$\$$/.exec(oldSource)?.[1];

  return indent && !source.includes(`\n${indent}$$`)
    ? source.replaceAll('\n', `\n${indent}`)
    : source;
};
