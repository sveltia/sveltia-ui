import {
  $createParagraphNode,
  $createTextNode,
  $getRoot,
  $setSelection,
  createEditor,
} from 'lexical';
import { describe, expect, it } from 'vitest';
import {
  $getBlockKeyOf,
  $getBlockKeys,
  $moveBlock,
  $moveSelectedBlocks,
  getBlockIndexAt,
  getDropGap,
  getGapPosition,
  isMovingGap,
} from './block-move.js';

const RECTS = [
  { top: 0, bottom: 20 },
  { top: 30, bottom: 50 },
  { top: 60, bottom: 80 },
];

describe('getBlockIndexAt()', () => {
  it('gets the last block starting above the position', () => {
    expect(getBlockIndexAt(RECTS, 10)).toBe(0);
    expect(getBlockIndexAt(RECTS, 55)).toBe(1);
    expect(getBlockIndexAt(RECTS, 100)).toBe(2);
  });

  it('gets the first block above them all, and none without blocks', () => {
    expect(getBlockIndexAt(RECTS, -10)).toBe(0);
    expect(getBlockIndexAt([], 10)).toBe(-1);
  });
});

describe('getDropGap()', () => {
  it('counts the blocks whose middle is above the position', () => {
    expect(getDropGap(RECTS, 5)).toBe(0);
    expect(getDropGap(RECTS, 15)).toBe(1);
    expect(getDropGap(RECTS, 75)).toBe(3);
  });
});

describe('isMovingGap()', () => {
  it('tells whether dropping in a gap moves the block', () => {
    expect([0, 1, 2, 3].map((gap) => isMovingGap(1, gap))).toEqual([true, false, false, true]);
  });
});

describe('getGapPosition()', () => {
  it('gets the position of the line for a gap', () => {
    expect([0, 1, 2, 3].map((gap) => getGapPosition(RECTS, gap))).toEqual([0, 25, 55, 80]);
  });
});

describe('$moveBlock()', () => {
  /**
   * Create an editor with a paragraph for each of the given texts.
   * @param {string[]} texts Texts.
   * @returns {import('lexical').LexicalEditor} Editor.
   */
  const createTestEditor = (texts) => {
    const editor = createEditor({
      /**
       * Fail the test on an error.
       * @param {Error} error Error.
       * @throws {Error} The error.
       */
      onError: (error) => {
        throw error;
      },
    });

    editor.update(
      () => {
        $getRoot().append(
          ...texts.map((text) => $createParagraphNode().append($createTextNode(text))),
        );
      },
      { discrete: true },
    );

    return editor;
  };

  /**
   * Move the block at the given index into a gap.
   * @param {number} from Index.
   * @param {number} gap Gap.
   * @returns {{ moved: boolean, texts: string[] }} Result.
   */
  const run = (from, gap) => {
    const editor = createTestEditor(['a', 'b', 'c']);
    let moved = false;

    editor.update(
      () => {
        moved = $moveBlock($getBlockKeys()[from], gap);
      },
      { discrete: true },
    );

    return {
      moved,
      texts: editor.getEditorState().read(() =>
        $getRoot()
          .getChildren()
          .map((node) => node.getTextContent()),
      ),
    };
  };

  it('moves a block up, down and to the end', () => {
    expect(run(2, 0)).toEqual({ moved: true, texts: ['c', 'a', 'b'] });
    expect(run(0, 2)).toEqual({ moved: true, texts: ['b', 'a', 'c'] });
    expect(run(0, 3)).toEqual({ moved: true, texts: ['b', 'c', 'a'] });
  });

  it('leaves the block where it is for a gap around it, or out of range', () => {
    [1, 2, -1, 4].forEach((gap) => {
      expect(run(1, gap)).toEqual({ moved: false, texts: ['a', 'b', 'c'] });
    });
  });

  it('gets the block holding a node, and none for the root', () => {
    const editor = createTestEditor(['a']);

    editor.update(
      () => {
        const [key] = $getBlockKeys();
        const text = $getRoot().getAllTextNodes()[0];

        expect($getBlockKeyOf(text)).toBe(key);
        expect($getBlockKeyOf($getRoot())).toBeNull();
      },
      { discrete: true },
    );
  });

  it('moves the selected blocks a step, keeping them at either end', () => {
    const editor = createTestEditor(['a', 'b', 'c']);

    /**
     * Select from the first to the second of the given blocks, and move them.
     * @param {number} anchor Index.
     * @param {number} focus Index.
     * @param {-1 | 1} step Step.
     * @returns {string} Texts of the blocks.
     */
    const moveSelection = (anchor, focus, step) => {
      editor.update(
        () => {
          const texts = $getRoot().getAllTextNodes();
          const selection = texts[anchor].select(1, 1);

          selection.focus.set(texts[focus].getKey(), 0, 'text');
          $moveSelectedBlocks(step);
        },
        { discrete: true },
      );

      return editor.getEditorState().read(() =>
        $getRoot()
          .getChildren()
          .map((node) => node.getTextContent())
          .join(''),
      );
    };

    expect(moveSelection(1, 1, -1)).toBe('bac');
    expect(moveSelection(0, 0, -1)).toBe('bac');
    // A backward selection over two blocks
    expect(moveSelection(1, 0, 1)).toBe('cba');
    expect(moveSelection(2, 2, 1)).toBe('cba');
  });

  it('leaves out a block where the selection only ends, at its start', () => {
    const editor = createTestEditor(['a', 'b', 'c']);

    /** Move the selected blocks up. */
    const moveUp = () => {
      editor.update(
        () => {
          $moveSelectedBlocks(-1);
        },
        { discrete: true },
      );
    };

    editor.update(
      () => {
        const texts = $getRoot().getAllTextNodes();

        texts[1].select(0, 0).focus.set(texts[2].getKey(), 0, 'text');
      },
      { discrete: true },
    );

    /**
     * Get the texts of the blocks.
     * @returns {string} Texts.
     */
    const read = () =>
      editor.getEditorState().read(() =>
        $getRoot()
          .getChildren()
          .map((node) => node.getTextContent())
          .join(''),
      );

    moveUp();
    expect(read()).toBe('bac');
    // The selection hasn't stretched over the block moved past
    moveUp();
    expect(read()).toBe('bac');
  });

  it('moves nothing without a selection', () => {
    const editor = createTestEditor(['a']);

    editor.update(
      () => {
        $setSelection(null);
        expect($moveSelectedBlocks(1)).toBeNull();
      },
      { discrete: true },
    );
  });

  it('does nothing for an unknown block', () => {
    const editor = createTestEditor(['a']);

    editor.update(
      () => {
        expect($moveBlock('nothing', 0)).toBe(false);
      },
      { discrete: true },
    );
  });
});
