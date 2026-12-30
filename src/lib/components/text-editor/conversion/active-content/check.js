/**
 * Checking that a change made in the rich text mode doesn’t make anything active that was inert in
 * the imported value, like a tag in code. The conversion is meant to make sure of that, so anything
 * found here that the user hasn’t added is a bug in it. See `hold.svelte.js` for what’s done then.
 */

import { $getRoot as getRoot, $isElementNode as isElementNode } from 'lexical';

/**
 * @import { LexicalEditor, LexicalNode } from 'lexical';
 * @import { TextEditorComponent, TextEditorSyntax, TextEditorValueFormat } from '#lib/typedefs.js';
 * @import { ActiveContent, Escaping } from './inventory.js';
 */

/**
 * Value to check.
 * @typedef {object} CheckTarget
 * @property {string} source Value imported to the editor.
 * @property {string} value Value exported from it after a change.
 * @property {string[]} [trustedValues] Values of the editor components, which can have something
 * active on purpose, like an embedded video.
 * @property {string[]} [approvedValues] Values with something active the user has agreed to.
 */

/**
 * Regular expression to match what there is in any value with something active: a tag, an
 * expression or an attribute list, or the URL of a link or a definition.
 */
const SYNTAX_REGEX = /[<{]|\][(:]/;
/**
 * Regular expression to match a line that can start a module in MDX. There can be a byte order mark
 * before the first one.
 */
const MODULE_REGEX = /^\uFEFF?[ \t]*(?:import|export)\b/m;
/**
 * Module with the parsers, once it’s loaded.
 * @type {typeof import('./parsers.js') | undefined}
 */
let parsers;

/**
 * Load the parsers, which the check can’t do without. An editor does so along with its first
 * import, so a value can hardly ever be changed before they’re there.
 * @returns {Promise<void>} Nothing.
 */
export const loadParsers = async () => {
  parsers ??= await import('./parsers.js');
};

/**
 * Check if the parsers are there.
 * @returns {boolean} Result.
 */
export const hasParsers = () => !!parsers;

/**
 * Check if a value can have anything active, which is quick, unlike reading it.
 * @param {string} value Value.
 * @param {object} [options] Options.
 * @param {TextEditorValueFormat} [options.format] Value format.
 * @param {TextEditorSyntax} [options.syntax] Registered syntax, if any, whose code can look like
 * anything.
 * @returns {boolean} Result.
 */
export const mayHaveActiveContent = (value, { format, syntax } = {}) =>
  SYNTAX_REGEX.test(value) ||
  (format === 'mdx' && MODULE_REGEX.test(value)) ||
  (!!syntax && format !== 'html');

/**
 * Get the values of the editor components in the content, without that of any other content in
 * them. Call this within an editor update or read.
 * @param {LexicalEditor} editor Editor instance.
 * @param {TextEditorComponent[]} components Editor components.
 * @param {TextEditorValueFormat} [format] Value format.
 * @returns {string[]} Markdown or HTML values.
 */
export const getComponentValues = (editor, components, format = 'markdown') => {
  if (!components.length) {
    return [];
  }

  /** @type {LexicalNode[]} */
  const nodes = [getRoot()];
  /** @type {string[]} */
  const values = [];

  // The nodes added are visited as well
  for (let index = 0; index < nodes.length; index += 1) {
    const node = nodes[index];

    const component = components.find(
      ({ node: nodeClass }) => node instanceof /** @type {any} */ (nodeClass),
    );

    if (component && format === 'html') {
      const { element } = node.exportDOM(editor);

      values.push(/** @type {Element | null} */ (element)?.outerHTML ?? '');
    } else if (component) {
      values.push(/** @type {any} */ (component.transformer).export?.(node, () => '') ?? '');
    }

    if (isElementNode(node)) {
      node.getChildren().forEach((child) => {
        nodes.push(child);
      });
    }
  }

  return values;
};

/**
 * Names of what’s found with the parsers in other versions of a value, which is mostly the same.
 */
const DERIVED_CONTENTS = ['template', 'kramdown'];

/**
 * Create a check of the values an editor exports.
 * @param {object} [options] Options.
 * @param {TextEditorValueFormat} [options.format] Value format.
 * @param {TextEditorSyntax} [options.syntax] Registered syntax, if any.
 * @param {boolean} [options.math] Whether the site renders math.
 * @returns {{ isSafe: (target: CheckTarget, options?: { silent?: boolean }) => boolean }} `isSafe`
 * checks a value. What’s found is reported in the console, unless it’s `silent`.
 */
export const createActiveContentCheck = ({ format = 'markdown', syntax, math } = {}) => {
  /** Source last read. */
  let lastSource = '';
  /**
   * What’s active in that source and in the values the user has agreed to, by the name of the
   * parser. They stay the same while the user is typing, so they’re only read once.
   * @type {Map<string, Record<string, ActiveContent[] | undefined>>}
   */
  const knownContents = new Map();
  /** Kinds of content already reported, as the user can go on with the same text. */
  const reportedKinds = new Set();

  /**
   * Find what’s new in a value.
   * @param {CheckTarget} target Value to check.
   * @returns {string[]} Kinds of content.
   * @throws {Error} If the parsers aren’t there.
   */
  const findNewKinds = ({ source, value, trustedValues = [], approvedValues = [] }) => {
    // They couldn’t be loaded, so nothing is trusted
    if (!parsers) {
      throw new Error('The parsers are not loaded');
    }

    const { findActiveContent, findRevivedLiquid } = parsers;
    /**
     * Find what’s active in a value.
     * @param {string} item Value.
     * @returns {Record<string, ActiveContent[] | undefined>} Active content.
     */
    const read = (item) => findActiveContent(item, format, syntax, { math });
    /** @type {string[]} */
    const kinds = [];

    if (lastSource !== source) {
      lastSource = source;
      knownContents.clear();
    }

    /**
     * Find what’s active in a value that is used again for the next check.
     * @param {string} item Value.
     * @returns {Record<string, ActiveContent[] | undefined>} Active content.
     */
    const getKnownContent = (item) => {
      const content = knownContents.get(item) ?? read(item);

      knownContents.set(item, content);

      return content;
    };

    // A registered syntax is only read in Markdown
    if (format === 'html' || (format === 'markdown' && !syntax)) {
      const approvedLiquid = approvedValues
        .flatMap((item) => findRevivedLiquid(source, item))
        .map(({ description }) => description);

      kinds.push(
        ...findRevivedLiquid(source, value)
          .filter(({ description }) => !approvedLiquid.includes(description))
          .map(({ kind }) => kind),
      );
    }

    const knownContent = getKnownContent(source);
    const approvedContent = approvedValues.map(getKnownContent);
    const trustedContent = [...approvedContent, ...trustedValues.map(read)];
    /** New content found so far. The parsers find most of it alike. */
    const newDescriptions = new Set();

    Object.entries(read(value)).forEach(([parserName, content]) => {
      const knownItems = knownContent[parserName];

      // There’s nothing to compare with if this parser can’t read the source, so it’s left to the
      // other one. If none can, nothing is known, so anything active is new
      if (
        !knownItems &&
        Object.entries(knownContent).some(
          ([name, items]) => !!items && !DERIVED_CONTENTS.includes(name),
        )
      ) {
        return;
      }

      if (!content) {
        if (approvedContent.every((item) => item[parserName])) {
          kinds.push(`unreadable (${parserName})`);
        }

        return;
      }

      const expectedItems = [
        ...(knownItems ?? []).filter(({ isUncertain }) => !isUncertain),
        ...trustedContent.flatMap((item) => item[parserName] ?? []),
      ];

      /**
       * Get the descriptions of what’s expected if text is escaped in a certain way.
       * @param {Escaping} [escaping] How it’s escaped. By default, only what’s active either way.
       * @returns {Set<string>} Descriptions, with a mark if it’s not on the page.
       */
      const getDescriptions = (escaping) =>
        new Set(
          expectedItems
            .filter(({ onlyIf }) => !onlyIf || onlyIf === escaping)
            .flatMap(({ description, isUnused }) =>
              // What’s on the page can be moved to where it isn’t, but not the other way around
              isUnused ? [`unused:${description}`] : [description, `unused:${description}`],
            ),
        );

      const descriptions = {
        always: getDescriptions(),
        minimal: getDescriptions('minimal'),
        full: getDescriptions('full'),
      };

      content
        .filter(
          ({ description, onlyIf, isUnused }) =>
            !descriptions[onlyIf ?? 'always'].has(`${isUnused ? 'unused:' : ''}${description}`),
        )
        .forEach(({ kind, description }) => {
          if (!DERIVED_CONTENTS.includes(parserName) || !newDescriptions.has(description)) {
            kinds.push(`${kind} (${parserName})`);
          }

          newDescriptions.add(description);
        });
    });

    return kinds;
  };

  return {
    /**
     * Check if there’s nothing active in a value that isn’t meant to be. If the check fails, it’s
     * taken for unsafe.
     * @param {CheckTarget} target Value to check.
     * @param {object} [options] Options.
     * @param {boolean} [options.silent] Whether to report nothing in the console.
     * @returns {boolean} Result.
     */
    isSafe: (target, { silent = false } = {}) => {
      /** @type {string[]} */
      let kinds;

      try {
        kinds = findNewKinds(target);
      } catch {
        kinds = ['unknown, as the check has failed'];
      }

      if (!silent) {
        kinds.forEach((kind) => {
          // Never include the content, which can be private
          if (!reportedKinds.has(kind)) {
            reportedKinds.add(kind);
            // eslint-disable-next-line no-console
            console.warn(
              `[Sveltia UI] Unexpected active content in the text editor value: ${kind}`,
            );
          }
        });
      }

      return !kinds.length;
    },
  };
};
