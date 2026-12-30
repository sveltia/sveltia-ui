import { globSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Read the files directly, as Vitest empties the style sheets imported in a test
const source = globSync('src/**/*.{svelte,scss}')
  .filter((path) => !path.endsWith('.test.svelte'))
  .map((path) => readFileSync(path, 'utf8'))
  .join('\n');

describe('design tokens', () => {
  const defined = new Set(
    [...source.matchAll(/(?<name>--sui-[a-z0-9-]+)\s*:/g)].map(({ groups }) => groups?.name),
  );

  // Defined for each status in a loop
  ['error', 'warning', 'info', 'success'].forEach((status) => {
    ['text', 'background', 'border'].forEach((role) => {
      defined.add(`--sui-color-${status}-${role}`);
    });
  });

  // Set in the markup, in a way the pattern above doesn’t cover
  const optional = [
    '--sui-text-editor-toolbar-height',
    '--sui-text-editor-message-height',
    '--sui-tree-item-level',
  ];

  it('should define every token that is used without a fallback', () => {
    const used = [...source.matchAll(/var\(\s*(?<name>--sui-[a-z0-9-]+)\s*\)/g)].map(
      ({ groups }) => /** @type {string} */ (groups?.name),
    );

    expect(used.length).toBeGreaterThan(100);
    expect(
      [...new Set(used)].filter((name) => !defined.has(name) && !optional.includes(name)),
    ).toEqual([]);
  });

  it('should follow the naming convention', () => {
    const names = new Set(source.match(/--sui-[a-z0-9-]*[a-z0-9]/g));

    const unconventional = [...names].filter(
      (name) =>
        // A category comes first, and `color` is enough for the foreground colour
        /foreground|-(?:small|medium|large|default|inverted)\b/.test(name) ||
        /^--sui-(?:primary|secondary|tertiary|horizontal|vertical)-/.test(name) ||
        /^--sui-(?:hover|active|selected|disabled|error|warning|info|success)-/.test(name),
    );

    expect(unconventional).toEqual([]);
  });

  it('should not have a fallback for a token that is always defined', () => {
    const tokens = readFileSync('src/lib/styles/variables.scss', 'utf8');

    // The tokens in the `:root` rule itself, not in a media query
    const always = new Set(
      [...tokens.matchAll(/^ {6}(?<name>--sui-[a-z0-9-]+):/gm)].map(({ groups }) => groups?.name),
    );

    const redundant = [...source.matchAll(/var\(\s*(?<name>--sui-[a-z0-9-]+)\s*,/g)]
      .map(({ groups }) => /** @type {string} */ (groups?.name))
      .filter((name) => always.has(name));

    expect(always.size).toBeGreaterThan(100);
    expect(redundant).toEqual([]);
  });
});
