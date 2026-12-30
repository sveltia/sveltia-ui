import { expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { userEvent } from 'vitest/browser';
import { whenActivated } from '../../test-utils/group.js';
import { text } from '../../test-utils/snippets.js';
import GridFixture from './grid-fixture.test.svelte';
import NestedGridFixture from './nested-grid-fixture.test.svelte';
import Grid from './grid.svelte';

/**
 * @import { ComponentProps } from 'svelte';
 */

it('renders a labelled grid and exposes its element', async () => {
  /** @type {ComponentProps<typeof Grid>} */
  const props = $state({
    element: undefined,
    ariaLabel: 'Files',
    class: 'custom',
    'data-x': '1',
    multiple: true,
    children: text('child'),
  });

  const screen = await render(Grid, props);
  const grid = screen.getByRole('grid', { name: 'Files' });

  await expect.element(grid).toHaveClass('sui', 'grid', 'custom');
  await expect.element(grid).toHaveAttribute('data-x', '1');
  await expect.element(grid).toHaveAttribute('aria-multiselectable', 'true');
  expect(props.element).toBe(grid.element());
});

it('selects nothing by default, and a row when clicked', async () => {
  const onChange = vi.fn();
  const activated = whenActivated();
  const screen = await render(GridFixture, { onChange });

  await activated;

  const [alpha, beta] = screen.getByRole('row').all();

  // Nothing is selected until the user selects something; the first row is only the tab stop
  await expect.element(alpha).toHaveAttribute('aria-selected', 'false');
  await expect.element(alpha).toHaveAttribute('tabindex', '0');
  await expect.element(beta).toHaveAttribute('tabindex', '-1');
  await beta.click();
  await expect.element(beta).toHaveAttribute('aria-selected', 'true');
  await expect.element(alpha).toHaveAttribute('aria-selected', 'false');
  expect(onChange).toHaveBeenCalledOnce();
  expect(onChange.mock.calls[0][0].detail.value).toBe('b');
});

it('leaves the selection alone when click to select is disabled', async () => {
  const activated = whenActivated();
  const screen = await render(GridFixture, { clickToSelect: false });

  await activated;

  const [alpha, beta] = screen.getByRole('row').all();

  await beta.click();
  await expect.element(alpha).toHaveAttribute('aria-selected', 'false');
  await expect.element(beta).toHaveAttribute('aria-selected', 'false');
});

it('follows a change to the click to select option after creation', async () => {
  /** @type {ComponentProps<typeof GridFixture>} */
  const props = $state({ clickToSelect: true });
  const activated = whenActivated();
  const screen = await render(GridFixture, props);

  await activated;

  const [alpha, beta] = screen.getByRole('row').all();

  props.clickToSelect = false;
  await beta.click();
  await expect.element(beta).toHaveAttribute('aria-selected', 'false');
  props.clickToSelect = true;
  await alpha.click();
  await expect.element(alpha).toHaveAttribute('aria-selected', 'true');
});

it('allows selecting several rows when multiple', async () => {
  const activated = whenActivated();
  const screen = await render(GridFixture, { multiple: true });

  await activated;

  const [alpha, beta] = screen.getByRole('row').all();

  await alpha.click();
  await beta.click();
  await expect.element(alpha).toHaveAttribute('aria-selected', 'true');
  await expect.element(beta).toHaveAttribute('aria-selected', 'true');
  await beta.click();
  await expect.element(beta).toHaveAttribute('aria-selected', 'false');
});

it('toggles a collapsible row group without touching the selection', async () => {
  const onChange = vi.fn();
  const activated = whenActivated();
  const screen = await render(GridFixture, { label: 'Recent', collapsible: true, onChange });

  await activated;

  const caption = /** @type {HTMLElement} */ (screen.container.querySelector('.row-group-caption'));
  const expander = screen.getByRole('button', { name: 'Recent' });
  const beta = screen.getByRole('row', { name: 'Beta' });

  await beta.click();
  await expect.element(beta).toHaveAttribute('aria-selected', 'true');
  expect(onChange).toHaveBeenCalledOnce();
  expect(caption.hasAttribute('aria-selected')).toBe(false);

  // The expander collapses and expands the group; the user’s row stays selected
  await expander.click();
  await expect.element(expander).toHaveAttribute('aria-expanded', 'false');
  expect(caption.hasAttribute('aria-selected')).toBe(false);
  await expander.click();
  await expect.element(expander).toHaveAttribute('aria-expanded', 'true');

  // So does Enter on the caption row
  caption.focus();
  await userEvent.keyboard('{Enter}');
  await expect.element(expander).toHaveAttribute('aria-expanded', 'false');
  await userEvent.keyboard('{Enter}');
  await expect.element(expander).toHaveAttribute('aria-expanded', 'true');
  expect(caption.hasAttribute('aria-selected')).toBe(false);
  expect(onChange).toHaveBeenCalledOnce();
});

it('moves through the rows with the arrow keys, Home and End', async () => {
  const activated = whenActivated();
  const screen = await render(GridFixture, { multiple: true });

  await activated;

  const [alpha, beta, gamma] = screen.getByRole('row').all();

  /** @type {HTMLElement} */ (alpha.element()).focus();
  await userEvent.keyboard('{ArrowDown}');
  await vi.waitFor(() => {
    expect(document.activeElement).toBe(beta.element());
  });
  await expect.element(beta).toHaveAttribute('tabindex', '0');
  await expect.element(alpha).toHaveAttribute('tabindex', '-1');
  // Moving doesn’t select in a multi-select grid; Space does
  await expect.element(beta).toHaveAttribute('aria-selected', 'false');
  await userEvent.keyboard(' ');
  await expect.element(beta).toHaveAttribute('aria-selected', 'true');
  await userEvent.keyboard('{End}');
  await vi.waitFor(() => {
    expect(document.activeElement).toBe(gamma.element());
  });
  await userEvent.keyboard('{ArrowUp}{ArrowUp}');
  await vi.waitFor(() => {
    expect(document.activeElement).toBe(alpha.element());
  });
  await userEvent.keyboard('{End}{Home}');
  await vi.waitFor(() => {
    expect(document.activeElement).toBe(alpha.element());
  });
});

it('keeps a single tab stop when rows are added after activation', async () => {
  /** @type {ComponentProps<typeof GridFixture>} */
  const props = $state({ values: ['a'] });
  const activated = whenActivated();
  const screen = await render(GridFixture, props);

  await activated;

  props.values = ['a', 'b', 'c'];
  await vi.waitFor(() => {
    expect(screen.getByRole('row').all()).toHaveLength(3);
  });

  const [alpha, beta, gamma] = screen.getByRole('row').all();

  await expect.element(alpha).toHaveAttribute('tabindex', '0');
  await expect.element(beta).toHaveAttribute('tabindex', '-1');
  await expect.element(gamma).toHaveAttribute('tabindex', '-1');

  /** @type {HTMLElement} */ (alpha.element()).focus();
  await userEvent.keyboard('{ArrowDown}');
  await vi.waitFor(() => {
    expect(document.activeElement).toBe(beta.element());
  });
});

it('keeps the tab stop on the row the user moved to when rows are added', async () => {
  /** @type {ComponentProps<typeof GridFixture>} */
  const props = $state({ values: ['a', 'b', 'c'], multiple: true });
  const activated = whenActivated();
  const screen = await render(GridFixture, props);

  await activated;

  const [alpha, beta] = screen.getByRole('row').all();

  /** @type {HTMLElement} */ (alpha.element()).focus();
  await userEvent.keyboard('{ArrowDown}');
  await vi.waitFor(() => {
    expect(document.activeElement).toBe(beta.element());
  });

  // Rows arriving with the data, or a cell re-rendering, must not hand the stop back to row 1
  props.values = ['a', 'b', 'c', 'd', 'e'];
  await vi.waitFor(() => {
    expect(screen.getByRole('row').all()).toHaveLength(5);
  });
  await expect.element(beta).toHaveAttribute('tabindex', '0');
  await expect.element(alpha).toHaveAttribute('tabindex', '-1');
  await expect.element(screen.getByRole('row').nth(4)).toHaveAttribute('tabindex', '-1');

  // The same with nothing focused: the row holding the stop keeps it
  /** @type {HTMLElement} */ (beta.element()).blur();
  props.values = ['a', 'b', 'c', 'd'];
  await vi.waitFor(() => {
    expect(screen.getByRole('row').all()).toHaveLength(4);
  });
  await expect.element(beta).toHaveAttribute('tabindex', '0');
  await expect.element(alpha).toHaveAttribute('tabindex', '-1');
});

it('moves from the row a control belongs to when the arrows are pressed on it', async () => {
  const activated = whenActivated();
  const screen = await render(GridFixture, { withButtons: true });

  await activated;

  const [, beta, gamma] = screen.getByRole('row').all();

  screen.getByRole('button', { name: 'Beta' }).element().focus();
  await userEvent.keyboard('{ArrowDown}');
  await vi.waitFor(() => {
    expect(document.activeElement).toBe(gamma.element());
  });
  await userEvent.keyboard('{ArrowUp}');
  await vi.waitFor(() => {
    expect(document.activeElement).toBe(beta.element());
  });
});

it('keeps the header row out of the selection', async () => {
  const onChange = vi.fn();
  const activated = whenActivated();
  const screen = await render(GridFixture, { multiple: true, withHead: true, onChange });

  await activated;

  const [header, alpha, beta, gamma] = screen.getByRole('row').all();

  await expect.element(header).toHaveAttribute('data-selectable', 'false');
  await expect.element(header).not.toHaveAttribute('aria-selected');
  await expect.element(alpha).toHaveAttribute('aria-selected', 'false');

  // A click focuses the header row, but doesn’t select it
  await header.click();
  await expect.element(header).not.toHaveAttribute('aria-selected');
  expect(document.activeElement).toBe(header.element());

  // Nor does Space, while the arrow keys still move from it to the data rows
  await userEvent.keyboard(' ');
  await expect.element(header).not.toHaveAttribute('aria-selected');
  expect(onChange).not.toHaveBeenCalled();
  await userEvent.keyboard('{ArrowDown}');
  await vi.waitFor(() => {
    expect(document.activeElement).toBe(alpha.element());
  });
  await userEvent.keyboard(' ');
  await expect.element(alpha).toHaveAttribute('aria-selected', 'true');

  // Select-all and range selection aren’t handled by the grid, and don’t reach the header row
  await userEvent.keyboard('{Shift>}{ArrowUp}{/Shift}');
  await userEvent.keyboard('{Control>}a{/Control}');
  await expect.element(header).not.toHaveAttribute('aria-selected');
  await beta.click();
  await gamma.click();
  await expect.element(header).not.toHaveAttribute('aria-selected');
  expect(screen.container.querySelectorAll('[aria-selected="true"]')).toHaveLength(3);
});

it('sorts from a header without selecting or focusing the header row', async () => {
  const onChange = vi.fn();
  const onSort = vi.fn();
  const activated = whenActivated();

  const screen = await render(GridFixture, {
    multiple: true,
    withHead: true,
    sortOrder: 'ascending',
    onSort,
    onChange,
  });

  await activated;

  const [header] = screen.getByRole('row').all();
  const button = screen.getByRole('button', { name: 'Name' });

  await expect.element(button).not.toHaveAttribute('tabindex');
  await button.click();
  expect(onSort).toHaveBeenCalledOnce();
  expect(onSort.mock.calls[0][0].detail).toEqual({ sortOrder: 'descending' });
  expect(document.activeElement).toBe(button.element());

  await userEvent.keyboard('{Enter}');
  expect(onSort).toHaveBeenCalledTimes(2);
  await userEvent.keyboard(' ');
  expect(onSort).toHaveBeenCalledTimes(3);
  expect(document.activeElement).toBe(button.element());
  await expect.element(header).not.toHaveAttribute('aria-selected');
  expect(onChange).not.toHaveBeenCalled();
});

it('puts the tab stop on the first data row rather than the header row', async () => {
  const activated = whenActivated();
  const screen = await render(GridFixture, { multiple: true, withHead: true });

  await activated;

  const [header, alpha] = screen.getByRole('row').all();

  await expect.element(alpha).toHaveAttribute('tabindex', '0');
  await expect.element(header).toHaveAttribute('tabindex', '-1');
});

it('moves the focus from the header row to its sort button on Enter', async () => {
  const onSort = vi.fn();
  const activated = whenActivated();

  const screen = await render(GridFixture, {
    withHead: true,
    sortOrder: 'none',
    onSort,
  });

  await activated;

  const [header, alpha] = screen.getByRole('row').all();
  const button = screen.getByRole('button', { name: 'Name' });

  /** @type {HTMLElement} */ (alpha.element()).focus();
  await userEvent.keyboard('{ArrowUp}');
  await vi.waitFor(() => {
    expect(document.activeElement).toBe(header.element());
  });
  await userEvent.keyboard('{Enter}');
  expect(document.activeElement).toBe(button.element());
  expect(onSort).not.toHaveBeenCalled();

  // Enter on the button itself then sorts the column
  await userEvent.keyboard('{Enter}');
  expect(onSort).toHaveBeenCalledOnce();
});

it('leaves the focus on a header row without a sort button on Enter', async () => {
  const activated = whenActivated();
  const screen = await render(GridFixture, { withHead: true });

  await activated;

  const [header] = screen.getByRole('row').all();

  /** @type {HTMLElement} */ (header.element()).focus();
  await userEvent.keyboard('{Enter}');
  expect(document.activeElement).toBe(header.element());
});

it('keeps the footer row out of the selection', async () => {
  const onChange = vi.fn();
  const activated = whenActivated();
  const screen = await render(GridFixture, { multiple: true, withFoot: true, onChange });

  await activated;

  const footer = /** @type {import('vitest/browser').Locator} */ (
    screen.getByRole('row').all().at(-1)
  );

  await expect.element(footer).toHaveAttribute('data-selectable', 'false');
  await expect.element(footer).not.toHaveAttribute('aria-selected');
  await footer.click();
  await expect.element(footer).not.toHaveAttribute('aria-selected');
  expect(onChange).not.toHaveBeenCalled();
});

it('drops an `aria-selected` attribute passed to a header row', async () => {
  const activated = whenActivated();

  const screen = await render(GridFixture, {
    withHead: true,
    headerRowProps: { 'aria-selected': 'false', 'data-x': '1' },
  });

  await activated;

  const [header] = screen.getByRole('row').all();

  await expect.element(header).not.toHaveAttribute('aria-selected');
  await expect.element(header).toHaveAttribute('data-x', '1');
  await expect.element(header).toHaveAttribute('data-selectable', 'false');
});

it('keeps the rows of a grid nested in a footer selectable', async () => {
  const activated = whenActivated();
  const screen = await render(NestedGridFixture);

  await activated;

  const innerRow = screen.getByRole('row', { name: 'Inner' });

  await expect.element(innerRow).toHaveAttribute('aria-selected', 'false');
  await expect.element(innerRow).not.toHaveAttribute('data-selectable');
});

it('presses a button in a row with Enter and Space', async () => {
  const onPress = vi.fn();
  const activated = whenActivated();
  const screen = await render(GridFixture, { withButtons: true, onPress });

  await activated;

  const button = /** @type {HTMLElement} */ (
    screen.getByRole('button', { name: 'Beta' }).element()
  );

  button.focus();
  await userEvent.keyboard('{Enter}');
  expect(onPress).toHaveBeenCalledOnce();
  button.focus();
  await userEvent.keyboard(' ');
  expect(onPress).toHaveBeenCalledTimes(2);
});

it('toggles a checkbox in a row with Space without selecting the row', async () => {
  const onChange = vi.fn();
  const activated = whenActivated();
  const screen = await render(GridFixture, { withCheckboxes: true, onChange });

  await activated;

  const checkbox = screen.getByRole('checkbox', { name: 'Beta' });

  /** @type {HTMLElement} */ (checkbox.element()).focus();
  await userEvent.keyboard(' ');
  await expect.element(checkbox).toHaveAttribute('aria-checked', 'true');
  await expect.element(screen.getByRole('row').all()[1]).toHaveAttribute('aria-selected', 'false');
  expect(onChange).not.toHaveBeenCalled();
});

it('still selects the row when a button in it is clicked with the mouse', async () => {
  const onPress = vi.fn();
  const activated = whenActivated();
  const screen = await render(GridFixture, { withButtons: true, onPress });

  await activated;

  const button = screen.getByRole('button', { name: 'Beta' });

  /** @type {HTMLElement} */ (button.element()).focus();
  await userEvent.keyboard('{Enter}');

  const row = screen.getByRole('row').all()[1];

  await expect.element(row).toHaveAttribute('aria-selected', 'false');
  await button.click();
  await expect.element(row).toHaveAttribute('aria-selected', 'true');
});

it('leaves the rows alone when a radio group in one is used with the keyboard', async () => {
  const screen = await render(GridFixture, { withRadios: true });
  const rows = [...screen.container.querySelectorAll('[role="row"]')];

  const radios = /** @type {NodeListOf<HTMLElement>} */ (
    rows[1].querySelectorAll('[role="radio"]')
  );

  await vi.waitFor(() => expect(rows[1].getAttribute('aria-selected')).toBe('false'));
  radios[0].focus();
  await userEvent.keyboard(' ');
  await vi.waitFor(() => expect(radios[0].getAttribute('aria-checked')).toBe('true'));
  await userEvent.keyboard('{ArrowRight}');
  await vi.waitFor(() => expect(radios[1].getAttribute('aria-checked')).toBe('true'));
  expect(rows.map((row) => row.getAttribute('aria-selected'))).toEqual(['false', 'false', 'false']);
});
