import { describe, expect, it } from 'vitest';

import {
  applyRawTextEdit as apply,
  createRawTextState as state,
} from '#lib/test-utils/raw-text.js';
import { toggleInlineFormat } from './inline-format.js';

describe('toggleInlineFormat', () => {
  /**
   * Toggle the format on the marked value.
   * @param {string} marked Value with markers.
   * @param {any} type Format type.
   * @returns {string} Result with markers.
   */
  const toggle = (marked, type) => apply(state(marked), toggleInlineFormat(state(marked), type));

  it('wraps the selection with the markers', () => {
    expect(toggle('Hello |world|', 'bold')).toBe('Hello **|world|**');
    expect(toggle('Hello |world|', 'italic')).toBe('Hello _|world|_');
    expect(toggle('Hello |world|', 'strikethrough')).toBe('Hello ~~|world|~~');
    expect(toggle('Hello |world|', 'code')).toBe('Hello `|world|`');
  });

  it('keeps the surrounding whitespace out of the markers', () => {
    expect(toggle('Hello| world |!', 'bold')).toBe('Hello **|world|** !');
  });

  it('formats each line separately', () => {
    expect(toggle('|One\n\nTwo|', 'italic')).toBe('_|One_\n\n_Two|_');
  });

  it('inserts the markers with the caret in between without a selection', () => {
    expect(toggle('Hello |', 'bold')).toBe('Hello **|**');
    expect(toggle('|   |', 'code')).toBe('   `|`');
  });

  it('unwraps the selection when the markers are selected or surround it', () => {
    expect(toggle('Hello |**world**|', 'bold')).toBe('Hello |world|');
    expect(toggle('Hello **|world|**', 'bold')).toBe('Hello |world|');
    expect(toggle('Hello **||**', 'bold')).toBe('Hello |');
  });
});

describe('toggleInlineFormat with block prefixes and existing markers', () => {
  /**
   * Toggle the format on the marked value.
   * @param {string} marked Value with markers.
   * @param {any} [type] Format type.
   * @returns {string} Result with markers.
   */
  const toggle = (marked, type = 'bold') =>
    apply(state(marked), toggleInlineFormat(state(marked), type));

  it.each([
    ['|- one\n- two|', '- **|one**\n- **two|**'],
    ['|## T|', '## **|T|**'],
    ['|1. one\n2) two|', '1. **|one**\n2) **two|**'],
    ['|- [ ] one\n  * [x] two|', '- [ ] **|one**\n  * [x] **two|**'],
    ['|> > - one\n> ## two|', '> > - **|one**\n> ## **two|**'],
  ])('puts the markers after the prefixes in %j, and removes them again', (before, after) => {
    expect(toggle(before)).toBe(after);
    expect(toggle(after).replaceAll('|', '')).toBe(before.replaceAll('|', ''));
  });

  it('leaves a thematic break, and formats only the lines that need it', () => {
    expect(toggle('|- - -|')).toBe('|- - -|');
    expect(toggle('|**one**\ntwo|')).toBe('**|one**\n**two|**');
  });

  it('only unwraps markers that pair with each other', () => {
    expect(toggle('|**a** and **b**|')).toBe('**|a and b|**');
    expect(toggle('**|a** and **b|**')).toBe('**|a and b|**');
    expect(toggle('**a |b** c|')).toBe('**|a b c|**');
    expect(toggle('|_a_ and _b_|', 'italic')).toBe('_|a and b|_');
    expect(toggle('|~~a~~ and ~~b~~|', 'strikethrough')).toBe('~~|a and b|~~');
    expect(toggle('|`a` and `b`|', 'code')).toBe('`|a and b|`');
  });

  it('tells italic from bold, and code from markers', () => {
    expect(toggle('|***a***|')).toBe('*|a|*');
    expect(toggle('|*a* and *b*|')).toBe('**|*a* and *b*|**');
    expect(toggle('|__a__|', 'italic')).toBe('_|__a__|_');
    expect(toggle('__|a|__', 'italic')).toBe('___|a|___');
    expect(toggle('|**a `**` b**|')).toBe('|a `**` b|');
    expect(toggle('|``a`b``|', 'code')).toBe('|a`b|');
    expect(toggle('|a`b|', 'code')).toBe('``|a`b|``');
    expect(toggle('|`a` `` b`c ``|', 'code')).toBe('``|a b`c|``');
  });

  it('removes markers within a word', () => {
    expect(toggle('foo_|bar|_baz', 'italic')).toBe('foo|bar|baz');
  });
});
