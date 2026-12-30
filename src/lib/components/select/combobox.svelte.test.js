import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { userEvent } from 'vitest/browser';
import ComboboxFixture from './combobox-fixture.test.svelte';

/**
 * @import { ComponentProps } from 'svelte';
 */

/**
 * Get the listbox rendered in the popup.
 * @returns {HTMLElement | null} Element.
 */
const getListbox = () => document.querySelector('dialog.popup [role="listbox"]');

/**
 * Wait for the dropdown to be expanded, with its options rendered.
 * @param {number} count Number of options expected.
 */
const waitForOptions = async (count) => {
  await vi.waitFor(() => {
    expect(getListbox()?.querySelectorAll('[role="option"]')).toHaveLength(count);
  });
};

describe('Combobox', () => {
  it('renders a combobox with the state attributes', async () => {
    const screen = await render(ComboboxFixture, {
      editable: false,
      disabled: true,
      readonly: true,
    });

    const combobox = screen.getByRole('combobox', { name: 'Fruit' });

    await expect.element(combobox).toHaveAttribute('aria-expanded', 'false');
    await expect.element(combobox).toHaveAttribute('aria-haspopup', 'listbox');
    await expect.element(combobox).toHaveAttribute('aria-disabled', 'true');
    await expect.element(combobox).toHaveAttribute('aria-readonly', 'true');
    await expect.element(combobox).toHaveAttribute('tabindex', '-1');
    expect(combobox.element().textContent).toContain('Select an option…');
    // The options are not rendered while collapsed
    expect(screen.container.querySelector('[role="option"]')).toBeNull();
    expect(screen.container.querySelector('.idle-host [role="listbox"]')).not.toBeNull();
  });

  it.each([true, false])('takes a custom ID with editable=%s', async (editable) => {
    const screen = await render(ComboboxFixture, { id: 'my-field', editable });

    // A label elsewhere can point to it
    await expect.element(screen.getByRole('combobox')).toHaveAttribute('id', 'my-field');
  });

  it('opens the dropdown and selects an option', async () => {
    const onChange = vi.fn();
    /** @type {ComponentProps<typeof ComboboxFixture>} */
    const props = $state({ editable: false, value: undefined, onChange });
    const screen = await render(ComboboxFixture, props);
    const combobox = screen.getByRole('combobox', { name: 'Fruit' });

    await combobox.click();
    await expect.element(combobox).toHaveAttribute('aria-expanded', 'true');
    await waitForOptions(3);
    // The list goes by the name of the combobox
    expect(getListbox()?.getAttribute('aria-label')).toBe('Fruit');
    expect(combobox.element().getAttribute('aria-controls')).toBe(
      getListbox()?.closest('.content')?.id,
    );
    // A short list has no filter
    expect(document.querySelector('dialog.popup .search-bar')).toBeNull();

    await screen.getByRole('option', { name: 'Banana' }).click();
    await vi.waitFor(() => {
      expect(props.value).toBe('banana');
    });
    expect(onChange).toHaveBeenCalledOnce();
    expect(onChange.mock.calls[0][0].detail.value).toBe('banana');
    expect(onChange.mock.calls[0][0].detail.label).toBe('Banana');
    await expect.element(combobox).toHaveAttribute('aria-expanded', 'false');
    expect(combobox.element().textContent).toContain('Banana');
    expect(combobox.element().classList.contains('selected')).toBe(true);
    await vi.waitFor(() => {
      expect(getListbox()).toBeNull();
    });
  });

  it('resolves the label of a value set from outside', async () => {
    /** @type {ComponentProps<typeof ComboboxFixture>} */
    const props = $state({ editable: false, value: 'cherry' });
    const screen = await render(ComboboxFixture, props);
    const combobox = screen.getByRole('combobox');

    await vi.waitFor(() => {
      expect(combobox.element().textContent).toContain('Cherry');
    });
    props.value = 'apple';
    await vi.waitFor(() => {
      expect(combobox.element().textContent).toContain('Apple');
    });
  });

  it('takes the initial value from the option marked as selected', async () => {
    const onChange = vi.fn();

    /** @type {ComponentProps<typeof ComboboxFixture>} */
    const props = $state({
      editable: false,
      value: undefined,
      initiallySelected: 'Banana',
      onChange,
    });

    const screen = await render(ComboboxFixture, props);

    await vi.waitFor(() => {
      expect(props.value).toBe('banana');
    });
    expect(screen.getByRole('combobox').element().textContent).toContain('Banana');
    expect(onChange).toHaveBeenCalledOnce();
    expect(onChange.mock.calls[0][0].detail).toEqual({
      target: undefined,
      type: 'string',
      name: undefined,
      label: 'Banana',
      value: 'banana',
    });
  });

  it('reveals the selected option when expanded', async () => {
    /** @type {ComponentProps<typeof ComboboxFixture>} */
    const props = $state({ editable: false, value: 'cherry' });
    const screen = await render(ComboboxFixture, props);

    await screen.getByRole('combobox').click();
    await waitForOptions(3);
    await vi.waitFor(() => {
      const listbox = /** @type {HTMLElement} */ (getListbox());
      const cherry = screen.getByRole('option', { name: 'Cherry' }).element();

      expect(cherry.getAttribute('aria-selected')).toBe('true');
      expect(cherry.classList.contains('focused')).toBe(true);
      expect(listbox.getAttribute('aria-activedescendant')).toBe(cherry.id);
    });
  });

  it('keeps the selected option selected after it was hidden by the filter', async () => {
    /** @type {ComponentProps<typeof ComboboxFixture>} */
    const props = $state({ editable: false, count: 7, value: 'banana' });
    const screen = await render(ComboboxFixture, props);
    const combobox = screen.getByRole('combobox', { name: 'Fruit' });
    /**
     * Get the Banana option, whether it’s hidden or not.
     * @returns {HTMLElement | null} Option.
     */
    const getBanana = () => document.querySelector('[role="option"][data-label="Banana"]');

    await combobox.click();
    await waitForOptions(7);
    await screen.getByRole('searchbox', { name: 'Filter Options' }).fill('ch');
    await vi.waitFor(() => {
      expect(getBanana()?.hidden).toBe(true);
    });
    /** @type {HTMLElement} */ (document.querySelector('dialog.popup')).click();
    await expect.element(combobox).toHaveAttribute('aria-expanded', 'false');
    await vi.waitFor(() => {
      expect(getListbox()).toBeNull();
    });

    await combobox.click();
    await waitForOptions(7);
    await vi.waitFor(() => {
      expect(getBanana()?.hidden).toBe(false);
      expect(getBanana()?.getAttribute('aria-selected')).toBe('true');
      expect(getBanana()?.classList.contains('focused')).toBe(true);
    });
    expect(props.value).toBe('banana');
  });

  it('keeps the expand button out of the way in the non-editable mode', async () => {
    const screen = await render(ComboboxFixture, { editable: false });
    const toggle = screen.getByRole('button', { name: 'Expand' });

    // The combobox itself is the anchor, so the button is neither focusable nor clickable
    await expect.element(toggle).toHaveAttribute('tabindex', '-1');
    expect(getComputedStyle(toggle.element()).pointerEvents).toBe('none');
  });

  it('has nothing to reveal when no option is selected', async () => {
    const screen = await render(ComboboxFixture, { editable: false });

    await screen.getByRole('combobox').click();
    await waitForOptions(3);
    await new Promise((resolve) => {
      setTimeout(resolve, 200);
    });
    expect(getListbox()?.hasAttribute('aria-activedescendant')).toBe(false);
    expect(getListbox()?.querySelector('.focused')).toBeNull();
    // A click on the list itself, outside any option, selects nothing
    /** @type {HTMLElement} */ (getListbox()).click();
    await expect.element(screen.getByRole('combobox')).toHaveAttribute('aria-expanded', 'true');
  });

  it('toggles the dropdown with the expand button in the editable mode', async () => {
    const screen = await render(ComboboxFixture, { editable: true });
    const input = screen.getByRole('combobox');
    const toggle = screen.getByRole('button', { name: 'Expand' });

    // The text field is the tab stop, which keeps the focus while the button toggles the dropdown
    await expect.element(toggle).toHaveAttribute('tabindex', '-1');
    await toggle.click();
    await expect.element(input).toHaveAttribute('aria-expanded', 'true');
    await expect.element(input).toHaveFocus();
    await expect.element(screen.getByRole('button', { name: 'Collapse' })).toBeVisible();
    await waitForOptions(3);
    expect(
      screen.getByRole('button', { name: 'Collapse' }).element().getAttribute('aria-controls'),
    ).toBe(getListbox()?.closest('dialog')?.id);

    // Clicking outside closes the dropdown
    /** @type {HTMLElement} */ (document.querySelector('dialog.popup')).click();
    await expect.element(input).toHaveAttribute('aria-expanded', 'false');
    await vi.waitFor(() => {
      expect(getListbox()).toBeNull();
    });
  });

  it('renders an editable text input in the editable mode', async () => {
    /** @type {ComponentProps<typeof ComboboxFixture>} */
    const props = $state({ editable: true, value: 'apple' });
    const screen = await render(ComboboxFixture, props);
    const input = screen.getByRole('combobox', { name: 'Fruit' });

    expect(input.element().tagName).toBe('INPUT');
    await expect.element(input).toHaveValue('apple');
    await expect.element(input).toHaveAttribute('aria-haspopup', 'listbox');
    await expect.element(input).toHaveAttribute('aria-autocomplete', 'list');
    await expect
      .element(screen.getByRole('button', { name: 'Expand' }))
      .toHaveAttribute('tabindex', '-1');
    expect(screen.container.querySelector('.sui.combobox')?.classList.contains('editable')).toBe(
      true,
    );

    await screen.getByRole('button', { name: 'Expand' }).click();
    await waitForOptions(3);
    await screen.getByRole('option', { name: 'Cherry' }).click();
    await vi.waitFor(() => {
      expect(props.value).toBe('cherry');
    });
    await expect.element(input).toHaveValue('cherry');
  });

  it('shows a filter for a long list and reports when nothing matches', async () => {
    const screen = await render(ComboboxFixture, { editable: false, count: 7 });

    await screen.getByRole('combobox').click();
    await waitForOptions(7);

    const filter = screen.getByRole('searchbox', { name: 'Filter Options' });

    await expect.element(filter).toBeVisible();
    expect(filter.element().getAttribute('aria-controls')).toBe(getListbox()?.id);
    await filter.fill('an');
    await vi.waitFor(() => {
      const visible = [...(getListbox()?.querySelectorAll('[role="option"]') ?? [])].filter(
        (option) => !(/** @type {HTMLElement} */ (option).hidden),
      );

      expect(visible.map((option) => option.getAttribute('data-label'))).toEqual(['Banana']);
    });
    expect(document.querySelector('dialog.popup .no-options')).toBeNull();

    await filter.fill('zzz');
    await vi.waitFor(() => {
      expect(document.querySelector('dialog.popup .no-options')?.textContent).toContain(
        'No matching options found',
      );
    });

    // The arrow keys and Enter go through to the listbox
    await filter.fill('');
    await vi.waitFor(() => {
      expect(document.querySelector('dialog.popup .no-options')).toBeNull();
      expect(getListbox()?.querySelectorAll('[role="option"][aria-hidden="false"]')).toHaveLength(
        7,
      );
    });
    // The listbox picks its members up again asynchronously, so keep pressing until it does
    await vi.waitFor(async () => {
      await userEvent.keyboard('{ArrowDown}');
      expect(getListbox()?.querySelector('[role="option"].focused')).not.toBeNull();
    });
  });

  it('hides the filter when the threshold is disabled', async () => {
    const screen = await render(ComboboxFixture, {
      editable: false,
      count: 7,
      filterThreshold: -1,
    });

    await screen.getByRole('combobox').click();
    await waitForOptions(7);
    expect(document.querySelector('dialog.popup .search-bar')).toBeNull();
  });

  it('opens the dropdown with the arrow keys', async () => {
    const screen = await render(ComboboxFixture, { editable: false });
    const combobox = screen.getByRole('combobox', { name: 'Fruit' });

    /** @type {HTMLElement} */ (combobox.element()).focus();
    await userEvent.keyboard('{ArrowDown}');
    await expect.element(combobox).toHaveAttribute('aria-expanded', 'true');
    await waitForOptions(3);
    await userEvent.keyboard('{Escape}');
    await expect.element(combobox).toHaveAttribute('aria-expanded', 'false');
    await vi.waitFor(() => {
      expect(document.activeElement).toBe(combobox.element());
    });
    await userEvent.keyboard('{Alt>}{ArrowDown}{/Alt}');
    await expect.element(combobox).toHaveAttribute('aria-expanded', 'true');
  });

  it('picks an option by its first letters while collapsed', async () => {
    const onChange = vi.fn();
    /** @type {ComponentProps<typeof ComboboxFixture>} */
    const props = $state({ editable: false, value: undefined, count: 7, onChange });
    const screen = await render(ComboboxFixture, props);
    const combobox = screen.getByRole('combobox', { name: 'Fruit' });

    /** @type {HTMLElement} */ (combobox.element()).focus();
    await userEvent.keyboard('c');
    await vi.waitFor(() => {
      expect(props.value).toBe('cherry');
    });
    expect(combobox.element().textContent).toContain('Cherry');
    expect(combobox.element().getAttribute('aria-expanded')).toBe('false');
    expect(onChange).toHaveBeenCalledOnce();
    expect(onChange.mock.calls[0][0].detail).toMatchObject({ value: 'cherry', label: 'Cherry' });

    // Quick successive keys make up one prefix, so let the previous one expire first; a match on
    // the current option is not a change
    await new Promise((resolve) => {
      setTimeout(resolve, 600);
    });
    await userEvent.keyboard('gr');
    await vi.waitFor(() => {
      expect(props.value).toBe('grape');
    });
    await userEvent.keyboard('gr');
    expect(onChange).toHaveBeenCalledTimes(2);

    // A key that matches nothing is still swallowed, so the browser doesn’t start searching the
    // page (Firefox find-as-you-type)
    const miss = new KeyboardEvent('keydown', { key: 'z', bubbles: true, cancelable: true });

    combobox.element().dispatchEvent(miss);
    expect(miss.defaultPrevented).toBe(true);
    expect(props.value).toBe('grape');
  });

  it('does not open while disabled or read-only', async () => {
    /** @type {ComponentProps<typeof ComboboxFixture>} */
    const props = $state({ editable: false, disabled: true });
    const screen = await render(ComboboxFixture, props);

    const combobox = /** @type {HTMLElement} */ (
      screen.container.querySelector('[role="combobox"]')
    );

    const toggle = /** @type {HTMLButtonElement} */ (screen.container.querySelector('.sui.button'));

    combobox.click();
    toggle.click();
    await new Promise((resolve) => {
      setTimeout(resolve, 100);
    });
    expect(combobox.getAttribute('aria-expanded')).toBe('false');

    props.disabled = false;
    props.readonly = true;
    await vi.waitFor(() => {
      expect(combobox.getAttribute('aria-readonly')).toBe('true');
    });
    combobox.click();
    toggle.click();
    await new Promise((resolve) => {
      setTimeout(resolve, 100);
    });
    expect(combobox.getAttribute('aria-expanded')).toBe('false');
  });

  it('updates the value and fires Change as the user types in the editable mode', async () => {
    const onChange = vi.fn();
    /** @type {ComponentProps<typeof ComboboxFixture>} */
    const props = $state({ editable: true, value: undefined, onChange });
    const screen = await render(ComboboxFixture, props);
    const input = screen.getByRole('combobox', { name: 'Fruit' });

    await input.fill('kiwi');
    await vi.waitFor(() => {
      expect(props.value).toBe('kiwi');
    });
    expect(onChange).toHaveBeenCalled();
    expect(onChange.mock.lastCall?.[0].detail.value).toBe('kiwi');
    expect(onChange.mock.lastCall?.[0].detail.target).toBe(input.element());
  });

  it('leaves Space and Enter to the text input in the editable mode', async () => {
    /** @type {ComponentProps<typeof ComboboxFixture>} */
    const props = $state({ editable: true, value: undefined });
    const screen = await render(ComboboxFixture, props);
    const input = screen.getByRole('combobox', { name: 'Fruit' });

    await input.click();
    await userEvent.keyboard('New York{Enter}');
    await vi.waitFor(() => {
      expect(props.value).toBe('New York');
    });
    expect(input.element().getAttribute('aria-expanded')).toBe('false');
    expect(document.querySelector('dialog.popup [role="listbox"]')).toBeNull();
  });

  it('applies the rest props to the inner control only', async () => {
    const onclick = vi.fn();

    const screen = await render(ComboboxFixture, {
      editable: false,
      onclick,
      'data-testid': 'fruit',
    });

    await screen.getByRole('combobox').click();
    expect(onclick).toHaveBeenCalledOnce();
    expect(screen.container.querySelectorAll('[data-testid="fruit"]')).toHaveLength(1);
    expect(screen.getByRole('combobox').element().getAttribute('data-testid')).toBe('fruit');
  });

  it('clears the label and the selection when the value matches no option', async () => {
    /** @type {ComponentProps<typeof ComboboxFixture>} */
    const props = $state({ editable: false, value: 'cherry' });
    const screen = await render(ComboboxFixture, props);
    const combobox = screen.getByRole('combobox');

    await vi.waitFor(() => {
      expect(combobox.element().textContent).toContain('Cherry');
    });
    props.value = 'unknown';
    await vi.waitFor(() => {
      expect(combobox.element().textContent).not.toContain('Cherry');
    });
    await combobox.click();
    await waitForOptions(3);
    expect(getListbox()?.querySelector('[aria-selected="true"]')).toBeNull();
    /** @type {HTMLElement} */ (document.querySelector('dialog.popup')).click();
    await vi.waitFor(() => {
      expect(getListbox()).toBeNull();
    });
    props.value = undefined;
    await vi.waitFor(() => {
      expect(combobox.element().textContent).toContain('Select an option…');
    });
  });

  describe('auto-complete', () => {
    /**
     * Get the options shown in the dropdown, leaving out those filtered out.
     * @returns {string[]} Labels.
     */
    const getShownOptions = () =>
      [...(getListbox()?.querySelectorAll('[role="option"]') ?? [])]
        .filter((option) => !(/** @type {HTMLElement} */ (option).hidden))
        .map((option) => /** @type {string} */ (option.getAttribute('data-label')));

    it('opens the dropdown with the options matching the text as the user types', async () => {
      const screen = await render(ComboboxFixture, { editable: true, count: 7 });
      const input = screen.getByRole('combobox', { name: 'Fruit' });

      await input.click();
      await userEvent.keyboard('ap');
      await expect.element(input).toHaveAttribute('aria-expanded', 'true');
      await vi.waitFor(() => {
        expect(getShownOptions()).toEqual(['Apple', 'Grape']);
      });
      // The text field keeps the focus, and the dropdown has no filter of its own
      await expect.element(input).toHaveFocus();
      expect(document.querySelector('dialog.popup .search-bar')).toBeNull();
      expect(document.querySelector('dialog.popup')?.matches(':modal')).toBe(false);

      // Nothing to show for a text that matches no option
      await userEvent.keyboard('z');
      await expect.element(input).toHaveAttribute('aria-expanded', 'false');
      await userEvent.keyboard('{Backspace}');
      await expect.element(input).toHaveAttribute('aria-expanded', 'true');

      // Clearing the text puts the dropdown away
      await input.fill('');
      await expect.element(input).toHaveAttribute('aria-expanded', 'false');
    });

    it('moves the visual focus with the arrow keys and picks an option with Enter', async () => {
      const onChange = vi.fn();
      const onSelect = vi.fn();
      /** @type {ComponentProps<typeof ComboboxFixture>} */
      const props = $state({ editable: true, count: 7, value: undefined, onChange, onSelect });
      const screen = await render(ComboboxFixture, props);
      const input = screen.getByRole('combobox', { name: 'Fruit' });

      await input.click();
      await userEvent.keyboard('e');
      await expect.element(input).toHaveAttribute('aria-expanded', 'true');
      expect(input.element().hasAttribute('aria-activedescendant')).toBe(false);
      await vi.waitFor(async () => {
        await userEvent.keyboard('{ArrowDown}');
        expect(input.element().getAttribute('aria-activedescendant')).toBeTruthy();
      });
      await expect.element(input).toHaveFocus();

      /**
       * Get the option with the visual focus.
       * @returns {HTMLElement | null} Option.
       */
      const getActive = () =>
        document.getElementById(
          /** @type {string} */ (input.element().getAttribute('aria-activedescendant')),
        );

      expect(getActive()?.getAttribute('data-label')).toBe('Apple');
      expect(getActive()?.classList.contains('focused')).toBe(true);
      await userEvent.keyboard('{ArrowDown}');
      expect(getActive()?.getAttribute('data-label')).toBe('Cherry');

      // Moving the caret takes the visual focus back to the text field
      await userEvent.keyboard('{ArrowLeft}');
      expect(input.element().hasAttribute('aria-activedescendant')).toBe(false);
      expect(getListbox()?.querySelector('.focused')).toBeNull();
      await userEvent.keyboard('{ArrowUp}');
      expect(getActive()?.getAttribute('data-label')).toBe('Grape');
      await userEvent.keyboard('{ArrowUp}');
      expect(getActive()?.getAttribute('data-label')).toBe('Elderberry');
      onChange.mockClear();
      await userEvent.keyboard('{Enter}');
      await vi.waitFor(() => {
        expect(props.value).toBe('elderberry');
      });
      await expect.element(input).toHaveValue('elderberry');
      await expect.element(input).toHaveAttribute('aria-expanded', 'false');
      await expect.element(input).toHaveFocus();
      expect(input.element().hasAttribute('aria-activedescendant')).toBe(false);
      expect(onChange).toHaveBeenCalledOnce();
      expect(onSelect).toHaveBeenCalledOnce();
      expect(onSelect.mock.calls[0][0].detail).toMatchObject({
        value: 'elderberry',
        label: 'Elderberry',
      });
    });

    it('opens the dropdown onto the first or last option with the arrow keys', async () => {
      const screen = await render(ComboboxFixture, { editable: true, count: 3 });
      const input = screen.getByRole('combobox', { name: 'Fruit' });

      // Not with a click, which opens the dropdown already
      /** @type {HTMLElement} */ (input.element()).focus();
      await userEvent.keyboard('{ArrowUp}');
      await expect.element(input).toHaveAttribute('aria-expanded', 'true');
      await vi.waitFor(() => {
        expect(input.element().getAttribute('aria-activedescendant')).toBe(
          screen.getByRole('option', { name: 'Cherry' }).element().id,
        );
      });

      // Escape closes it and leaves the focus on the text field
      await userEvent.keyboard('{Escape}');
      await expect.element(input).toHaveAttribute('aria-expanded', 'false');
      await expect.element(input).toHaveFocus();
      expect(input.element().hasAttribute('aria-activedescendant')).toBe(false);

      // Alt+Down opens it without moving the visual focus, Alt+Up closes it
      await userEvent.keyboard('{Alt>}{ArrowDown}{/Alt}');
      await expect.element(input).toHaveAttribute('aria-expanded', 'true');
      await waitForOptions(3);
      await new Promise((resolve) => {
        setTimeout(resolve, 200);
      });
      expect(input.element().hasAttribute('aria-activedescendant')).toBe(false);
      await userEvent.keyboard('{Alt>}{ArrowUp}{/Alt}');
      await expect.element(input).toHaveAttribute('aria-expanded', 'false');
      await expect.element(input).toHaveFocus();
    });

    it('keeps the expand button visible over the focused text field', async () => {
      const screen = await render(ComboboxFixture, { editable: true });
      const input = screen.getByRole('combobox', { name: 'Fruit' });
      const toggle = screen.getByRole('button', { name: 'Expand' }).element();

      await input.click();
      expect(input.element().matches(':focus-visible')).toBe(true);

      const { x, y, width, height } = toggle.getBoundingClientRect();

      expect(toggle.contains(document.elementFromPoint(x + width / 2, y + height / 2))).toBe(true);
    });

    it('toggles the dropdown with a click on the text field', async () => {
      const screen = await render(ComboboxFixture, { editable: true, count: 7 });
      const input = screen.getByRole('combobox', { name: 'Fruit' });

      await input.click();
      await expect.element(input).toHaveAttribute('aria-expanded', 'true');
      await waitForOptions(7);
      await expect.element(input).toHaveFocus();
      await input.click();
      await expect.element(input).toHaveAttribute('aria-expanded', 'false');

      // Once collapsed by the user, it stays so until they type again
      await userEvent.keyboard('ap');
      await expect.element(input).toHaveAttribute('aria-expanded', 'true');
      await input.click();
      await expect.element(input).toHaveAttribute('aria-expanded', 'false');
      await input.click();
      await expect.element(input).toHaveAttribute('aria-expanded', 'true');
      await vi.waitFor(() => {
        expect(getShownOptions()).toEqual(['Apple', 'Grape']);
      });
      await input.click();

      // Neither the click nor the expand button opens it with nothing to show for the text
      await userEvent.keyboard('z');
      await input.click();
      await screen.getByRole('button', { name: 'Expand' }).click();
      await new Promise((resolve) => {
        setTimeout(resolve, 100);
      });
      expect(input.element().getAttribute('aria-expanded')).toBe('false');
    });

    it('does not open on a click while read-only', async () => {
      const screen = await render(ComboboxFixture, { editable: true, readonly: true });
      const input = screen.getByRole('combobox', { name: 'Fruit' });
      const toggle = screen.getByRole('button', { name: 'Expand' }).element();

      // The expand button gives no feedback
      expect(getComputedStyle(toggle).pointerEvents).toBe('none');

      await input.click();
      await new Promise((resolve) => {
        setTimeout(resolve, 100);
      });
      expect(input.element().getAttribute('aria-expanded')).toBe('false');
    });

    it('does not open on the arrow keys with no options', async () => {
      const screen = await render(ComboboxFixture, { editable: true, count: 0 });
      const input = screen.getByRole('combobox', { name: 'Fruit' });

      await input.click();
      await userEvent.keyboard('{ArrowDown}{Alt>}{ArrowDown}{/Alt}');
      await new Promise((resolve) => {
        setTimeout(resolve, 100);
      });
      expect(input.element().getAttribute('aria-expanded')).toBe('false');
    });

    it('keeps the focus on the text field when an option is clicked', async () => {
      /** @type {ComponentProps<typeof ComboboxFixture>} */
      const props = $state({ editable: true, value: undefined });
      const screen = await render(ComboboxFixture, props);
      const input = screen.getByRole('combobox', { name: 'Fruit' });

      await input.click();
      await userEvent.keyboard('an');
      await vi.waitFor(() => {
        expect(getShownOptions()).toEqual(['Banana']);
      });
      await screen.getByRole('option', { name: 'Banana' }).click();
      await vi.waitFor(() => {
        expect(props.value).toBe('banana');
      });
      await expect.element(input).toHaveFocus();
      await expect.element(input).toHaveAttribute('aria-expanded', 'false');
    });

    it('closes the dropdown once the focus leaves the combobox', async () => {
      const screen = await render(ComboboxFixture, { editable: true });
      const input = screen.getByRole('combobox', { name: 'Fruit' });

      await input.click();
      await userEvent.keyboard('a');
      await expect.element(input).toHaveAttribute('aria-expanded', 'true');
      /** @type {HTMLElement} */ (input.element()).blur();
      await expect.element(input).toHaveAttribute('aria-expanded', 'false');
      // The focus stays where the user put it, here nowhere, as a click on a blank area would do
      await new Promise((resolve) => {
        setTimeout(resolve, 100);
      });
      expect(document.activeElement).toBe(document.body);

      // Options that change later don’t bring it back
      await new Promise((resolve) => {
        setTimeout(resolve, 100);
      });
      expect(input.element().getAttribute('aria-expanded')).toBe('false');
    });

    it('shows options that arrive later, unfiltered, with `autocomplete` set to `none`', async () => {
      /** @type {ComponentProps<typeof ComboboxFixture>} */
      const props = $state({ editable: true, count: 0, autocomplete: 'none' });
      const screen = await render(ComboboxFixture, props);
      const input = screen.getByRole('combobox', { name: 'Fruit' });

      await expect.element(input).toHaveAttribute('aria-autocomplete', 'none');

      await input.click();
      await userEvent.keyboard('zzz');
      await new Promise((resolve) => {
        setTimeout(resolve, 100);
      });
      expect(input.element().getAttribute('aria-expanded')).toBe('false');

      // Results of a remote search, say, which don’t have to contain the text
      props.count = 3;
      await expect.element(input).toHaveAttribute('aria-expanded', 'true');
      await vi.waitFor(() => {
        expect(getShownOptions()).toEqual(['Apple', 'Banana', 'Cherry']);
      });
      await expect.element(input).toHaveFocus();

      // And close once they are gone
      props.count = 0;
      await expect.element(input).toHaveAttribute('aria-expanded', 'false');

      // Enter closes the dropdown when no option has the visual focus
      props.count = 3;
      await expect.element(input).toHaveAttribute('aria-expanded', 'true');
      await userEvent.keyboard('{Enter}');
      await expect.element(input).toHaveAttribute('aria-expanded', 'false');
      // It stays closed until the user types again
      props.count = 2;
      await new Promise((resolve) => {
        setTimeout(resolve, 100);
      });
      expect(input.element().getAttribute('aria-expanded')).toBe('false');
      await userEvent.keyboard('z');
      await expect.element(input).toHaveAttribute('aria-expanded', 'true');
    });

    it('moves the visual focus nowhere when every option is disabled', async () => {
      const screen = await render(ComboboxFixture, {
        editable: true,
        disabledOptions: ['Apple', 'Banana', 'Cherry'],
      });

      const input = screen.getByRole('combobox', { name: 'Fruit' });

      await input.click();
      await userEvent.keyboard('{ArrowDown}');
      await expect.element(input).toHaveAttribute('aria-expanded', 'true');
      await waitForOptions(3);
      await new Promise((resolve) => {
        setTimeout(resolve, 200);
      });
      await userEvent.keyboard('{ArrowDown}');
      expect(input.element().hasAttribute('aria-activedescendant')).toBe(false);
    });

    it('stays open while the focus moves into the dropdown', async () => {
      const screen = await render(ComboboxFixture, { editable: true });
      const input = screen.getByRole('combobox', { name: 'Fruit' });

      await input.click();
      await userEvent.keyboard('a');
      await waitForOptions(3);
      // As a screen reader may do, for instance
      screen.getByRole('option', { name: 'Banana' }).element().focus();
      await new Promise((resolve) => {
        setTimeout(resolve, 100);
      });
      expect(input.element().getAttribute('aria-expanded')).toBe('true');
    });

    describe('inline completion', () => {
      /**
       * Get the selected part of the text field.
       * @param {HTMLInputElement} input Text field.
       * @returns {string} Selected text.
       */
      const getSelectedText = (input) =>
        input.value.slice(input.selectionStart ?? 0, input.selectionEnd ?? 0);

      it('completes the text with the first matching option and picks it with Enter', async () => {
        const onChange = vi.fn();
        const onSelect = vi.fn();

        /** @type {ComponentProps<typeof ComboboxFixture>} */
        const props = $state({
          editable: true,
          count: 7,
          autocomplete: 'both',
          value: undefined,
          onChange,
          onSelect,
        });

        const screen = await render(ComboboxFixture, props);
        const input = screen.getByRole('combobox', { name: 'Fruit' });
        const element = /** @type {HTMLInputElement} */ (input.element());

        await expect.element(input).toHaveAttribute('aria-autocomplete', 'both');
        await input.click();
        // Close the dropdown the click has opened, to type from a collapsed one
        await input.click();
        await userEvent.keyboard('b');
        await expect.element(input).toHaveValue('Banana');
        expect(getSelectedText(element)).toBe('Banana'.slice(1));
        expect(props.value).toBe('Banana');
        expect(onChange.mock.lastCall?.[0].detail.value).toBe('Banana');
        // The completed option gets the visual focus once rendered
        await vi.waitFor(() => {
          expect(element.getAttribute('aria-activedescendant')).toBe(
            screen.getByRole('option', { name: 'Banana' }).element().id,
          );
        });

        // The next character replaces the completion, which is case-insensitive
        await userEvent.keyboard('A');
        await expect.element(input).toHaveValue('Banana');
        expect(getSelectedText(element)).toBe('Banana'.slice(2));

        // Enter picks the option
        await userEvent.keyboard('{Enter}');
        await vi.waitFor(() => {
          expect(props.value).toBe('banana');
        });
        expect(onSelect).toHaveBeenCalledOnce();
        await expect.element(input).toHaveAttribute('aria-expanded', 'false');
      });

      it('filters by the typed text and completes again as the dropdown is open', async () => {
        /** @type {ComponentProps<typeof ComboboxFixture>} */
        const props = $state({ editable: true, count: 7, autocomplete: 'both', value: undefined });
        const screen = await render(ComboboxFixture, props);
        const input = screen.getByRole('combobox', { name: 'Fruit' });
        const element = /** @type {HTMLInputElement} */ (input.element());

        await input.click();
        await input.click();
        await userEvent.keyboard('e');
        await expect.element(input).toHaveValue('Elderberry');
        // The options are filtered by what has been typed, not by the completed text
        await vi.waitFor(() => {
          expect(getShownOptions()).toEqual(['Apple', 'Cherry', 'Date', 'Elderberry', 'Grape']);
        });

        const scrollIntoView = vi.spyOn(HTMLElement.prototype, 'scrollIntoView');

        await userEvent.keyboard('l');
        await expect.element(input).toHaveValue('Elderberry');
        // The completed option is brought into view in a long list
        expect(
          scrollIntoView.mock.contexts.some(
            (option) => /** @type {HTMLElement} */ (option).dataset.label === 'Elderberry',
          ),
        ).toBe(true);
        scrollIntoView.mockRestore();
        expect(getSelectedText(element)).toBe('Elderberry'.slice(2));
        await vi.waitFor(() => {
          expect(element.getAttribute('aria-activedescendant')).toBe(
            screen.getByRole('option', { name: 'Elderberry' }).element().id,
          );
        });
      });

      it('takes the completion away with Backspace, without completing again', async () => {
        /** @type {ComponentProps<typeof ComboboxFixture>} */
        const props = $state({ editable: true, count: 7, autocomplete: 'both', value: undefined });
        const screen = await render(ComboboxFixture, props);
        const input = screen.getByRole('combobox', { name: 'Fruit' });

        await input.click();
        await input.click();
        await userEvent.keyboard('ch');
        await expect.element(input).toHaveValue('Cherry');
        // The rest of the label goes, while the part typed takes its case, as in the APG’s example
        await userEvent.keyboard('{Backspace}');
        await expect.element(input).toHaveValue('Ch');
        expect(props.value).toBe('Ch');
        expect(input.element().hasAttribute('aria-activedescendant')).toBe(false);
        await userEvent.keyboard('{Backspace}');
        await expect.element(input).toHaveValue('C');

        // Nothing to complete a text that matches no label from the start
        await userEvent.keyboard('{Backspace}x');
        await expect.element(input).toHaveValue('x');
      });

      it('leaves the selection alone once the focus has left the field', async () => {
        /** @type {ComponentProps<typeof ComboboxFixture>} */
        const props = $state({ editable: true, count: 7, autocomplete: 'both', value: undefined });
        const screen = await render(ComboboxFixture, props);
        const element = /** @type {HTMLInputElement} */ (screen.getByRole('combobox').element());

        element.focus();
        element.value = 'f';
        element.setSelectionRange(1, 1);
        element.dispatchEvent(new InputEvent('input', { inputType: 'insertText', bubbles: true }));
        // Before the field renders the completed text again
        element.blur();
        expect(element.value).toBe('Fig');
        await vi.waitFor(() => {
          expect(props.value).toBe('Fig');
        });
        expect(document.activeElement).not.toBe(element);
      });

      it('does not complete the text with a disabled option', async () => {
        /** @type {ComponentProps<typeof ComboboxFixture>} */
        const props = $state({
          editable: true,
          count: 7,
          autocomplete: 'both',
          value: undefined,
          disabledOptions: ['Apple', 'Cherry'],
        });

        const screen = await render(ComboboxFixture, props);
        const input = screen.getByRole('combobox', { name: 'Fruit' });

        // From the collapsed dropdown, with the options not rendered
        /** @type {HTMLElement} */ (input.element()).focus();
        await userEvent.keyboard('a');
        await expect.element(input).toHaveValue('a');
        await userEvent.keyboard('{Backspace}');

        // From the expanded one, with the options rendered
        await input.click();
        await waitForOptions(7);
        await userEvent.keyboard('c');
        await expect.element(input).toHaveValue('c');
        await userEvent.keyboard('{Backspace}d');
        await expect.element(input).toHaveValue('Date');
      });

      it('does not complete a character typed in the middle of the text', async () => {
        /** @type {ComponentProps<typeof ComboboxFixture>} */
        const props = $state({ editable: true, count: 7, autocomplete: 'both', value: 'ge' });
        const screen = await render(ComboboxFixture, props);
        const input = screen.getByRole('combobox', { name: 'Fruit' });

        await input.click();
        // Home doesn’t move the caret in Firefox on macOS, so place it directly
        /** @type {HTMLInputElement} */ (input.element()).setSelectionRange(1, 1);
        await userEvent.keyboard('r');
        await expect.element(input).toHaveValue('gre');
      });

      it('puts the option with the visual focus into the text with the arrow keys', async () => {
        /** @type {ComponentProps<typeof ComboboxFixture>} */
        const props = $state({ editable: true, count: 7, autocomplete: 'both', value: undefined });
        const screen = await render(ComboboxFixture, props);
        const input = screen.getByRole('combobox', { name: 'Fruit' });
        const element = /** @type {HTMLInputElement} */ (input.element());

        await input.click();
        await input.click();
        await userEvent.keyboard('d');
        await expect.element(input).toHaveValue('Date');
        await vi.waitFor(() => {
          expect(element.getAttribute('aria-activedescendant')).toBeTruthy();
        });
        // Moving on from the completed option
        await userEvent.keyboard('{ArrowDown}');
        await expect.element(input).toHaveValue('Elderberry');
        expect(element.selectionStart).toBe('Elderberry'.length);
        // The options are still filtered by what has been typed
        expect(getShownOptions()).toEqual(['Date', 'Elderberry']);
        await userEvent.keyboard('{ArrowUp}');
        await expect.element(input).toHaveValue('Date');

        // Escape keeps the text, which is then taken as typed
        await userEvent.keyboard('{Escape}');
        await expect.element(input).toHaveAttribute('aria-expanded', 'false');
        await expect.element(input).toHaveValue('Date');
        expect(props.value).toBe('Date');
        await userEvent.keyboard('{ArrowDown}');
        await vi.waitFor(() => {
          expect(getShownOptions()).toEqual(['Date']);
        });
      });

      it('keeps the completed text when the focus leaves the field', async () => {
        /** @type {ComponentProps<typeof ComboboxFixture>} */
        const props = $state({ editable: true, count: 7, autocomplete: 'both', value: undefined });
        const screen = await render(ComboboxFixture, props);
        const input = screen.getByRole('combobox', { name: 'Fruit' });

        await input.click();
        await input.click();
        await userEvent.keyboard('fi');
        await expect.element(input).toHaveValue('Fig');
        await userEvent.keyboard('{ArrowRight}');
        await userEvent.tab();
        await expect.element(input).toHaveAttribute('aria-expanded', 'false');
        expect(props.value).toBe('Fig');
        // The focus doesn’t go into the closing dropdown
        expect(document.querySelector('dialog.popup')?.contains(document.activeElement)).not.toBe(
          true,
        );
      });
    });

    it('stops filtering by the typed text once the value is changed from outside', async () => {
      /** @type {ComponentProps<typeof ComboboxFixture>} */
      const props = $state({ editable: true, count: 3, value: undefined });
      const screen = await render(ComboboxFixture, props);
      const input = screen.getByRole('combobox', { name: 'Fruit' });

      await input.click();
      await input.click();
      await userEvent.keyboard('zz');
      // A Clear button, say
      props.value = '';
      await expect.element(input).toHaveValue('');
      await input.click();
      await expect.element(input).toHaveAttribute('aria-expanded', 'true');
      await vi.waitFor(() => {
        expect(getShownOptions()).toEqual(['Apple', 'Banana', 'Cherry']);
      });
    });

    it('highlights the first option as the user types with `autoHighlight`', async () => {
      const screen = await render(ComboboxFixture, { count: 7, autoHighlight: true });
      const input = screen.getByRole('combobox', { name: 'Fruit' });

      await input.click();
      await userEvent.keyboard('rr');
      await waitForOptions(7);
      await expect.element(screen.getByRole('option', { name: 'Cherry' })).toHaveClass('focused');

      // Safari fires this for the Enter key that commits a conversion of an input method editor
      const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true });

      Object.defineProperty(event, 'keyCode', { value: 229 });
      input.element().dispatchEvent(event);
      await expect.element(input).toHaveValue('rr');
      await userEvent.keyboard('{Enter}');
      await expect.element(input).toHaveValue('cherry');
    });

    it('highlights the completed option rather than the first with `autoHighlight`', async () => {
      const screen = await render(ComboboxFixture, {
        count: 7,
        autocomplete: 'both',
        autoHighlight: true,
      });

      const input = screen.getByRole('combobox', { name: 'Fruit' });

      await input.click();
      // Elderberry comes after Cherry and Date, which have an “e” too
      await userEvent.keyboard('e');
      await expect.element(input).toHaveValue('Elderberry');
      await expect
        .element(screen.getByRole('option', { name: 'Elderberry' }))
        .toHaveClass('focused');
      expect(getListbox()?.querySelectorAll('.focused')).toHaveLength(1);
    });

    it.each([true, false])(
      'picks the option on leaving only with `pickOnLeave` (%s)',
      async (pickOnLeave) => {
        const screen = await render(ComboboxFixture, { autoHighlight: true, pickOnLeave });
        const input = screen.getByRole('combobox', { name: 'Fruit' });
        const expected = pickOnLeave ? 'cherry' : 'che';

        await input.click();
        await userEvent.keyboard('che');
        await expect.element(screen.getByRole('option', { name: 'Cherry' })).toHaveClass('focused');
        await userEvent.keyboard('{Tab}');
        await expect.element(input).toHaveAttribute('aria-expanded', 'false');
        await expect.element(input).toHaveValue(expected);

        // Another window
        await input.fill('ban');
        await expect.element(screen.getByRole('option', { name: 'Banana' })).toHaveClass('focused');
        input.element().dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
        await expect.element(input).toHaveAttribute('aria-expanded', 'false');
        await expect.element(input).toHaveValue('ban');
      },
    );

    it('makes the dropdown usable again when it’s reopened right after Tab', async () => {
      /** @type {ComponentProps<typeof ComboboxFixture>} */
      const props = $state({ editable: true, count: 3, value: undefined });
      const screen = await render(ComboboxFixture, props);
      const input = screen.getByRole('combobox', { name: 'Fruit' });
      const element = /** @type {HTMLInputElement} */ (input.element());

      await input.click();
      await waitForOptions(3);

      const content = /** @type {HTMLElement} */ (getListbox()?.closest('.content'));

      // The content is unmounted after the closing transition, which can be over before the next
      // key arrives in a slow browser. Without a transition, the dialog waits for its duration
      Object.assign(/** @type {HTMLElement} */ (content.closest('dialog')).style, {
        transitionProperty: 'none',
        transitionDuration: '10s',
      });
      await userEvent.keyboard('{Tab}');
      expect(content.inert).toBe(true);
      // Before the closing transition is over
      element.focus();
      await userEvent.keyboard('{ArrowDown}');
      await expect.element(input).toHaveAttribute('aria-expanded', 'true');
      expect(getListbox()?.closest('.content')).toBe(content);
      expect(content.inert).toBe(false);
    });

    it('stays collapsed after Alt+Up as options arrive', async () => {
      /** @type {ComponentProps<typeof ComboboxFixture>} */
      const props = $state({ editable: true, count: 0, autocomplete: 'none' });
      const screen = await render(ComboboxFixture, props);
      const input = screen.getByRole('combobox', { name: 'Fruit' });

      await input.click();
      await userEvent.keyboard('a');
      props.count = 2;
      await expect.element(input).toHaveAttribute('aria-expanded', 'true');
      await userEvent.keyboard('{Alt>}{ArrowUp}{/Alt}');
      await expect.element(input).toHaveAttribute('aria-expanded', 'false');
      // New results, say
      props.count = 0;
      await new Promise((resolve) => {
        setTimeout(resolve, 50);
      });
      props.count = 3;
      await new Promise((resolve) => {
        setTimeout(resolve, 100);
      });
      expect(input.element().getAttribute('aria-expanded')).toBe('false');
    });

    it('takes an unknown `autocomplete` value as `list`', async () => {
      const screen = await render(ComboboxFixture, { editable: true, autocomplete: 'off' });
      const input = screen.getByRole('combobox', { name: 'Fruit' });

      await expect.element(input).toHaveAttribute('aria-autocomplete', 'list');
      await input.click();
      await userEvent.keyboard('an');
      await vi.waitFor(() => {
        expect(getShownOptions()).toEqual(['Banana']);
      });
    });

    it('leaves the keys alone while read-only', async () => {
      const screen = await render(ComboboxFixture, { editable: true, readonly: true });
      const input = screen.getByRole('combobox', { name: 'Fruit' });

      /** @type {HTMLElement} */ (input.element()).focus();
      await userEvent.keyboard('{ArrowDown}');
      await new Promise((resolve) => {
        setTimeout(resolve, 100);
      });
      expect(input.element().getAttribute('aria-expanded')).toBe('false');
    });
  });

  it.each([
    { name: '`isComposing`', init: { isComposing: true } },
    { name: 'key code 229', init: { keyCode: 229 } },
  ])('leaves the filter keys to the input method editor, told by $name', async ({ init }) => {
    const screen = await render(ComboboxFixture, { editable: false, filterThreshold: 0 });
    const combobox = screen.getByRole('combobox', { name: 'Fruit' });

    await combobox.click();
    await waitForOptions(3);

    const filter = await vi.waitFor(() => {
      const input = document.querySelector('dialog.popup input');

      expect(input).not.toBeNull();

      return /** @type {HTMLInputElement} */ (input);
    });

    ['ArrowDown', 'Enter'].forEach((key) => {
      const event = new KeyboardEvent('keydown', {
        key,
        bubbles: true,
        cancelable: true,
        ...init,
      });

      filter.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
    });

    await new Promise((resolve) => {
      setTimeout(resolve, 100);
    });
    expect(combobox.element().getAttribute('aria-expanded')).toBe('true');
    expect(getListbox()?.querySelector('.focused')).toBeNull();
  });

  it('shows no text for a `null` value in the editable mode', async () => {
    const screen = await render(ComboboxFixture, { value: null });

    await expect.element(screen.getByRole('combobox', { name: 'Fruit' })).toHaveValue('');
  });
});
