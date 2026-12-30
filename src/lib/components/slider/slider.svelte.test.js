import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { userEvent } from 'vitest/browser';
import Slider from './slider.svelte';
import { setRTL } from '../../test-utils/locale.js';

/**
 * @import { ComponentProps } from 'svelte';
 */

/**
 * Render a slider in a wrapper with a known width, so the track geometry is predictable.
 * @param {ComponentProps<typeof Slider>} props Props.
 * @returns {Promise<Awaited<ReturnType<typeof render<typeof Slider>>>>} Rendered slider.
 */
const renderSlider = async (props) => {
  const wrapper = document.createElement('div');

  wrapper.style.width = '400px';
  document.body.appendChild(wrapper);

  return render(Slider, { props, target: wrapper });
};

/**
 * Wait until the slider has measured its track.
 * @param {HTMLElement} container Container.
 */
const waitForInit = async (container) => {
  await vi.waitFor(() => {
    expect(
      /** @type {HTMLElement} */ (container.querySelector('.base')).clientWidth,
    ).toBeGreaterThan(0);
    expect(container.querySelector('.slider-bar')?.getAttribute('style')).toContain('width');
  });
};

describe('Slider', () => {
  afterEach(() => {
    setRTL(false);
  });

  it('renders a slider with the value and range', async () => {
    const screen = await renderSlider({
      value: 40,
      min: 0,
      max: 100,
      sliderLabel: 'Volume',
      class: 'custom',
    });

    const slider = screen.getByRole('slider', { name: 'Volume' });

    await expect.element(slider).toHaveAttribute('aria-valuenow', '40');
    await expect.element(slider).toHaveAttribute('aria-valuemin', '0');
    await expect.element(slider).toHaveAttribute('aria-valuemax', '100');
    await expect.element(slider).toHaveAttribute('tabindex', '0');
    expect(screen.container.querySelector('.sui.slider')?.classList.contains('custom')).toBe(true);
    await waitForInit(screen.container);

    const barWidth = /** @type {HTMLElement} */ (screen.container.querySelector('.base'))
      .clientWidth;

    // The thumb sits 40% along the track, and the bar is filled up to it
    expect(/** @type {HTMLElement} */ (slider.element()).style.insetInlineStart).toBe(
      `${barWidth * 0.4}px`,
    );
    expect(
      /** @type {HTMLElement} */ (screen.container.querySelector('.slider-bar')).style.width,
    ).toBe(`${barWidth * 0.4}px`);
  });

  it('reflects the state props', async () => {
    const screen = await renderSlider({
      hidden: true,
      disabled: true,
      readonly: true,
      invalid: true,
    });

    const wrapper = /** @type {HTMLElement} */ (screen.container.querySelector('.sui.slider'));
    const slider = /** @type {HTMLElement} */ (wrapper.querySelector('[role="slider"]'));

    expect(wrapper.hidden).toBe(true);
    expect(wrapper.classList.contains('disabled')).toBe(true);
    expect(wrapper.classList.contains('readonly')).toBe(true);
    expect(wrapper.classList.contains('invalid')).toBe(true);
    expect(slider.getAttribute('aria-hidden')).toBe('true');
    expect(slider.getAttribute('aria-disabled')).toBe('true');
    expect(slider.getAttribute('aria-readonly')).toBe('true');
    expect(slider.getAttribute('aria-invalid')).toBe('true');
    expect(slider.getAttribute('tabindex')).toBe('-1');
  });

  it('changes the value with the arrow keys, within the range', async () => {
    const onChange = vi.fn();
    /** @type {ComponentProps<typeof Slider>} */
    const props = $state({ value: 2, min: 0, max: 3, step: 1, onChange });
    const screen = await renderSlider(props);
    const slider = /** @type {HTMLElement} */ (screen.container.querySelector('[role="slider"]'));

    await waitForInit(screen.container);
    // Mounting the slider isn’t a change
    expect(onChange).not.toHaveBeenCalled();
    slider.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(props.value).toBe(3);
    await userEvent.keyboard('{ArrowUp}');
    expect(props.value).toBe(3);
    await userEvent.keyboard('{ArrowLeft}{ArrowDown}');
    expect(props.value).toBe(1);
    await vi.waitFor(() => {
      expect(onChange).toHaveBeenLastCalledWith({ value: 1 });
    });
    await expect.element(screen.getByRole('slider')).toHaveAttribute('aria-valuenow', '1');
  });

  it('fires the change event only when the user changes the value', async () => {
    const onChange = vi.fn();
    /** @type {ComponentProps<typeof Slider>} */
    const props = $state({ value: 10, min: 0, max: 10, step: 1, onChange });
    const screen = await renderSlider(props);
    const slider = /** @type {HTMLElement} */ (screen.container.querySelector('[role="slider"]'));
    const base = /** @type {HTMLElement} */ (screen.container.querySelector('.base'));

    await waitForInit(screen.container);
    // Resizing the track and updating the prop don’t fire the event either
    base.style.width = '200px';
    await vi.waitFor(() => {
      expect(slider.style.insetInlineStart).toBe(`${base.clientWidth}px`);
    });
    props.value = 5;
    await vi.waitFor(() => {
      expect(slider.style.insetInlineStart).toBe(`${base.clientWidth / 2}px`);
    });
    expect(onChange).not.toHaveBeenCalled();
    // Neither does a key that doesn’t move the thumb
    props.value = 10;
    slider.focus();
    await userEvent.keyboard('{ArrowRight}{End}');
    expect(onChange).not.toHaveBeenCalled();
    await userEvent.keyboard('{ArrowLeft}');
    expect(onChange).toHaveBeenCalledOnce();
    expect(onChange).toHaveBeenCalledWith({ value: 9 });
  });

  it('follows a change to the range after it’s mounted', async () => {
    /** @type {ComponentProps<typeof Slider>} */
    const props = $state({ value: 100, min: 0, max: 100, step: 1 });
    const screen = await renderSlider(props);
    const slider = /** @type {HTMLElement} */ (screen.container.querySelector('[role="slider"]'));
    const base = /** @type {HTMLElement} */ (screen.container.querySelector('.base'));

    await waitForInit(screen.container);
    props.max = 200;
    // The value is now in the middle of the track
    await vi.waitFor(() => {
      expect(slider.style.insetInlineStart).toBe(`${base.clientWidth / 2}px`);
    });
    slider.focus();
    await userEvent.keyboard('{End}');
    await expect.element(slider).toHaveAttribute('aria-valuenow', '200');
  });

  it('draws a value between two steps at the nearest one, and moves it to the adjacent step', async () => {
    /** @type {ComponentProps<typeof Slider>} */
    const props = $state({ value: 54, min: 0, max: 100, step: 10 });
    const screen = await renderSlider(props);
    const slider = /** @type {HTMLElement} */ (screen.container.querySelector('[role="slider"]'));

    await waitForInit(screen.container);

    const barWidth = /** @type {HTMLElement} */ (screen.container.querySelector('.base'))
      .clientWidth;

    // The value is kept as is until the user moves the thumb
    expect(slider.getAttribute('aria-valuenow')).toBe('54');
    expect(slider.style.insetInlineStart).toBe(`${barWidth * 0.5}px`);
    slider.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(props.value).toBe(60);
    props.value = 54;
    await userEvent.keyboard('{ArrowLeft}');
    expect(props.value).toBe(50);
    props.value = 56;
    await vi.waitFor(() => {
      expect(slider.style.insetInlineStart).toBe(`${barWidth * 0.6}px`);
    });
    await userEvent.keyboard('{PageDown}');
    expect(props.value).toBe(50);
    props.value = 56;
    await userEvent.keyboard('{PageUp}');
    expect(props.value).toBe(60);
  });

  it('jumps with Home, End and the Page keys', async () => {
    /** @type {ComponentProps<typeof Slider>} */
    const props = $state({ value: 50, min: 0, max: 100, step: 1 });
    const screen = await renderSlider(props);
    const slider = /** @type {HTMLElement} */ (screen.container.querySelector('[role="slider"]'));

    await waitForInit(screen.container);
    slider.focus();
    await userEvent.keyboard('{PageUp}');
    expect(props.value).toBe(60);
    await userEvent.keyboard('{PageDown}{PageDown}');
    expect(props.value).toBe(40);
    await userEvent.keyboard('{End}');
    expect(props.value).toBe(100);
    await userEvent.keyboard('{Home}');
    expect(props.value).toBe(0);
  });

  it('swallows the jump keys at either end so the page does not scroll, but nothing else', async () => {
    /** @type {ComponentProps<typeof Slider>} */
    const props = $state({ value: 0, min: 0, max: 100, step: 1 });
    const screen = await renderSlider(props);
    const slider = /** @type {HTMLElement} */ (screen.container.querySelector('[role="slider"]'));

    /**
     * Dispatch a cancelable keydown on the slider.
     * @param {string} key Key name.
     * @returns {KeyboardEvent} The dispatched event.
     */
    const press = (key) => {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });

      slider.dispatchEvent(event);

      return event;
    };

    await waitForInit(screen.container);
    slider.focus();
    // Already at the minimum: nothing moves, but the key is still the slider’s
    expect(press('Home').defaultPrevented).toBe(true);
    expect(press('PageDown').defaultPrevented).toBe(true);
    expect(props.value).toBe(0);
    // An arrow that can’t move is left alone, as is a key the slider has no use for
    expect(press('ArrowLeft').defaultPrevented).toBe(false);
    expect(press('a').defaultPrevented).toBe(false);
    expect(props.value).toBe(0);
  });

  it('is named only when a label is given, and reads out the option label as the value', async () => {
    const screen = await renderSlider({
      value: 1,
      min: 0,
      max: 2,
      optionLabels: ['Low', 'Mid', 'High'],
    });

    const slider = screen.getByRole('slider');

    await waitForInit(screen.container);
    expect(slider.element().hasAttribute('aria-label')).toBe(false);
    await expect.element(slider).toHaveAttribute('aria-valuetext', 'Mid');

    const labelled = await renderSlider({ value: 5, ariaLabelledby: 'volume-label' });

    expect(
      labelled.container.querySelector('[role="slider"]')?.getAttribute('aria-labelledby'),
    ).toBe('volume-label');
    // Labels that don’t line up with the steps aren’t used as value text
    expect(
      labelled.container.querySelector('[role="slider"]')?.hasAttribute('aria-valuetext'),
    ).toBe(false);
  });

  it('ignores the keyboard while disabled or read-only, or with a modifier', async () => {
    /** @type {ComponentProps<typeof Slider>} */
    const props = $state({ value: 2, readonly: true });
    const screen = await renderSlider(props);
    const slider = /** @type {HTMLElement} */ (screen.container.querySelector('[role="slider"]'));

    await waitForInit(screen.container);
    slider.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(props.value).toBe(2);

    props.readonly = false;
    await userEvent.keyboard('{Shift>}{ArrowRight}{/Shift}');
    expect(props.value).toBe(2);
    await userEvent.keyboard('{ArrowRight}');
    expect(props.value).toBe(3);
  });

  it('swaps the horizontal arrow keys in a right-to-left locale', async () => {
    setRTL(true);

    /** @type {ComponentProps<typeof Slider>} */
    const props = $state({ value: 2, min: 0, max: 5 });
    const screen = await renderSlider(props);
    const slider = /** @type {HTMLElement} */ (screen.container.querySelector('[role="slider"]'));

    await waitForInit(screen.container);
    slider.focus();
    await userEvent.keyboard('{ArrowLeft}');
    expect(props.value).toBe(3);
    await userEvent.keyboard('{ArrowRight}');
    expect(props.value).toBe(2);
    // Other keys are left alone
    await userEvent.keyboard('{Enter}');
    expect(props.value).toBe(2);

    // The physical position is mirrored as well: the minimum sits on the right
    const base = /** @type {HTMLElement} */ (screen.container.querySelector('.base'));
    const { left, width, top, height } = base.getBoundingClientRect();

    const init = {
      bubbles: true,
      clientX: left + width * 0.15,
      clientY: top + height / 2,
      screenX: left + width * 0.15,
      screenY: top + height / 2,
      pointerId: 1,
    };

    base.dispatchEvent(new PointerEvent('pointerdown', init));
    /** @type {HTMLElement} */ (base.querySelector('.base-bar')).dispatchEvent(
      new PointerEvent('pointerup', init),
    );
    expect(props.value).toBe(4);
  });

  it('ignores the pointer while read-only, and disables both thumbs', async () => {
    /** @type {ComponentProps<typeof Slider>} */
    const props = $state({ values: [2, 4], min: 0, max: 10, readonly: true, disabled: true });
    const screen = await renderSlider(props);

    await waitForInit(screen.container);

    const base = /** @type {HTMLElement} */ (screen.container.querySelector('.base'));
    const init = { bubbles: true, clientX: 0, clientY: 0, screenX: 0, screenY: 0, pointerId: 1 };

    base.dispatchEvent(new PointerEvent('pointerdown', init));
    document.dispatchEvent(
      new PointerEvent('pointermove', { ...init, clientX: 100, screenX: 100 }),
    );
    expect(props.values).toEqual([2, 4]);
    screen.container.querySelectorAll('[role="slider"]').forEach((thumb) => {
      expect(thumb.getAttribute('tabindex')).toBe('-1');
      expect(thumb.getAttribute('aria-disabled')).toBe('true');
    });
  });

  it('moves the thumb to the nearest step when the track is clicked', async () => {
    /** @type {ComponentProps<typeof Slider>} */
    const props = $state({ value: 0, min: 0, max: 10, step: 1 });
    const screen = await renderSlider(props);

    await waitForInit(screen.container);

    const base = /** @type {HTMLElement} */ (screen.container.querySelector('.base'));
    const { left, width, top, height } = base.getBoundingClientRect();
    const x = left + width * 0.72;
    const y = top + height / 2;
    const init = { bubbles: true, clientX: x, clientY: y, screenX: x, screenY: y, pointerId: 1 };

    base.dispatchEvent(new PointerEvent('pointerdown', init));
    /** @type {HTMLElement} */ (base.querySelector('.base-bar')).dispatchEvent(
      new PointerEvent('pointerup', init),
    );
    expect(props.value).toBe(7);
  });

  it('drags the thumb', async () => {
    /** @type {ComponentProps<typeof Slider>} */
    const props = $state({ value: 0, min: 0, max: 10, step: 1 });
    const screen = await renderSlider(props);

    await waitForInit(screen.container);

    const base = /** @type {HTMLElement} */ (screen.container.querySelector('.base'));
    const thumb = /** @type {HTMLElement} */ (base.querySelector('[role="slider"]'));
    const { left, width, top, height } = base.getBoundingClientRect();
    const y = top + height / 2;

    /**
     * Make a pointer event at the given fraction of the track.
     * @param {string} type Event type.
     * @param {number} fraction Position along the track.
     * @returns {PointerEvent} Event.
     */
    const at = (type, fraction) =>
      new PointerEvent(type, {
        bubbles: true,
        clientX: left + width * fraction,
        clientY: y,
        screenX: left + width * fraction,
        screenY: y,
        pointerId: 1,
      });

    thumb.dispatchEvent(at('pointerdown', 0));
    expect(props.value).toBe(0);
    document.dispatchEvent(at('pointermove', 0.3));
    expect(props.value).toBe(3);
    document.dispatchEvent(at('pointermove', 0.5));
    expect(props.value).toBe(5);
    // Becoming read-only mid-drag stops the thumb
    props.readonly = true;
    document.dispatchEvent(at('pointermove', 0.7));
    expect(props.value).toBe(5);
    props.readonly = false;
    // A release from another pointer doesn’t end the drag
    document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 2 }));
    document.dispatchEvent(at('pointermove', 0.6));
    expect(props.value).toBe(6);
    thumb.dispatchEvent(at('pointerup', 0.6));
    // Once released, further moves and releases are ignored
    document.dispatchEvent(at('pointermove', 0.9));
    thumb.dispatchEvent(at('pointerup', 0.9));
    expect(props.value).toBe(6);
  });

  it('ends a mouse drag once the primary button is no longer held down', async () => {
    /** @type {ComponentProps<typeof Slider>} */
    const props = $state({ value: 0, min: 0, max: 10, step: 1 });
    const screen = await renderSlider(props);

    await waitForInit(screen.container);

    const base = /** @type {HTMLElement} */ (screen.container.querySelector('.base'));
    const thumb = /** @type {HTMLElement} */ (base.querySelector('[role="slider"]'));
    const { left, width, top, height } = base.getBoundingClientRect();
    const y = top + height / 2;

    /**
     * Make a mouse pointer event at the given fraction of the track.
     * @param {string} type Event type.
     * @param {number} fraction Position along the track.
     * @param {number} buttons Buttons held down.
     * @returns {PointerEvent} Event.
     */
    const at = (type, fraction, buttons) =>
      new PointerEvent(type, {
        bubbles: true,
        clientX: left + width * fraction,
        clientY: y,
        screenX: left + width * fraction,
        screenY: y,
        pointerId: 1,
        pointerType: 'mouse',
        button: 0,
        buttons,
      });

    thumb.dispatchEvent(at('pointerdown', 0, 1));
    document.dispatchEvent(at('pointermove', 0.3, 1));
    expect(props.value).toBe(3);
    // The `pointerup` event was lost, but the button has been released
    document.dispatchEvent(at('pointermove', 0.5, 0));
    expect(props.value).toBe(3);
    document.dispatchEvent(at('pointermove', 0.8, 1));
    expect(props.value).toBe(3);
  });

  it('stops listening to the pointer when unmounted in the middle of a drag', async () => {
    /** @type {ComponentProps<typeof Slider>} */
    const props = $state({ value: 0, min: 0, max: 10, step: 1 });
    const screen = await renderSlider(props);

    await waitForInit(screen.container);

    const base = /** @type {HTMLElement} */ (screen.container.querySelector('.base'));
    const thumb = /** @type {HTMLElement} */ (base.querySelector('[role="slider"]'));
    const { left, width } = base.getBoundingClientRect();

    thumb.dispatchEvent(
      new PointerEvent('pointerdown', {
        bubbles: true,
        clientX: left,
        screenX: left,
        pointerId: 1,
      }),
    );
    await screen.unmount();
    document.dispatchEvent(
      new PointerEvent('pointermove', {
        bubbles: true,
        clientX: left + width / 2,
        screenX: left + width / 2,
        pointerId: 1,
      }),
    );
    expect(props.value).toBe(0);
  });

  it('supports two thumbs that cannot cross each other', async () => {
    const onChange = vi.fn();

    /** @type {ComponentProps<typeof Slider>} */
    const props = $state({
      values: [2, 4],
      min: 0,
      max: 10,
      step: 1,
      sliderLabels: ['From', 'To'],
      onChange,
    });

    const screen = await renderSlider(props);
    const from = screen.getByRole('slider', { name: 'From' });
    const to = screen.getByRole('slider', { name: 'To' });

    await waitForInit(screen.container);
    await expect.element(from).toHaveAttribute('aria-valuenow', '2');
    await expect.element(to).toHaveAttribute('aria-valuenow', '4');

    const bar = /** @type {HTMLElement} */ (screen.container.querySelector('.slider-bar'));

    const barWidth = /** @type {HTMLElement} */ (screen.container.querySelector('.base'))
      .clientWidth;

    expect(bar.style.insetInlineStart).toBe(`${barWidth * 0.2}px`);
    expect(bar.style.width).toBe(`${barWidth * 0.2}px`);

    /** @type {HTMLElement} */ (from.element()).focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(props.values).toEqual([3, 4]);
    // The first thumb stops short of the second one
    await userEvent.keyboard('{ArrowRight}');
    expect(props.values).toEqual([3, 4]);

    /** @type {HTMLElement} */ (to.element()).focus();
    await userEvent.keyboard('{ArrowLeft}');
    expect(props.values).toEqual([3, 4]);
    await userEvent.keyboard('{ArrowRight}');
    expect(props.values).toEqual([3, 5]);
    await vi.waitFor(() => {
      expect(onChange).toHaveBeenLastCalledWith({ values: [3, 5] });
    });
  });

  it('stops a thumb at the other one instead of ignoring a move past it', async () => {
    /** @type {ComponentProps<typeof Slider>} */
    const props = $state({
      values: [20, 30],
      min: 0,
      max: 100,
      step: 1,
      sliderLabels: ['From', 'To'],
    });

    const screen = await renderSlider(props);
    const from = screen.getByRole('slider', { name: 'From' });
    const to = screen.getByRole('slider', { name: 'To' });

    await waitForInit(screen.container);

    /** @type {HTMLElement} */ (to.element()).focus();
    await userEvent.keyboard('{Home}');
    expect(props.values).toEqual([20, 21]);
    await userEvent.keyboard('{End}');
    expect(props.values).toEqual([20, 100]);

    /** @type {HTMLElement} */ (from.element()).focus();
    await userEvent.keyboard('{End}');
    expect(props.values).toEqual([99, 100]);
    await userEvent.keyboard('{Home}');
    expect(props.values).toEqual([0, 100]);

    props.values = [20, 25];
    /** @type {HTMLElement} */ (from.element()).focus();
    await userEvent.keyboard('{PageUp}');
    expect(props.values).toEqual([24, 25]);
    /** @type {HTMLElement} */ (to.element()).focus();
    await userEvent.keyboard('{PageDown}');
    expect(props.values).toEqual([24, 25]);
    props.values = [20, 25];
    await userEvent.keyboard('{PageDown}');
    expect(props.values).toEqual([20, 21]);

    // Drag the first thumb past the second one in a single move
    props.values = [20, 30];
    await expect.element(from).toHaveAttribute('aria-valuenow', '20');
    await expect.element(to).toHaveAttribute('aria-valuenow', '30');

    const thumb = /** @type {HTMLElement} */ (from.element());

    const { left, width } = /** @type {HTMLElement} */ (
      screen.container.querySelector('.base')
    ).getBoundingClientRect();

    const startX = left + width * 0.2;
    const endX = left + width * 0.8;

    thumb.dispatchEvent(
      new PointerEvent('pointerdown', {
        bubbles: true,
        clientX: startX,
        screenX: startX,
        pointerId: 1,
      }),
    );
    document.dispatchEvent(
      new PointerEvent('pointermove', {
        bubbles: true,
        clientX: endX,
        screenX: endX,
        pointerId: 1,
      }),
    );
    thumb.dispatchEvent(
      new PointerEvent('pointerup', { bubbles: true, clientX: endX, screenX: endX, pointerId: 1 }),
    );
    expect(props.values).toEqual([29, 30]);
  });

  it('moves the thumb nearest to the click on the track of a two-thumb slider', async () => {
    const onChange = vi.fn();
    /** @type {ComponentProps<typeof Slider>} */
    const props = $state({ values: [2, 4], min: 0, max: 10, step: 1, onChange });
    const screen = await renderSlider(props);

    await waitForInit(screen.container);

    const base = /** @type {HTMLElement} */ (screen.container.querySelector('.base'));
    const bar = /** @type {HTMLElement} */ (base.querySelector('.base-bar'));
    const { left, width, top, height } = base.getBoundingClientRect();

    /**
     * Click the track at the given fraction.
     * @param {number} fraction Position along the track.
     */
    const clickAt = (fraction) => {
      const x = left + width * fraction;
      const y = top + height / 2;
      const init = { bubbles: true, clientX: x, clientY: y, screenX: x, screenY: y, pointerId: 1 };

      base.dispatchEvent(new PointerEvent('pointerdown', init));
      bar.dispatchEvent(new PointerEvent('pointerup', init));
    };

    expect(onChange).not.toHaveBeenCalled();
    // Past the second thumb
    clickAt(0.9);
    expect(props.values).toEqual([2, 9]);
    // Before the first thumb
    clickAt(0.1);
    expect(props.values).toEqual([1, 9]);
    // Between the thumbs, closer to the second one
    clickAt(0.6);
    expect(props.values).toEqual([1, 6]);
    // Between the thumbs, closer to the first one
    clickAt(0.3);
    expect(props.values).toEqual([3, 6]);
    // On a thumb’s current step, nothing changes
    clickAt(0.3);
    expect(props.values).toEqual([3, 6]);
    expect(onChange).toHaveBeenCalledTimes(4);
    expect(onChange).toHaveBeenLastCalledWith({ values: [3, 6] });
  });

  it('drags the second thumb, and stops dragging when the page is clicked', async () => {
    /** @type {ComponentProps<typeof Slider>} */
    const props = $state({
      values: [2, 4],
      min: 0,
      max: 10,
      step: 1,
      sliderLabels: ['From', 'To'],
    });

    const screen = await renderSlider(props);

    await waitForInit(screen.container);

    const base = /** @type {HTMLElement} */ (screen.container.querySelector('.base'));
    const thumb = /** @type {HTMLElement} */ (screen.getByRole('slider', { name: 'To' }).element());
    const { left, width, top, height } = base.getBoundingClientRect();

    /**
     * Make a pointer event at the given fraction of the track.
     * @param {string} type Event type.
     * @param {number} fraction Position along the track.
     * @returns {PointerEvent} Event.
     */
    const at = (type, fraction) =>
      new PointerEvent(type, {
        bubbles: true,
        clientX: left + width * fraction,
        clientY: top + height / 2,
        screenX: left + width * fraction,
        screenY: top + height / 2,
        pointerId: 1,
      });

    thumb.dispatchEvent(at('pointerdown', 0.4));
    document.dispatchEvent(at('pointermove', 0.8));
    expect(props.values).toEqual([2, 8]);
    // It cannot be dragged past the first thumb, but stops one step short of it
    document.dispatchEvent(at('pointermove', 0.1));
    expect(props.values).toEqual([2, 3]);
    // A click anywhere on the page ends the drag
    document.body.click();
    document.dispatchEvent(at('pointermove', 0.9));
    expect(props.values).toEqual([2, 3]);
  });

  it('renders the option labels along the track', async () => {
    const screen = await renderSlider({ value: 0, optionLabels: ['Low', 'Mid', 'High'] });

    await waitForInit(screen.container);

    const labels = /** @type {HTMLElement[]} */ ([...screen.container.querySelectorAll('.label')]);

    const barWidth = /** @type {HTMLElement} */ (screen.container.querySelector('.base'))
      .clientWidth;

    expect(labels.map((label) => label.textContent?.trim())).toEqual(['Low', 'Mid', 'High']);
    expect(labels[0].style.insetInlineStart).toBe('0px');
    expect(labels[1].style.insetInlineStart).toBe(`${barWidth / 2}px`);
    expect(labels[2].style.insetInlineStart).toBe(`${barWidth}px`);
  });

  it('shows the label above the slider, and focuses the thumb on a click', async () => {
    const screen = await renderSlider({ sliderLabel: 'Volume', showLabelAbove: true });
    const label = screen.getByText('Volume', { exact: true });
    const thumb = screen.getByRole('slider', { name: 'Volume' });

    expect(label.element().getBoundingClientRect().bottom).toBeLessThanOrEqual(
      thumb.element().getBoundingClientRect().top,
    );
    // A single thumb is named by its own label
    expect(screen.container.querySelector('[role="group"]')).toBeNull();
    await label.click();
    await expect.element(thumb).toHaveFocus();
  });

  it('names a multi-thumb slider’s pair of thumbs with the label above', async () => {
    const screen = await renderSlider({
      sliderLabel: 'Price',
      values: [20, 80],
      sliderLabels: ['Minimum', 'Maximum'],
      showLabelAbove: true,
    });

    await expect.element(screen.getByRole('group', { name: 'Price' })).toBeVisible();
    await screen.getByText('Price', { exact: true }).click();
    await expect.element(screen.getByRole('slider', { name: 'Minimum' })).toHaveFocus();
  });

  it('shows no label above without the option or a label', async () => {
    const screen = await renderSlider({ sliderLabel: 'Volume' });
    const unlabeled = await renderSlider({ showLabelAbove: true });

    expect(screen.container.querySelector('label')).toBeNull();
    expect(unlabeled.container.querySelector('label')).toBeNull();
  });

  it('doesn’t highlight the track while pointing at the label above', async () => {
    const screen = await renderSlider({ sliderLabel: 'Volume', showLabelAbove: true });
    const bar = /** @type {HTMLElement} */ (screen.container.querySelector('.base-bar'));
    const idle = getComputedStyle(bar).backgroundColor;

    await userEvent.hover(screen.getByText('Volume', { exact: true }));
    expect(getComputedStyle(bar).backgroundColor).toBe(idle);
    await userEvent.hover(/** @type {HTMLElement} */ (screen.container.querySelector('.base')));
    await expect.poll(() => getComputedStyle(bar).backgroundColor).not.toBe(idle);
  });

  it('keeps a read-only slider’s track neutral while pointed at', async () => {
    const screen = await renderSlider({ sliderLabel: 'Volume', readonly: true });
    const bar = /** @type {HTMLElement} */ (screen.container.querySelector('.base-bar'));
    const idle = getComputedStyle(bar).backgroundColor;

    await userEvent.hover(/** @type {HTMLElement} */ (screen.container.querySelector('.base')));
    expect(getComputedStyle(bar).backgroundColor).toBe(idle);
  });

  it('shows no value for `null`, with the thumb at the start', async () => {
    const screen = await renderSlider({ value: null, min: -5, max: 5, sliderLabel: 'Volume' });
    const slider = screen.getByRole('slider', { name: 'Volume' });

    await waitForInit(screen.container);
    // ARIA requires a number, so the text is what says there’s none
    await expect.element(slider).toHaveAttribute('aria-valuenow', '-5');
    await expect.element(slider).toHaveAttribute('aria-valuetext', 'No value');
    expect(/** @type {HTMLElement} */ (slider.element()).style.insetInlineStart).toBe('0px');
    expect(screen.container.querySelector('.sui.slider')?.classList.contains('empty')).toBe(true);
  });

  it.each([
    ['{ArrowRight}', -5],
    ['{ArrowLeft}', -5],
    ['{Home}', -5],
    ['{End}', 5],
    ['{PageUp}', -5],
    ['{PageDown}', -5],
  ])('sets a value with %s when there is none', async (key, expected) => {
    const onChange = vi.fn();
    const screen = await renderSlider({ value: null, min: -5, max: 5, onChange });
    const slider = screen.getByRole('slider');

    await waitForInit(screen.container);
    /** @type {HTMLElement} */ (slider.element()).focus();
    await userEvent.keyboard(key);
    await expect.element(slider).toHaveAttribute('aria-valuenow', String(expected));
    await expect.element(slider).not.toHaveAttribute('aria-valuetext');
    expect(onChange).toHaveBeenCalledExactlyOnceWith({ value: expected });
  });

  it('sets the minimum when the thumb of a slider without a value is clicked', async () => {
    const onChange = vi.fn();
    const screen = await renderSlider({ value: null, min: 1, max: 5, onChange });
    const slider = screen.getByRole('slider');

    await waitForInit(screen.container);

    const thumb = /** @type {HTMLElement} */ (slider.element());

    const { left, top } = /** @type {HTMLElement} */ (
      screen.container.querySelector('.base')
    ).getBoundingClientRect();

    const init = { bubbles: true, clientX: left, clientY: top, screenX: left, screenY: top };

    thumb.dispatchEvent(new PointerEvent('pointerdown', { ...init, pointerId: 1 }));
    thumb.dispatchEvent(new PointerEvent('pointerup', { ...init, pointerId: 1 }));
    await expect.element(slider).toHaveAttribute('aria-valuenow', '1');
    expect(onChange).toHaveBeenCalledExactlyOnceWith({ value: 1 });
  });

  it('keeps the thumb of a read-only slider without a value neutral', async () => {
    const empty = await renderSlider({ value: null, readonly: true, sliderLabel: 'Empty' });
    const filled = await renderSlider({ value: 0, readonly: true, sliderLabel: 'Filled' });

    /**
     * Get the border color of a thumb.
     * @param {typeof empty} screen Rendered slider.
     * @param {string} name Slider label.
     * @returns {string} Color.
     */
    const getColor = (screen, name) =>
      getComputedStyle(screen.getByRole('slider', { name }).element()).borderTopColor;

    await expect.poll(() => getColor(empty, 'Empty')).not.toBe(getColor(filled, 'Filled'));
  });

  it('leaves the value when a press on the track is cancelled', async () => {
    const onChange = vi.fn();
    const screen = await renderSlider({ value: 0, onChange });

    await waitForInit(screen.container);

    const bar = /** @type {HTMLElement} */ (screen.container.querySelector('.base-bar'));
    const { right, top } = bar.getBoundingClientRect();
    const init = { bubbles: true, clientX: right, clientY: top, screenX: right, screenY: top };

    bar.dispatchEvent(new PointerEvent('pointerdown', { ...init, pointerId: 1 }));
    bar.dispatchEvent(new PointerEvent('pointercancel', { ...init, pointerId: 1 }));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('does not write into the `values` array it is given, which may be frozen', async () => {
    const values = /** @type {[number, number]} */ (Object.freeze([20, 80]));
    const onChange = vi.fn();
    const screen = await renderSlider({ values, sliderLabels: ['a', 'b'], onChange });

    await waitForInit(screen.container);

    const thumb = /** @type {HTMLElement} */ (screen.container.querySelector('[role="slider"]'));

    thumb.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(onChange).toHaveBeenCalledWith({ values: [21, 80] });
    await vi.waitFor(() => expect(thumb.getAttribute('aria-valuenow')).toBe('21'));
    expect(values).toEqual([20, 80]);
  });
});
