/**
 * Marks put in the Markdown while it’s exported, to look at a part of it once the whole is there.
 * They’re removed before the Markdown is used.
 */

/**
 * Create the key that starts the marks of one kind. It’s random, so a user can’t have it in their
 * text.
 * @param {'\uFDD0' | '\uFDD1'} delimiter Character that starts and ends the marks. What’s in a mark
 * can’t have it.
 * @returns {string} Key.
 */
export const createMarkKey = (delimiter) => `${delimiter}${crypto.randomUUID()}`;

/**
 * Write a mark, or the source of a regular expression to match one.
 * @param {string} key Key created with {@link createMarkKey}.
 * @param {string} [content] What’s in the mark, or the source to match it.
 * @returns {string} Mark or source.
 */
export const writeMark = (key, content = '') => `${key}${content}${key[0]}`;

/**
 * Regular expression to match a mark of any kind.
 */
export const ANY_MARK_REGEX = /([\uFDD0\uFDD1])[\da-f]{8}-[\da-f-]{27}[^\uFDD0\uFDD1\n]*\1/g;
