import { describe, expect, it, vi } from 'vitest';
import { getFloatingPosition, onAnchorMove, showInTopLayer } from './floating.js';

const viewport = { width: 1000, height: 800 };
const width = 280;
const maxHeight = 180;

describe('getFloatingPosition', () => {
  it('should hang below the anchor by default', () => {
    const position = getFloatingPosition({
      anchorRect: { top: 100, bottom: 120, left: 200, right: 240 },
      width,
      maxHeight,
      viewport,
      rtl: false,
    });

    expect(position).toEqual({
      top: '124px',
      bottom: undefined,
      left: '200px',
      maxHeight: '180px',
    });
  });

  it('should flip above the anchor when there is more room there', () => {
    const position = getFloatingPosition({
      anchorRect: { top: 700, bottom: 720, left: 200, right: 240 },
      width,
      maxHeight,
      viewport,
      rtl: false,
    });

    expect(position.top).toBeUndefined();
    expect(position.bottom).toBe(`${800 - 700 + 4}px`);
    expect(position.maxHeight).toBe('180px');
  });

  it('should stay below and shrink when there is little room on either side', () => {
    const position = getFloatingPosition({
      anchorRect: { top: 50, bottom: 70, left: 0, right: 40 },
      width,
      maxHeight,
      viewport: { width: 1000, height: 200 },
      rtl: false,
    });

    expect(position.top).toBe('74px');
    expect(position.bottom).toBeUndefined();
    // 130px below the anchor, minus the offset and the margin
    expect(position.maxHeight).toBe('118px');
  });

  it('should shrink when flipped into a short space', () => {
    const position = getFloatingPosition({
      anchorRect: { top: 150, bottom: 170, left: 0, right: 40 },
      width,
      maxHeight,
      viewport: { width: 1000, height: 200 },
      rtl: false,
    });

    expect(position.bottom).toBe('54px');
    expect(position.maxHeight).toBe('138px');
  });

  it('should keep the panel within the viewport horizontally', () => {
    const near = getFloatingPosition({
      anchorRect: { top: 100, bottom: 120, left: 2, right: 40 },
      width,
      maxHeight,
      viewport,
      rtl: false,
    });

    const far = getFloatingPosition({
      anchorRect: { top: 100, bottom: 120, left: 900, right: 940 },
      width,
      maxHeight,
      viewport,
      rtl: false,
    });

    expect(near.left).toBe('8px');
    expect(far.left).toBe(`${1000 - width - 8}px`);
  });

  it('should hang from the right edge of the anchor in RTL', () => {
    const position = getFloatingPosition({
      anchorRect: { top: 100, bottom: 120, left: 600, right: 640 },
      width,
      maxHeight,
      viewport,
      rtl: true,
    });

    expect(position.left).toBe(`${640 - width}px`);
  });

  it('should round fractional pixels', () => {
    const position = getFloatingPosition({
      anchorRect: { top: 100.4, bottom: 120.6, left: 200.5, right: 240 },
      width,
      maxHeight,
      viewport,
      rtl: false,
    });

    expect(position.top).toBe('125px');
    expect(position.left).toBe('201px');
  });

  it('should use the window size and the app’s text direction by default', () => {
    const anchorRect = { top: 10, bottom: 20, left: 100, right: 140 };

    expect(getFloatingPosition({ anchorRect, width, maxHeight })).toEqual(
      getFloatingPosition({
        anchorRect,
        width,
        maxHeight,
        viewport: { width: window.innerWidth, height: window.innerHeight },
        rtl: false,
      }),
    );
  });
});

describe('onAnchorMove', () => {
  it('should call the function on scroll and resize until stopped', () => {
    const reposition = vi.fn();
    const stop = onAnchorMove(reposition);

    // A scrollable element, whose event doesn’t bubble
    document.body.dispatchEvent(new Event('scroll'));
    window.dispatchEvent(new Event('resize'));
    expect(reposition).toHaveBeenCalledTimes(2);
    stop();
    document.body.dispatchEvent(new Event('scroll'));
    window.dispatchEvent(new Event('resize'));
    expect(reposition).toHaveBeenCalledTimes(2);
  });
});

describe('showInTopLayer', () => {
  it('should show the popover unless it’s shown already', () => {
    const element = /** @type {any} */ ({ matches: vi.fn(() => false), showPopover: vi.fn() });

    showInTopLayer(element);
    expect(element.matches).toHaveBeenCalledWith(':popover-open');
    expect(element.showPopover).toHaveBeenCalledOnce();
    element.matches.mockReturnValue(true);
    showInTopLayer(element);
    expect(element.showPopover).toHaveBeenCalledOnce();
  });
});
