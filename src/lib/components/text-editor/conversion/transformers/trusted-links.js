/**
 * Keeping track of the link URLs and titles the editors of the page have from their Markdown or
 * from the user. Both are saved as they are, so pasted ones can’t have the syntax of a template
 * language, which the site would run.
 */

/**
 * URLs and titles.
 * @type {Set<string>}
 */
const trustedLinkParts = new Set();

/**
 * Trust the given URL or title.
 * @param {string | null | undefined} part URL or title.
 */
export const trustLinkPart = (part) => {
  if (part) {
    trustedLinkParts.add(part);
  }
};

/**
 * Check if the given URL or title is trusted.
 * @param {string} part URL or title.
 * @returns {boolean} Result.
 */
export const isTrustedLinkPart = (part) => trustedLinkParts.has(part);

/**
 * Whether Markdown is being imported.
 */
let isImporting = false;

/**
 * Run an import of Markdown, whose links are trusted.
 * @template T
 * @param {() => T} $import Function that runs the import.
 * @returns {T} Result of the function.
 */
export const withLinkTrust = ($import) => {
  isImporting = true;

  try {
    return $import();
  } finally {
    isImporting = false;
  }
};

/**
 * Check if Markdown is being imported, whose links are trusted, unlike typed ones.
 * @returns {boolean} Result.
 */
export const isImportingTrustedLinks = () => isImporting;
