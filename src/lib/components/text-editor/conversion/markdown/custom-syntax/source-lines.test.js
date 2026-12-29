import { describe, expect, it } from 'vitest';

import { TILDE_PLACEHOLDER } from '../../placeholder-chars.js';
import { convertBlockSyntax } from '../index.js';
import { getSourceLines } from './source-lines.js';

describe('getSourceLines()', () => {
  it('maps a heading to the lines it was converted from', () => {
    const markdown = '# a\nb\nc\n===\n~~~\nd\n---\n~~~\n\n e\n---\n\n---\n# f';

    const convertedMarkdown = convertBlockSyntax(markdown, {
      hasCodeBlocks: true,
      hasHeadings: true,
    });

    const fence = `\`\`\`${TILDE_PLACEHOLDER.repeat(3)}`;
    const sourceLines = getSourceLines(markdown, convertedMarkdown);

    expect(convertedMarkdown).toBe(`# a\n# b c\n${fence}\nd\n---\n\`\`\`\n\n## e\n\n---\n# f`);
    expect(sourceLines).toHaveLength(convertedMarkdown.split('\n').length);
    expect(sourceLines.slice(0, 2)).toEqual([
      { source: '# a', isConverted: false },
      { source: 'b\nc\n===', isConverted: true },
    ]);
    expect(sourceLines.map(({ isConverted }) => isConverted)).toEqual(
      convertedMarkdown.split('\n').map((line) => ['# b c', fence, '```', '## e'].includes(line)),
    );
    expect(sourceLines.map(({ source }) => source).join('\n')).toBe(markdown);
  });
});
