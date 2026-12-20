import { describe, expect, it } from 'vitest';
import { getScrollSpeed } from './auto-scroll.js';

describe('getScrollSpeed', () => {
  const rect = { top: 100, bottom: 500 };

  it('scrolls faster the closer the pointer is to an edge, up to a limit', () => {
    expect(getScrollSpeed(124, rect)).toBe(-8);
    expect(getScrollSpeed(476, rect)).toBe(8);
    expect(getScrollSpeed(0, rect)).toBe(-16);
    expect(getScrollSpeed(900, rect)).toBe(16);
  });

  it('does not scroll away from the edges', () => {
    expect(getScrollSpeed(148, rect)).toBe(0);
    expect(getScrollSpeed(300, rect)).toBe(0);
    expect(getScrollSpeed(452, rect)).toBe(0);
  });
});
