/**
 * Keeping text that looks like a link reference definition from becoming one.
 */

import { PARAGRAPH_LINE_PLACEHOLDER } from '../placeholder-chars.js';
import { mapOutsideCodeBlocks } from './code-blocks.js';
import { findParagraphs } from './hidden-tags.js';
import { DEFINITION_LABEL, FOOTNOTE_LABEL, LIST_MARKER } from './syntax.js';

/**
 * Regular expression to match text that starts like a link reference definition.
 */
const DEFINITION_LINE_REGEX = new RegExp(`^(?!\\[\\^)${DEFINITION_LABEL}`);

/**
 * Regular expression to match the markers of the list items or the label of the footnote a line
 * starts with.
 */
const ITEM_START_REGEX = new RegExp(
  `^[ \\t]*(?:(?:${LIST_MARKER}(?:[ \\t]+|$))+|${FOOTNOTE_LABEL}[ \\t]*)`,
);

/**
 * Mark the lines of paragraphs that start like a link reference definition, which would become one
 * without the lines above. That can be in a blockquote, a list item or a footnote as well.
 * So are those of an HTML block.
 * @param {string} value Markdown string to process.
 * @returns {string} Processed Markdown string.
 * @see https://spec.commonmark.org/0.31.2/#link-reference-definitions
 */
export const markDefinitionLines = (value) => {
  if (!/\n[ \t>]*\[(?!\^)[^\n]*\]:/.test(value)) {
    return value;
  }

  return mapOutsideCodeBlocks(value, (part) => {
    const lines = part.split('\n');
    const { contents, paragraphs } = findParagraphs(lines);

    /**
     * Mark a line. The placeholder goes right before the label, wherever the text starts.
     * @param {number} index Index of the line.
     * @param {string} text Text of the line.
     */
    const markLine = (index, text) => {
      const line = lines[index];
      const start = line.length - text.length;

      lines[index] = line.slice(0, start) + PARAGRAPH_LINE_PLACEHOLDER + line.slice(start);
    };

    paragraphs.forEach(({ indexes, isCode, isHtml }) => {
      // Each line of an HTML block is on its own here, and there’s always a tag above the others
      if (isHtml) {
        const [index] = indexes;
        const text = contents[index].trimStart();

        if (index && contents[index - 1].trim() && DEFINITION_LINE_REGEX.test(text)) {
          markLine(index, text);
        }
      }

      if (isCode) {
        return;
      }

      // Whether there’s text above the line, rather than nothing or a definition, which can go on
      // over lines, and another one can follow
      let hasText = false;

      indexes.forEach((index) => {
        const content = contents[index];
        const [marker] = content.match(ITEM_START_REGEX) ?? [];
        const text = content.slice(marker?.length ?? 0).trimStart();
        const isDefinition = DEFINITION_LINE_REGEX.test(text);

        if (marker !== undefined || index === indexes[0]) {
          hasText = !!text && !isDefinition;
        } else if (hasText && isDefinition) {
          markLine(index, text);
        } else if (/^(?:=+|-+)$/.test(text.trimEnd())) {
          // The text above is a heading
          hasText = false;
        }
      });
    });

    return lines.join('\n');
  });
};
