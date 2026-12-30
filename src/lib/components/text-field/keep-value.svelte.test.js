import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { userEvent } from 'vitest/browser';
import SpreadFixture from '../../test-utils/spread-props-fixture.test.svelte';
import UnboundFixture from '../../test-utils/unbound-spread-fixture.test.svelte';
import Checkbox from '../checkbox/checkbox.svelte';
import MenuItemCheckbox from '../menu/menu-item-checkbox.svelte';
import MenuItemRadio from '../menu/menu-item-radio.svelte';
import Radio from '../radio/radio.svelte';
import Combobox from '../select/combobox.svelte';
import Select from '../select/select.svelte';
import Slider from '../slider/slider.svelte';
import ColorInput from './color-input.svelte';
import DateTimeInput from './date-time-input.svelte';
import NumberInput from './number-input.svelte';
import PasswordInput from './password-input.svelte';
import SearchBar from './search-bar.svelte';
import SecretInput from './secret-input.svelte';
import TextInput from './text-input.svelte';

/**
 * Get an element that is expected to be there.
 * @param {string} selector Selector.
 * @returns {any} Element.
 */
const get = (selector) => {
  const element = document.querySelector(selector);

  expect(element).not.toBeNull();

  return element;
};

/**
 * Type into the text field.
 * @param {string} text Text.
 */
const type = async (text) => {
  await userEvent.fill(get('input'), text);
};

/**
 * Set the value of the color input, as picking a color does.
 * @param {string} color Color.
 */
const pickColor = async (color) => {
  const input = get('input');

  input.value = color;
  input.dispatchEvent(new Event('input', { bubbles: true }));
};

/**
 * Pick the second option of a dropdown.
 */
const pickOption = async () => {
  await userEvent.click(get('[role="combobox"]'));
  await vi.waitFor(() => get('dialog [role="option"]'));
  await userEvent.click(document.querySelectorAll('dialog [role="option"]')[1]);
  await vi.waitFor(() =>
    expect(get('[role="combobox"]').getAttribute('aria-expanded')).toBe('false'),
  );
};

/**
 * Read the text field.
 * @returns {string} Value.
 */
const readInput = () => get('input').value;

/**
 * Read the label of the select-only combobox.
 * @returns {string} Label.
 */
const readLabel = () => {
  const combobox = get('[role="combobox"]');

  return combobox.textContent.trim();
};

const fields = [
  { name: 'TextInput', component: TextInput, entered: 'abc' },
  { name: 'NumberInput', component: NumberInput, entered: '12' },
  { name: 'SearchBar', component: SearchBar, entered: 'abc' },
  { name: 'PasswordInput', component: PasswordInput, entered: 'abc' },
  { name: 'SecretInput', component: SecretInput, entered: 'abc' },
  { name: 'DateTimeInput', component: DateTimeInput, entered: '2024-03-15' },
  { name: 'ColorInput', component: ColorInput, entered: '#ff0000', enter: pickColor },
  { name: 'editable Combobox', component: Combobox, entered: 'abc' },
  {
    name: 'select-only Combobox',
    component: Combobox,
    attrs: { editable: false },
    entered: 'Beta',
    enter: pickOption,
    read: readLabel,
  },
  { name: 'Select', component: Select, entered: 'Beta', enter: pickOption, read: readLabel },
];

