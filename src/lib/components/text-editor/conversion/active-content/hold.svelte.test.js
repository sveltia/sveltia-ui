import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { mdxSyntax } from '../../syntaxes/mdx/index.js';
import { loadParsers } from './check.js';
import { createChangeHold } from './hold.svelte.js';

/**
 * @import { TextEditorSyntax } from '#lib/typedefs.js';
 */

const TAG = '<img src=x onerror=void(0)>';
const accept = vi.fn();

/**
 * Create a gate.
 * @param {string} [source] Imported value.
 * @param {string} [format] Value format.
 * @param {TextEditorSyntax} [syntax] Registered syntax.
 * @returns {ReturnType<typeof createChangeHold>} Gate.
 */
const createHold = (source = `\`${TAG}\``, format = 'markdown', syntax = undefined) => {
  const hold = createChangeHold({
    /**
     * Get the configuration.
     * @returns {any} Configuration.
     */
    getConfig: () => ({ format, syntax }),
    accept,
  });

  hold.setBaseline(source);

  return hold;
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  accept.mockClear();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

// The first test, as the parsers stay once they’re loaded
it('waits for the parsers if they aren’t there yet', async () => {
  const hold = createHold();

  hold.submit(TAG);
  hold.submit('<b>a</b>');
  expect(hold.waitingValue).toBeDefined();
  expect(accept).not.toHaveBeenCalled();
  await loadParsers();
  await vi.advanceTimersByTimeAsync(0);
  expect(hold.waitingValue).toBeUndefined();
  expect(accept.mock.calls).toEqual([['<b>a</b>']]);
});

describe('createChangeHold', () => {
  beforeAll(async () => {
    await loadParsers();
  });

  it('checks MDX given as a syntax like the format', () => {
    ['mdx', 'markdown'].forEach((format) => {
      const hold = createHold('a', format, { ...mdxSyntax, name: 'b' });

      accept.mockClear();
      // The backslash is an escape in MDX
      hold.submit('a \\{b\\}');
      expect(accept.mock.calls).toEqual([['a \\{b\\}']]);
      hold.submit('a {b}');
      expect(hold.change?.value).toBe('a {b}');
    });
  });

  it('hands over a safe value right away', () => {
    const hold = createHold();

    hold.submit('a');
    hold.submit('<b>a</b>');
    hold.submit(TAG, [{ value: TAG }]);
    expect(accept.mock.calls).toEqual([['a'], ['<b>a</b>'], [TAG]]);
    expect(hold.change).toBeUndefined();
  });

  it('holds back an unsafe value until it’s fixed', () => {
    const hold = createHold();

    hold.submit(`a ${TAG}`);
    expect(hold.change).toEqual({ value: `a ${TAG}`, trustedValues: [], isPasted: false });
    hold.submit(`b ${TAG}`);
    expect(hold.change?.value).toBe(`b ${TAG}`);
    expect(accept).not.toHaveBeenCalled();

    hold.edit(`c ${TAG}`);
    expect(hold.change?.value).toBe(`c ${TAG}`);
    hold.edit(`c \`${TAG}\``);
    expect(accept.mock.calls).toEqual([[`c \`${TAG}\``]]);
    expect(hold.change).toBeUndefined();
  });

  it('only accepts the code the user has kept', () => {
    const hold = createHold();

    hold.submit(TAG);
    hold.keep();
    expect(accept).toHaveBeenLastCalledWith(TAG);
    hold.submit(`a ${TAG}`);
    expect(accept).toHaveBeenLastCalledWith(`a ${TAG}`);
    hold.submit(`${TAG} <a onclick="b">c</a>`);
    expect(hold.change).toBeDefined();

    // What has been agreed to only counts for the imported value
    hold.reset();
    hold.setBaseline('a');
    hold.submit(TAG);
    expect(hold.change).toBeDefined();
    expect(accept).toHaveBeenCalledTimes(2);
  });

  it('tells pasted code from any other', () => {
    const hold = createHold('a', 'mdx');

    hold.addPastedValue('b');
    hold.addPastedValue('<B c={d()} />');
    hold.submit('a\n\n<B c={d()} />');
    expect(hold.change?.isPasted).toBe(true);
    hold.submit('a {e()}\n\n<B c={d()} />');
    expect(hold.change?.isPasted).toBe(false);
    expect(accept).not.toHaveBeenCalled();
  });

  it('waits for a pause to check a long value', () => {
    const hold = createHold();
    const text = 'a '.repeat(10000);

    hold.submit(`${text}<b>`);
    vi.advanceTimersByTime(900);
    hold.submit(`${text}<i>`);
    vi.advanceTimersByTime(900);
    expect(hold.waitingValue).toBeDefined();
    expect(accept).not.toHaveBeenCalled();
    vi.advanceTimersByTime(100);
    expect(hold.waitingValue).toBeUndefined();
    expect(accept.mock.calls).toEqual([[`${text}<i>`]]);

    hold.submit(`${text}${TAG}`);
    hold.flush();
    expect(hold.waitingValue).toBeUndefined();
    expect(hold.change).toBeDefined();

    hold.submit(`${text}<b>`);
    hold.reset();
    vi.advanceTimersByTime(2000);
    expect(accept).toHaveBeenCalledTimes(1);
  });

  it('waits for a pause if the last check has taken long', () => {
    const hold = createHold();
    const now = vi.spyOn(performance, 'now').mockReturnValueOnce(0).mockReturnValueOnce(1000);

    hold.submit('<b>a</b>');
    expect(accept).toHaveBeenCalledTimes(1);
    now.mockReturnValue(0);
    hold.submit('<b>b</b>');
    expect(hold.waitingValue).toBeDefined();
    expect(accept).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1000);
    expect(accept).toHaveBeenCalledTimes(2);
    // It was quick this time
    hold.submit('<b>c</b>');
    expect(accept).toHaveBeenCalledTimes(3);
  });

  it('checks a module in MDX', () => {
    const hold = createHold('`export const a = b()`', 'mdx');

    hold.submit('export const a = b()');
    expect(accept).not.toHaveBeenCalled();
    expect(hold.change).toBeDefined();
  });

  it('has nothing to do if no change is held back', () => {
    const hold = createHold();

    hold.keep();
    hold.edit(TAG);
    hold.flush();
    expect(accept).not.toHaveBeenCalled();
  });
});
