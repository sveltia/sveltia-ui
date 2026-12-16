import { HeadingNode, $createHeadingNode as createHeadingNode } from '@lexical/rich-text';
import {
  $createLineBreakNode as createLineBreakNode,
  $createTextNode as createTextNode,
  $getRoot as getRoot,
  createEditor,
} from 'lexical';
import { describe, expect, it } from 'vitest';
import { $appendBlocks } from './blocks.js';

describe('$appendBlocks()', () => {
  it('wraps consecutive inline nodes in a paragraph between the blocks', () => {
    const editor = createEditor({ nodes: [HeadingNode] });
    /** @type {[string, string][]} */
    let blocks = [];

    editor.update(
      () => {
        $appendBlocks(getRoot(), [
          createTextNode('One'),
          createLineBreakNode(),
          createTextNode('Two'),
          createHeadingNode('h2').append(createTextNode('Three')),
          createTextNode('Four'),
        ]);
        blocks = getRoot()
          .getChildren()
          .map((node) => [node.getType(), node.getTextContent()]);
      },
      { discrete: true },
    );

    expect(blocks).toEqual([
      ['paragraph', 'One\nTwo'],
      ['heading', 'Three'],
      ['paragraph', 'Four'],
    ]);
  });
});