describe('entered value with props spread and nothing bound', () => {
  it.each(fields)(
    'should be kept by $name when the spread props are replaced',
    async ({ component, attrs = {}, entered, enter = type, read = readInput }) => {
      const options = ['Alpha', 'Beta'];

      const screen = await render(UnboundFixture, {
        component,
        options,
        attrs: { ...attrs, 'data-test': '1' },
      });

      await enter(entered);
      await vi.waitFor(() => expect(read()).toBe(entered));
      await screen.rerender({ attrs: { ...attrs, 'data-test': '2' } });
      await vi.waitFor(() => expect(get('[data-test]').getAttribute('data-test')).toBe('2'));
      expect(read()).toBe(entered);
    },
  );

  it.each([
    { name: 'MenuItemCheckbox', component: MenuItemCheckbox, role: 'menuitemcheckbox' },
    { name: 'MenuItemRadio', component: MenuItemRadio, role: 'menuitemradio' },
  ])('should be kept by $name', async ({ component, role }) => {
    const screen = await render(UnboundFixture, {
      component,
      attrs: { label: 'a', 'data-test': '1' },
    });

    const item = get(`[role="${role}"]`);

    item.dispatchEvent(new CustomEvent('Change', { detail: { checked: true } }));
    await vi.waitFor(() => expect(item.getAttribute('aria-checked')).toBe('true'));
    await screen.rerender({ attrs: { label: 'a', 'data-test': '2' } });
    await vi.waitFor(() => expect(item.getAttribute('data-test')).toBe('2'));
    expect(item.getAttribute('aria-checked')).toBe('true');
  });

  it.each([
    { name: 'Checkbox', component: Checkbox, role: 'checkbox', group: ['b'] },
    { name: 'Radio', component: Radio, role: 'radio', group: 'b' },
  ])('should be kept by $name given a `group`', async ({ component, role, group }) => {
    const attrs = { group, value: 'a', label: 'a' };
    const screen = await render(UnboundFixture, { component, attrs });
    const button = get(`[role="${role}"]`);

    await userEvent.click(button);
    await vi.waitFor(() => expect(button.getAttribute('aria-checked')).toBe('true'));
    await screen.rerender({ attrs: { ...attrs, 'data-test': '2' } });
    await vi.waitFor(() => expect(button.getAttribute('data-test')).toBe('2'));
    expect(button.getAttribute('aria-checked')).toBe('true');
  });

  it('should be kept by a multi-thumb Slider given `values`', async () => {
    const values = [20, 80];
    const attrs = { values, sliderLabels: ['a', 'b'] };
    const screen = await render(UnboundFixture, { component: Slider, attrs });
    const thumb = get('[role="slider"]');

    await vi.waitFor(() => expect(thumb.getAttribute('aria-valuenow')).toBe('20'));
    thumb.focus();
    await userEvent.keyboard('{ArrowRight}');
    await screen.rerender({ attrs: { ...attrs, 'data-test': '2' } });
    await vi.waitFor(() => get('[data-test="2"]'));
    expect(thumb.getAttribute('aria-valuenow')).toBe('21');
  });
});

describe('value the consumer passes or binds', () => {
  it('should win over the entered one when it changes', async () => {
    const screen = await render(UnboundFixture, { component: TextInput, attrs: { value: 'a' } });

    await type('typed');
    await screen.rerender({ attrs: { value: 'b' } });
    await vi.waitFor(() => expect(readInput()).toBe('b'));
    await screen.rerender({ attrs: { value: undefined } });
    await vi.waitFor(() => expect(readInput()).toBe(''));
  });

  it('should win when bound, including `undefined`', async () => {
    const screen = await render(SpreadFixture, {
      component: TextInput,
      attrs: {},
      value: undefined,
    });

    expect(readInput()).toBe('');
    await type('typed');
    await screen.rerender({ value: 'b' });
    await vi.waitFor(() => expect(readInput()).toBe('b'));
    await screen.rerender({ value: undefined });
    await vi.waitFor(() => expect(readInput()).toBe(''));
  });

  it('should win over an entered one the consumer rejects', async () => {
    const attrs = {
      label: 'a',
      // A function binding that refuses every change
      /* eslint-disable jsdoc/require-jsdoc */
      get checked() {
        return false;
      },
      set checked(_newValue) {
        // Rejected
      },
      /* eslint-enable jsdoc/require-jsdoc */
    };

    await render(UnboundFixture, { component: MenuItemCheckbox, attrs });

    const item = get('[role="menuitemcheckbox"]');

    item.dispatchEvent(new CustomEvent('Change', { detail: { checked: true } }));
    await new Promise((resolve) => {
      setTimeout(resolve, 50);
    });
    expect(item.getAttribute('aria-checked')).toBe('false');
  });

  it('should be able to take back what has just been entered', async () => {
    // Reverted right away, before anything has read the entered value
    const props = $state({
      label: 'a',
      checked: false,
      /**
       * Undo the change.
       */
      onChange: () => {
        props.checked = false;
      },
    });

    await render(MenuItemCheckbox, props);

    const item = get('[role="menuitemcheckbox"]');

    item.dispatchEvent(new CustomEvent('Change', { detail: { checked: true } }));
    await new Promise((resolve) => {
      setTimeout(resolve, 50);
    });
    expect(item.getAttribute('aria-checked')).toBe('false');
  });

  it('should not be overwritten by NumberInput once the consumer changes it', async () => {
    const screen = await render(SpreadFixture, { component: NumberInput, attrs: {}, value: 3 });

    await vi.waitFor(() => expect(readInput()).toBe('3'));
    await screen.rerender({ value: 7 });
    await vi.waitFor(() => expect(readInput()).toBe('7'));
    await screen.rerender({ value: undefined });
    await vi.waitFor(() => expect(readInput()).toBe(''));
  });
});
