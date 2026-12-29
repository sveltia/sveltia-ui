/**
 * Writing inline code that kramdown would read in another way with single backticks.
 */

import { createState, $getState as getState, $setState as setState } from 'lexical';
import { getBlock, getInlineNodes, isInlineCode } from '../nodes.js';
import { getCacheKey, getOrCacheResult } from './export-cache.js';

/**
 * @import { ElementNode, LexicalNode, TextNode } from 'lexical';
 */

/**
 * State of inline code that starts with whitespace holding its text in the imported Markdown, after
 * one backtick if it was written with single ones, or else two, so it’s exported as it was, unless
 * it’s edited.
 */
const importedCodeState = createState('suiImportedCode', {
  /**
   * Ignore the value in JSON.
   * @returns {string} Empty string.
   */
  parse: () => '',
});

/**
 * Check what the inline code in the same block as the given node has.
 * @param {LexicalNode} node Node.
 * @returns {{ isActive: boolean, hasPipe: boolean }} Whether there’s inline code with what could be
 * live if it weren’t code, and whether any of it has a pipe.
 */
export const checkCodeInBlock = (node) => {
  const block = getBlock(node);

  return !block
    ? { isActive: false, hasPipe: false }
    : getOrCacheResult(getCacheKey('code', block.getKey()), () => {
        const codes = getInlineNodes(block)
          .filter(isInlineCode)
          .map((child) => child.getTextContent())
          .filter((text) => /[<[{]/.test(text));

        return { isActive: !!codes.length, hasPipe: codes.some((text) => text.includes('|')) };
      });
};

/**
 * Check if the given inline code has to be written with double backticks: kramdown takes a single
 * backtick between whitespace, or at the start of a line or a table cell, for text, so the code,
 * or any other after it, would be read as Markdown.
 * @param {TextNode} node Inline code.
 * @returns {boolean} Result.
 */
export const needsDoubleBackticks = (node) => {
  const text = node.getTextContent();
  const previous = node.getPreviousSibling();

  return (
    /^\s/.test(text) &&
    !text.includes('`') &&
    // The GFM parser of kramdown reads struck text on its own, so the code can be at its start
    (!previous ||
      node.hasFormat('strikethrough') ||
      /(?:^|[\s|])$/.test(previous.getTextContent())) &&
    getState(node, importedCodeState) !== `\`${text}` &&
    checkCodeInBlock(node).isActive
  );
};

/**
 * Check if the given inline code can be in a table in kramdown, where it’s written again with
 * single backticks before it’s read, so {@link needsDoubleBackticks double ones} don’t help. A pipe
 * in any line makes a table. Code imported as it is was like that already.
 * @param {TextNode} node Inline code that needs double backticks.
 * @returns {boolean} Result.
 */
const isInKramdownTable = (node) => {
  const block = /** @type {ElementNode} */ (getBlock(node));

  return (
    getState(node, importedCodeState) !== `\`\`${node.getTextContent()}` &&
    getOrCacheResult(
      getCacheKey('pipe', block.getKey()),
      () =>
        block.getParent()?.getType() === 'tablecell' ||
        getInlineNodes(block).some(
          (child) => !isInlineCode(child) && child.getTextContent().includes('|'),
        ),
    )
  );
};

/**
 * Get the text of the given inline code with any line break as a space, as in a code span. One at
 * the start of a line could start a block.
 * @param {TextNode} node Inline code.
 * @returns {string} Text.
 */
const getCodeText = (node) => node.getTextContent().replace(/\r\n?|\n/g, ' ');

/**
 * Write inline code as HTML, with every punctuation mark as a character reference, so it reads the
 * same whether what’s in an HTML element is read as Markdown or not.
 * @param {TextNode} node Inline code.
 * @param {string} markdown Markdown exported from the node, which can have the syntax of the other
 * formats around the code.
 * @returns {string} Markdown.
 */
export const writeCodeAsHtml = (node, markdown) => {
  const code = getCodeText(node).replace(/[!-/:-@[-`{-~]/g, (char) => `&#${char.charCodeAt(0)};`);

  return markdown.replace(/`[^]*`/, () => `<code>${code}</code>`);
};

/**
 * Write inline code that needs double backticks; see {@link needsDoubleBackticks}. Code that is
 * only whitespace can’t be padded, as the padding would be a part of it.
 * @param {TextNode} node Inline code.
 * @param {string} markdown Markdown exported from the node.
 * @returns {string} Markdown.
 */
export const writeDoubleBackticks = (node, markdown) =>
  !node.getTextContent().trim() || isInKramdownTable(node)
    ? writeCodeAsHtml(node, markdown)
    : markdown.replace(/`[^`]*`/, () => `\`\` ${getCodeText(node)} \`\``);

/**
 * Remember how the inline code that starts with whitespace was written in the imported Markdown.
 * Called within an editor update.
 * @param {LexicalNode[]} nodes Imported nodes.
 * @param {string} source Imported Markdown.
 */
export const $rememberBackticks = (nodes, source) => {
  const singleBacktickCodes = new Set(
    [...source.matchAll(/(?<!`)`(?=(\s+[^`]*)`(?!`))/g)].map(([, text]) => text),
  );

  nodes.filter(isInlineCode).forEach((node) => {
    const text = node.getTextContent();

    if (/^\s/.test(text)) {
      setState(node, importedCodeState, `${singleBacktickCodes.has(text) ? '`' : '``'}${text}`);
    }
  });
};
