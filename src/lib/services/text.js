// cspell:ignore Zyyy Zinh Grek Hebr Syrc

/**
 * Text normalization shared by search filtering and type-ahead.
 */

/**
 * Scripts whose diacritics are left out of a search, along with the marks shared between scripts
 * (`Zyyy` and `Zinh`). In Japanese or an Indic script, what Unicode calls a diacritic makes
 * another letter or sound, like `パ` and `ハ`, so those are kept.
 */
const FOLDED_SCRIPTS = ['Latn', 'Grek', 'Cyrl', 'Arab', 'Hebr', 'Syrc', 'Zyyy', 'Zinh'];

/**
 * Diacritic characters regex for normalization. We use a regex instead of `Intl` APIs for better
 * performance, since `transliterate` is slow and we only need basic normalization.
 */
const DIACRITIC_RE = new RegExp(
  `(?=[${FOLDED_SCRIPTS.map((script) => `\\p{scx=${script}}`).join('')}])\\p{Diacritic}`,
  'gu',
);

/**
 * A kana followed by a voicing mark, as the decomposition leaves it.
 */
const VOICED_KANA_RE = /.[\u3099\u309A]/gu;

/**
 * Fold the given string for comparison: strip diacritics and convert to lower case, keeping
 * whitespace as is.
 * @internal
 * @param {string} value Original value.
 * @returns {string} Folded value.
 */
export const fold = (value) =>
  value
    .normalize('NFD')
    .replace(DIACRITIC_RE, '')
    // Compose the voiced kana again, or `ハ` would be found in `パ`. Not the whole string, as
    // decomposed Hangul lets a syllable being typed match
    .replace(VOICED_KANA_RE, (kana) => kana.normalize('NFC'))
    .toLocaleLowerCase();

/**
 * Normalize the given string for search value comparison. Since `transliterate` is slow, we only
 * apply basic normalization.
 * @internal
 * @param {string} value Original value.
 * @returns {string} Normalized value.
 * @todo Move this to `@sveltia/utils`.
 */
export const normalize = (value) => fold(value.trim());

/**
 * Split the given search terms into the normalized terms that a value must all contain to match.
 * @internal
 * @param {string} searchTerms Search terms, separated by whitespace.
 * @returns {string[]} Normalized terms. Empty if there are none, which every value matches.
 */
export const getSearchTerms = (searchTerms) => {
  const terms = normalize(searchTerms);

  return terms ? terms.split(/\s+/) : [];
};

/**
 * Check whether the given value matches every search term. This is what `<Listbox>` filters its
 * options by, and what `<Combobox>` counts its options by before they are rendered.
 * @internal
 * @param {string} normalizedValue Value already passed through {@link normalize}.
 * @param {string[]} terms Terms from {@link getSearchTerms}.
 * @returns {boolean} Result.
 */
export const matchesSearchTerms = (normalizedValue, terms) =>
  terms.every((term) => normalizedValue.includes(term));

/**
 * Get the visible label of a member of a composite widget, as used for type-ahead: the `data-label`
 * attribute, or else the text of its `.label` element rather than the whole text, which would take
 * in icon ligature names.
 * @internal
 * @param {HTMLElement} element Member element.
 * @param {object} [options] Options.
 * @param {boolean} [options.textFallback] Whether to fall back to the element’s whole text when it
 * has neither. A tree item holds its child items, whose text must not be taken for its own, so the
 * tree turns this off.
 * @returns {string} Label, which is empty if none is found.
 */
export const getItemLabel = (element, { textFallback = true } = {}) =>
  element.dataset.label ??
  element.querySelector('.label')?.textContent ??
  (textFallback ? (element.textContent ?? '') : '');
