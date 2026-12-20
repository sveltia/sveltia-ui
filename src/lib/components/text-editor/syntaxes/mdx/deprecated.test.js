import { $createParagraphNode, $getRoot } from 'lexical';
import { describe, expect, it } from 'vitest';

import { createEditor } from '../../../../test-utils/html-editor.js';
import { $createMdxNode, $isMdxNode, findMdxIssue, findMdxTokens } from './deprecated.js';

describe('the deprecated MDX functions', () => {
  it('find the syntax and its problems', () => {
    expect(findMdxTokens('<A />').tokens[0]?.name).toBe('A');
    expect(findMdxIssue('<A>')).toEqual({ type: 'unclosed_tag', line: 1, tag: '<A>' });
  });

  it('create and check a node, which tells whether it’s a statement', () => {
    const { editor } = createEditor({ format: 'mdx' });
    /** @type {boolean[]} */
    const results = [];

    editor.update(
      () => {
        const node = $createMdxNode("import A from './a.js'");

        $getRoot().append($createParagraphNode().append(node));
        results.push($isMdxNode(node), /** @type {any} */ (node).isEsm());
      },
      { discrete: true },
    );

    expect(results).toEqual([true, true]);
    expect(editor.getRootElement()?.querySelector('.syntax-node')?.classList.contains('mdx')).toBe(
      true,
    );
  });
});
