// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { getHandlePosition } from './block-rects.js';

const rootRect = { top: 100, bottom: 500, left: 10, right: 610 };

/**
 * Get the position for a block, with a handle 24px tall and no padding by default.
 * @param {number} top Top of the block.
 * @param {Partial<Parameters<typeof getHandlePosition>[0]>} [args] Arguments to override.
 * @returns {ReturnType<typeof getHandlePosition>} Position.
 */
const getPosition = (top, args = {}) =>
  getHandlePosition({
    blockRect: { top, height: 100 },
    rootRect,
    lineHeight: 30,
    height: 24,
    padding: 0,
    rtl: false,
    ...args,
  });

describe('getHandlePosition', () => {
  it('centres the handle on the first line of the block', () => {
    expect(getPosition(200)).toEqual({ top: 203, left: 14, rtl: false });
  });

  it('stays beside the text of a root with a wide padding', () => {
    expect(getPosition(200, { padding: 128 })?.left).toBe(110);
    expect(getPosition(200, { padding: 128, rtl: true })?.left).toBe(510);
  });

  it('has no position for a first line out of view, give or take a pixel', () => {
    expect(getPosition(96)).toEqual({ top: 99, left: 14, rtl: false });
    expect(getPosition(95)).toBeUndefined();
    expect(getPosition(474)).toBeDefined();
    expect(getPosition(475)).toBeUndefined();
  });

  it('keeps the handle of a block shorter than it at the bottom', () => {
    expect(getPosition(490, { blockRect: { top: 490, height: 10 } })).toBeDefined();
  });
});
