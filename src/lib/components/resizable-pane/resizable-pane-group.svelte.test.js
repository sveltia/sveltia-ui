import { tick } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { userEvent } from 'vitest/browser';
import ResizablePaneFixture from './resizable-pane-fixture.test.svelte';
import ResizablePaneSwapFixture from './resizable-pane-swap-fixture.test.svelte';
import { getSizes } from '../../test-utils/resizable.js';

describe('ResizablePaneGroup', () => {
  it('lays out the panes horizontally, sharing the space equally by default', async () => {
    const screen = await render(ResizablePaneFixture);

    const group = /** @type {HTMLElement} */ (
      screen.container.querySelector('.sui.resizable-pane-group')
    );

    expect(group.classList.contains('horizontal')).toBe(true);
    expect(group.dataset.direction).toBe('horizontal');
    await vi.waitFor(() => {
      expect(getSizes(screen.container)).toEqual(['50%', '50%']);
    });

    const [first] = /** @type {HTMLElement[]} */ ([
      ...group.querySelectorAll('.sui.resizable-pane'),
    ]);

    expect(first.classList.contains('first')).toBe(true);
    expect(first.style.flexGrow).toBe('0');
    expect(first.style.flexShrink).toBe('1');
    expect(first.style.overflowX).toBe('auto');
    expect(first.style.overflowY).toBe('');
    expect(first.getBoundingClientRect().width).toBe(250);
  });

  it('fits the panes and handles in the group without overflowing it', async () => {
    const screen = await render(ResizablePaneFixture, { third: true });

    const group = /** @type {HTMLElement} */ (
      screen.container.querySelector('.sui.resizable-pane-group')
    );

    await vi.waitFor(() => {
      // Browsers serialize the percentage with different precision: `33.3333%` in Chromium and
      // Firefox, `33.333333%` in WebKit
      expect(getSizes(screen.container).map((size) => parseFloat(size))).toEqual([
        expect.closeTo(100 / 3, 3),
        expect.closeTo(100 / 3, 3),
        expect.closeTo(100 / 3, 3),
      ]);
    });

    // The sizes are percentages of the space left by the two 4px handles, so the panes and handles
    // fill the 508px group exactly. An overflowing group could be scrolled sideways, though its
    // overflow is hidden, and the panes would shift out of place.
    const widths = [...group.children].map((child) => child.getBoundingClientRect().width);

    // Layout snaps to 1/64 px
    expect(widths).toEqual([
      expect.closeTo(500 / 3, 1),
      4,
      expect.closeTo(500 / 3, 1),
      4,
      expect.closeTo(500 / 3, 1),
    ]);
    expect(widths.reduce((sum, width) => sum + width, 0)).toBe(508);
    expect(group.scrollWidth).toBe(group.clientWidth);
  });

  it('honors the default sizes, in percentages and pixels', async () => {
    const screen = await render(ResizablePaneFixture, {
      firstDefaultSize: '100px',
      third: true,
      secondDefaultSize: 30,
    });

    await vi.waitFor(() => {
      expect(getSizes(screen.container)).toEqual(['20%', '30%', '50%']);
    });
  });

  it('keeps the default sizes within the constraints', async () => {
    const screen = await render(ResizablePaneFixture, { firstDefaultSize: 90, firstMaxSize: 60 });

    await vi.waitFor(() => {
      expect(getSizes(screen.container)).toEqual(['60%', '40%']);
    });
  });

  it('lays out the panes vertically on demand', async () => {
    const screen = await render(ResizablePaneFixture, { direction: 'vertical' });

    const group = /** @type {HTMLElement} */ (
      screen.container.querySelector('.sui.resizable-pane-group')
    );

    const first = /** @type {HTMLElement} */ (group.querySelector('.sui.resizable-pane'));

    expect(group.classList.contains('vertical')).toBe(true);
    await vi.waitFor(() => {
      expect(first.getBoundingClientRect().height).toBe(150);
    });
    expect(first.style.overflowY).toBe('auto');
    expect(first.style.overflowX).toBe('');
    await expect
      .element(screen.getByRole('separator'))
      .toHaveAttribute('aria-orientation', 'horizontal');
  });

  it('gives the space of a hidden pane to the one next to it, and takes it back when shown', async () => {
    const onResize = vi.fn();
    const props = $state({ third: true, onResize });
    const screen = await render(ResizablePaneFixture, props);

    /**
     * Get the sizes rounded to whole percentages.
     * @returns {number[]} Sizes.
     */
    const getRoundedSizes = () =>
      getSizes(screen.container).map((size) => Math.round(Number.parseFloat(size)));

    await vi.waitFor(() => {
      expect(getRoundedSizes()).toEqual([33, 33, 33]);
    });
    expect(onResize).not.toHaveBeenCalled();
    props.third = false;
    await vi.waitFor(() => {
      expect(getRoundedSizes()).toEqual([33, 67]);
    });
    await vi.waitFor(() => {
      expect(onResize).toHaveBeenLastCalledWith({ sizes: [33.3, 66.7] });
    });
    props.third = true;
    await vi.waitFor(() => {
      expect(getRoundedSizes()).toEqual([33, 33, 33]);
    });

    // The handle shown again resizes the panes around it
    const handle = /** @type {HTMLElement} */ (
      screen.getByRole('separator', { name: 'Resize second' }).element()
    );

    expect(handle.getAttribute('aria-controls')).toBe(
      screen.container.querySelector('.resizable-pane.second')?.id,
    );
    handle.focus();
    await userEvent.keyboard('{ArrowRight}');
    await vi.waitFor(() => {
      expect(getRoundedSizes()[1]).toBeGreaterThan(33);
    });
  });

  it('ignores a handle that has no pane after it', async () => {
    const onResize = vi.fn();
    const screen = await render(ResizablePaneFixture, { trailingHandle: true, onResize });

    const handle = /** @type {HTMLElement} */ (
      screen.getByRole('separator', { name: 'Trailing' }).element()
    );

    await vi.waitFor(() => {
      expect(getSizes(screen.container)).toEqual(['50%', '50%']);
    });
    handle.focus();
    await userEvent.keyboard('{ArrowLeft}');
    await new Promise((resolve) => {
      setTimeout(resolve, 50);
    });
    expect(getSizes(screen.container)).toEqual(['50%', '50%']);
    expect(onResize).not.toHaveBeenCalled();
  });

  it('reports the sizes to the group and each pane', async () => {
    const onResize = vi.fn();
    const onPaneResize = vi.fn();
    const screen = await render(ResizablePaneFixture, { onResize, onPaneResize });

    await vi.waitFor(() => {
      expect(onPaneResize).toHaveBeenCalledWith({ size: 50 });
    });
    /** @type {HTMLElement} */ (screen.getByRole('separator').element()).focus();
    await userEvent.keyboard('{ArrowRight}');
    await vi.waitFor(() => {
      expect(onResize).toHaveBeenCalledWith({ sizes: [51, 49] });
    });
    expect(onPaneResize).toHaveBeenLastCalledWith({ size: 51 });
  });

  /**
   * Render the fixture whose panes and handles can be replaced, and wait for the initial layout.
   * @returns {Promise<{ props: Record<string, any>, container: HTMLElement }>} Props and container.
   */
  const renderSwappable = async () => {
    const props = $state({});
    const { container } = await render(ResizablePaneSwapFixture, props);

    await vi.waitFor(() => {
      expect(getSizes(container)).toEqual(['20%', '50%', '30%']);
    });

    return { props, container };
  };

  /**
   * Check that each handle controls the pane before it, and only moves space between the two panes
   * either side of it.
   * @param {HTMLElement} container Container.
   */
  const expectHandlesToWork = async (container) => {
    const handles = /** @type {HTMLElement[]} */ ([
      ...container.querySelectorAll('.resizable-handle'),
    ]);

    const panes = [...container.querySelectorAll('.resizable-pane')];

    /**
     * Move a handle by one step, and check what it has resized.
     * @param {HTMLElement} handle Handle.
     * @param {number} index Its position among the handles.
     */
    const testHandle = async (handle, index) => {
      const expected = getSizes(container).map((size) => Number.parseFloat(size));

      expected[index] += 1;
      expected[index + 1] -= 1;
      expect(handle.getAttribute('aria-controls')).toBe(panes[index].id);
      handle.focus();
      await userEvent.keyboard('{ArrowRight}');
      await vi.waitFor(() => {
        expect(getSizes(container).map((size) => Number.parseFloat(size))).toEqual(
          expected.map((size) => expect.closeTo(size, 3)),
        );
      });
    };

    // One at a time, as each press is checked before the next
    await handles.reduce(async (previous, handle, index) => {
      await previous;
      await testHandle(handle, index);
    }, Promise.resolve());
  };

  it.each([
    ['a pane with `{#if}`/`{:else}`', { alternate: true }],
    ['the first pane with `{#key}`', { first: 1 }],
    ['the first handle', { handle1: 1 }],
    ['the second handle', { handle2: 1 }],
    ['two panes at once', { first: 1, alternate: true }],
    ['two handles at once', { handle1: 1, handle2: 1 }],
    ['all panes and handles at once', { first: 1, alternate: true, handle1: 1, handle2: 1 }],
  ])('keeps the sizes and handles right after replacing %s', async (_name, changes) => {
    const { props, container } = await renderSwappable();

    Object.assign(props, changes);
    await tick();
    await vi.waitFor(() => {
      expect(getSizes(container)).toEqual(['20%', '50%', '30%']);
    });
    await expectHandlesToWork(container);
  });

  it('sizes the new panes when every pane is replaced at once', async () => {
    const props = $state({ third: false });
    const { container } = await render(ResizablePaneSwapFixture, props);

    await vi.waitFor(() => {
      expect(getSizes(container)).toEqual(['20%', '50%']);
    });
    Object.assign(props, { first: 1, alternate: true });
    await tick();
    await vi.waitFor(() => {
      expect(container.querySelector('.resizable-pane.other')).not.toBeNull();
      expect(getSizes(container)).toEqual(['20%', '50%']);
    });
  });

  it('adds and removes a pane along with its handle', async () => {
    const { props, container } = await renderSwappable();

    props.third = false;
    await tick();
    await vi.waitFor(() => {
      expect(getSizes(container)).toEqual(['20%', '80%']);
    });
    await expectHandlesToWork(container);
    props.third = true;
    await tick();
    await vi.waitFor(() => {
      expect(getSizes(container)).toHaveLength(3);
      expect(
        getSizes(container).reduce((total, size) => total + Number.parseFloat(size), 0),
      ).toBeCloseTo(100, 3);
    });
    await expectHandlesToWork(container);
  });
});
