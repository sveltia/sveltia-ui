/**
 * Patterns of the editor components, as the app gave them.
 */

/**
 * @import { Transformer } from '@lexical/markdown';
 */

/**
 * Transformer of an editor component along with its patterns.
 * @typedef {Transformer & { componentPatterns: RegExp[] }} ComponentTransformer
 */

/**
 * Add the patterns the given transformer of an editor component reads Markdown with as a property.
 * The patterns of the transformer itself are changed for the import.
 * @param {Transformer} transformer Transformer.
 * @returns {ComponentTransformer} Transformer.
 */
export const addComponentPatterns = (transformer) => {
  const { type, importRegExp, regExp, regExpStart } = /** @type {any} */ (transformer);

  return {
    ...transformer,
    // The `regExp` of a text match is only a shortcut for typing
    componentPatterns: [importRegExp, type === 'element' ? regExp : undefined, regExpStart].filter(
      (pattern) => pattern instanceof RegExp,
    ),
  };
};

/**
 * Get the patterns of the editor components among the given transformers. A component is found by
 * the property added with {@link addComponentPatterns}.
 * @param {Transformer[]} transformers Transformers.
 * @returns {RegExp[]} Patterns.
 */
export const getComponentPatterns = (transformers) =>
  transformers.flatMap((transformer) =>
    'componentPatterns' in transformer
      ? /** @type {ComponentTransformer} */ (transformer).componentPatterns
      : [],
  );
