/**
 * @import { MarkdownImportOptions } from '@lexical/markdown';
 */

/**
 * Options to import Markdown with. Emphasis is read as CommonMark does, as the Markdown is rendered
 * by CommonMark readers, rather than as the CJK-friendly amendment Lexical follows by default does,
 * which would read `**你好。**世界` as bold and export it with a character reference.
 * @type {MarkdownImportOptions}
 */
export const MARKDOWN_IMPORT_OPTIONS = { punctuation: 'strict-commonmark' };
