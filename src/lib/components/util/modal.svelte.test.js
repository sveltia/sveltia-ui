import { tick } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { getDialog } from '../../test-utils/dialog.js';
import { whenActivated } from '../../test-utils/group.js';
import { html } from '../../test-utils/snippets.js';
import Modal from './modal.svelte';
import NestedModalFixture from './nested-modal-fixture.test.svelte';

/**
 * @import { ComponentProps } from 'svelte';
 */

/**
 * Wait until the given condition is met.
 * @param {() => boolean} condition Condition.
 */
const waitFor = async (condition) => {
  await vi.waitFor(() => {
    expect(condition()).toBe(true);
  });
};

describe('Modal', () => {
  it('mounts nothing while closed', async () => {
    await render(Modal, { children: html('<p>Body</p>') });

    expect(getDialog()).toBeNull();
  });

  it('shows the dialog in the top layer when opened, and fires the opening events', async () => {
    const onOpening = vi.fn();
    const onOpen = vi.fn();

    /** @type {ComponentProps<typeof Modal>} */
    const props = $state({
      open: false,
      children: html('<p>Body</p>'),
      extraContent: html('<p>Extra</p>'),
      onOpening,
      onOpen,
    });

    const screen = await render(Modal, props);

    props.open = true;
    await waitFor(() => !!getDialog()?.open);

    const dialog = /** @type {HTMLDialogElement} */ (getDialog());

    expect(dialog.getAttribute('role')).toBe('dialog');
    expect(dialog.textContent).toContain('Extra');
    expect(dialog.textContent).toContain('Body');
    // The content is rendered outside the component’s own container
    expect(screen.container.contains(dialog)).toBe(false);
    expect(onOpening).toHaveBeenCalledOnce();
    expect(onOpen).toHaveBeenCalledOnce();
    expect(dialog.matches(':modal')).toBe(true);
    await waitFor(() => dialog.classList.contains('open'));
    await waitFor(() => dialog.classList.contains('active'));
    expect(dialog.hasAttribute('inert')).toBe(false);
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it('passes the role, class and other attributes to the dialog', async () => {
    await render(Modal, {
      open: true,
      role: 'alertdialog',
      class: 'custom',
      showBackdrop: true,
      'aria-label': 'Attention',
    });

    await waitFor(() => !!getDialog());

    const dialog = /** @type {HTMLDialogElement} */ (getDialog());

    expect(dialog.getAttribute('role')).toBe('alertdialog');
    expect(dialog.classList.contains('custom')).toBe(true);
    expect(dialog.classList.contains('backdrop')).toBe(true);
    expect(dialog.getAttribute('aria-label')).toBe('Attention');
  });

  it('closes with a return value and fires the matching events', async () => {
    const onClosing = vi.fn();
    const onOk = vi.fn();
    const onCancel = vi.fn();
    const onClose = vi.fn();
    /** @type {ComponentProps<typeof Modal>} */
    const props = $state({ open: true, onClosing, onOk, onCancel, onClose });
    const screen = await render(Modal, props);

    await waitFor(() => getDialog()?.classList.contains('active') ?? false);
    screen.component.close('ok');
    expect(props.open).toBe(false);
    await waitFor(() => onClosing.mock.calls.length === 1);
    await waitFor(() => onClose.mock.calls.length === 1);
    expect(onOk).toHaveBeenCalledOnce();
    expect(onCancel).not.toHaveBeenCalled();
    expect(onClose.mock.calls[0][0].detail.returnValue).toBe('ok');
    // The dialog is unmounted once the closing transition is complete
    await waitFor(() => getDialog() === null);
  });

  it('fires the cancel event when closed with the cancel value', async () => {
    const onOk = vi.fn();
    const onCancel = vi.fn();
    const screen = await render(Modal, { open: true, onOk, onCancel });

    await waitFor(() => !!getDialog()?.open);
    screen.component.close('cancel');
    await waitFor(() => onCancel.mock.calls.length === 1);
    expect(onOk).not.toHaveBeenCalled();
  });

  it('keeps the dialog mounted while closed when asked to', async () => {
    /** @type {ComponentProps<typeof Modal>} */
    const props = $state({ open: false, keepContent: true, children: html('<p>Kept</p>') });

    await render(Modal, props);
    expect(getDialog()).not.toBeNull();
    expect(getDialog()?.open).toBe(false);
    expect(getDialog()?.hasAttribute('inert')).toBe(true);

    props.open = true;
    await waitFor(() => !!getDialog()?.open);
    props.open = false;
    await waitFor(() => !getDialog()?.open);
    expect(getDialog()).not.toBeNull();
  });

  it('dismisses with the Escape key unless disabled', async () => {
    const onCancel = vi.fn();
    /** @type {ComponentProps<typeof Modal>} */
    const props = $state({ open: true, onCancel });

    await render(Modal, props);
    await waitFor(() => !!getDialog()?.open);
    // The browser fires `cancel` on the dialog when Escape is pressed
    getDialog()?.dispatchEvent(new Event('cancel', { cancelable: true }));
    expect(props.open).toBe(false);
    await waitFor(() => onCancel.mock.calls.length === 1);
  });

  it('ignores the Escape key when escape dismiss is disabled', async () => {
    /** @type {ComponentProps<typeof Modal>} */
    const props = $state({ open: true, escapeDismiss: false });

    await render(Modal, props);
    await waitFor(() => !!getDialog()?.open);

    const event = new Event('cancel', { cancelable: true });

    getDialog()?.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(props.open).toBe(true);
  });

  it('shows the dialog again when the browser closes it despite escape dismiss being disabled', async () => {
    const onClose = vi.fn();
    /** @type {ComponentProps<typeof Modal>} */
    const props = $state({ open: true, escapeDismiss: false, onClose });

    await render(Modal, props);
    await waitFor(() => !!getDialog()?.open);
    // Chrome closes the dialog regardless when Escape is pressed again without user activation,
    // as the `cancel` event can’t be prevented then
    getDialog()?.close();
    await new Promise((resolve) => {
      setTimeout(resolve, 50);
    });
    expect(getDialog()?.open).toBe(true);
    expect(props.open).toBe(true);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('keeps the state in sync when the browser closes the dialog on its own', async () => {
    const onClose = vi.fn();
    /** @type {ComponentProps<typeof Modal>} */
    const props = $state({ open: true, onClose });

    await render(Modal, props);
    await waitFor(() => !!getDialog()?.open);
    getDialog()?.close();
    await waitFor(() => props.open === false);
    await waitFor(() => onClose.mock.calls.length === 1);
    expect(getDialog()).toBeNull();
  });

  it('leaves the rest of the page usable when not modal', async () => {
    const onCancel = vi.fn();
    /** @type {ComponentProps<typeof Modal>} */
    const props = $state({ open: true, modal: false, onCancel, children: html('<p>Body</p>') });

    await render(Modal, props);
    await waitFor(() => !!getDialog()?.open);

    const dialog = /** @type {HTMLDialogElement} */ (getDialog());

    expect(dialog.matches(':modal')).toBe(false);
    expect(dialog.classList.contains('non-modal')).toBe(true);
    expect(document.body.inert).toBe(false);
    await waitFor(() => dialog.classList.contains('active'));
    // Only the content takes pointer events
    expect(getComputedStyle(dialog).pointerEvents).toBe('none');
    expect(
      getComputedStyle(/** @type {HTMLElement} */ (dialog.querySelector('p'))).pointerEvents,
    ).toBe('auto');

    // Another key is left alone, and so is Escape cancelling an IME composition
    dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', isComposing: true }));
    expect(props.open).toBe(true);

    // The browser fires no `cancel` event for a non-modal dialog, so Escape is handled directly
    const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });

    dialog.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(props.open).toBe(false);
    await waitFor(() => onCancel.mock.calls.length === 1);
  });

  it('leaves the focus where it is with `keepFocus`', async () => {
    const input = document.createElement('input');

    document.body.append(input);
    input.focus();

    /** @type {ComponentProps<typeof Modal>} */
    const props = $state({ open: false, modal: false, keepFocus: true });

    await render(Modal, props);
    props.open = true;
    await waitFor(() => !!getDialog()?.open);
    await waitFor(() => !!getDialog()?.classList.contains('active'));
    expect(document.activeElement).toBe(input);
    props.open = false;
    await waitFor(() => getDialog() === null);
    expect(document.activeElement).toBe(input);
    input.remove();
  });

  it('places a non-modal dialog in the topmost modal one, which makes the rest inert', async () => {
    /** @type {ComponentProps<typeof Modal>} */
    const outer = $state({ open: true, class: 'outer' });
    /** @type {ComponentProps<typeof Modal>} */
    const inner = $state({ open: false, modal: false, keepContent: true, class: 'inner' });

    await render(Modal, outer);
    await render(Modal, inner);
    await waitFor(
      () =>
        !!(/** @type {HTMLDialogElement | null} */ (document.querySelector('dialog.outer'))?.open),
    );
    inner.open = true;

    /**
     * Get the non-modal dialog.
     * @returns {HTMLDialogElement | null} Element.
     */
    const getInner = () =>
      /** @type {HTMLDialogElement | null} */ (document.querySelector('dialog.inner'));

    await waitFor(() => !!getInner()?.open);
    expect(getInner()?.parentElement).toBe(document.querySelector('dialog.outer'));
    expect(getInner()?.matches(':modal')).toBe(false);
    inner.open = false;
    await waitFor(() => !getInner()?.open);
    outer.open = false;
    await waitFor(() => document.querySelector('dialog.outer') === null);
    // A kept dialog goes back to where it was mounted once no modal dialog is open
    inner.open = true;
    await waitFor(() => !!getInner()?.open);
    expect(getInner()?.parentElement?.closest('dialog')).toBeNull();
    inner.open = false;
    await waitFor(() => !getInner()?.open);
    outer.open = false;
    await waitFor(() => document.querySelector('dialog.outer') === null);
  });

  it('leaves Escape to whatever has handled it already, or keeps a non-modal dialog open', async () => {
    /** @type {ComponentProps<typeof Modal>} */
    const props = $state({ open: true, modal: false });

    await render(Modal, props);
    await waitFor(() => !!getDialog()?.open);

    const dialog = /** @type {HTMLDialogElement} */ (getDialog());

    const handled = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
    });

    handled.preventDefault();
    dialog.dispatchEvent(handled);
    expect(props.open).toBe(true);

    props.escapeDismiss = false;

    const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });

    dialog.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(props.open).toBe(true);

    // Shown again, still non-modal, when the browser closes it all the same
    dialog.close();
    await new Promise((resolve) => {
      setTimeout(resolve, 50);
    });
    expect(dialog.open).toBe(true);
    expect(dialog.matches(':modal')).toBe(false);
  });

  it('ignores the keys pressed in a modal dialog, which gets the cancel event', async () => {
    /** @type {ComponentProps<typeof Modal>} */
    const props = $state({ open: true });

    await render(Modal, props);
    await waitFor(() => !!getDialog()?.open);
    expect(getDialog()?.matches(':modal')).toBe(true);

    const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });

    getDialog()?.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(props.open).toBe(true);
  });

  it('dismisses when the backdrop is clicked only with light dismiss enabled', async () => {
    const onCancel = vi.fn();
    /** @type {ComponentProps<typeof Modal>} */
    const props = $state({ open: true, lightDismiss: false, onCancel, children: html('<p>B</p>') });

    await render(Modal, props);
    await waitFor(() => !!getDialog()?.open);

    const dialog = /** @type {HTMLDialogElement} */ (getDialog());

    // A click on the `<dialog>` element itself lands on the backdrop
    dialog.click();
    expect(props.open).toBe(true);

    props.lightDismiss = true;
    dialog.click();
    expect(props.open).toBe(false);
    await waitFor(() => onCancel.mock.calls.length === 1);
  });

  it('does not dismiss when a drag from the content ends on the backdrop', async () => {
    /** @type {ComponentProps<typeof Modal>} */
    const props = $state({ open: true, lightDismiss: true, children: html('<p>Inside</p>') });

    await render(Modal, props);
    await waitFor(() => !!getDialog()?.open);

    const dialog = /** @type {HTMLDialogElement} */ (getDialog());
    const content = /** @type {HTMLElement} */ (dialog.querySelector('p'));

    // The click that follows such a drag is fired on the common ancestor, the `<dialog>` element
    content.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    dialog.click();
    expect(props.open).toBe(true);

    // A press and release both on the backdrop still dismisses it
    dialog.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    dialog.click();
    expect(props.open).toBe(false);
  });

  it('does not dismiss when the content is clicked', async () => {
    /** @type {ComponentProps<typeof Modal>} */
    const props = $state({ open: true, lightDismiss: true, children: html('<p>Inside</p>') });

    await render(Modal, props);
    await waitFor(() => !!getDialog()?.open);
    /** @type {HTMLElement} */ (
      /** @type {HTMLDialogElement} */ (getDialog()).querySelector('p')
    ).click();
    expect(props.open).toBe(true);
  });

  it('moves the focus back to the opener once closed', async () => {
    const opener = document.createElement('button');

    document.body.appendChild(opener);
    opener.focus();

    /** @type {ComponentProps<typeof Modal>} */
    const props = $state({ open: false, children: html('<button>Inner</button>') });

    await render(Modal, props);
    props.open = true;
    await waitFor(() => !!getDialog()?.open);
    expect(document.activeElement).not.toBe(opener);
    props.open = false;
    await waitFor(() => document.activeElement === opener);
  });

  it('has nothing to restore the focus to when a non-HTML element had it', async () => {
    document.body.innerHTML = '<svg tabindex="0" width="10" height="10"></svg>';

    const svg = /** @type {SVGElement} */ (document.querySelector('svg'));

    svg.focus();
    expect(document.activeElement).toBe(svg);

    /** @type {ComponentProps<typeof Modal>} */
    const props = $state({ open: true, children: html('<button>Inner</button>') });

    await render(Modal, props);
    await waitFor(() => !!getDialog()?.open);
    props.open = false;
    await waitFor(() => getDialog() === null);
    await new Promise((resolve) => {
      setTimeout(resolve, 50);
    });
    expect(document.activeElement).toBe(document.body);
  });

  it('stays open when reopened during the closing transition', async () => {
    const onClose = vi.fn();
    /** @type {ComponentProps<typeof Modal>} */
    const props = $state({ open: true, onClose });

    await render(Modal, props);
    await waitFor(() => getDialog()?.classList.contains('active') ?? false);
    props.open = false;
    // Reopen right away rather than polling, which could take longer than the transition
    await tick();
    expect(getDialog()?.open).toBe(false);
    props.open = true;
    await waitFor(() => !!getDialog()?.open);
    await waitFor(() => getDialog()?.classList.contains('active') ?? false);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('forgets the return value of a close cut short by reopening', async () => {
    const onOk = vi.fn();
    const onClose = vi.fn();
    /** @type {ComponentProps<typeof Modal>} */
    const props = $state({ open: true, onOk, onClose });
    const screen = await render(Modal, props);

    await waitFor(() => getDialog()?.classList.contains('active') ?? false);
    screen.component.close('ok');
    await tick();
    expect(getDialog()?.open).toBe(false);
    props.open = true;
    await waitFor(() => !!getDialog()?.open);
    await waitFor(() => getDialog()?.classList.contains('active') ?? false);
    // A plain close later on carries no return value
    props.open = false;
    await waitFor(() => onClose.mock.calls.length === 1);
    expect(onClose.mock.calls[0][0].detail.returnValue).toBe('');
    expect(onOk).not.toHaveBeenCalled();
  });

  it('leaves the focus alone when focus restoration is disabled', async () => {
    const opener = document.createElement('button');

    document.body.appendChild(opener);
    opener.focus();

    /** @type {ComponentProps<typeof Modal>} */
    const props = $state({ open: true, restoreFocus: false });

    await render(Modal, props);
    await waitFor(() => !!getDialog()?.open);
    props.open = false;
    await waitFor(() => getDialog() === null);
    expect(document.activeElement).not.toBe(opener);
  });

  it('exposes the dialog element and focuses it on demand', async () => {
    /** @type {ComponentProps<typeof Modal>} */
    const props = $state({
      open: true,
      dialog: undefined,
      children: html('<button>Inner</button>'),
    });

    const screen = await render(Modal, props);

    await waitFor(() => !!getDialog()?.open);
    expect(props.dialog).toBe(getDialog());
    /** @type {HTMLElement} */ (
      /** @type {HTMLDialogElement} */ (getDialog()).querySelector('button')
    ).focus();
    screen.component.focus();
    expect(document.activeElement).toBe(getDialog());
  });

  it('renders the dialog within the app shell when there is one', async () => {
    const shell = document.createElement('div');

    shell.className = 'sui app-shell';
    document.body.appendChild(shell);
    await render(Modal, { open: true });
    await waitFor(() => !!getDialog());
    expect(shell.contains(getDialog())).toBe(true);
  });

  it('keeps a menu mounted while a dialog opened from it is on screen', async () => {
    const activated = whenActivated();
    const screen = await render(NestedModalFixture);

    await screen.getByRole('button', { name: 'Actions' }).click();
    await activated;
    await screen.getByRole('menuitem', { name: 'Delete' }).click();

    const dialog = screen.getByRole('dialog', { name: 'Delete?' });

    await expect.element(dialog).toBeVisible();
    // The menu popup has closed, but its content is retained for the dialog’s sake
    await expect
      .element(screen.getByRole('button', { name: 'Actions' }))
      .toHaveAttribute('aria-expanded', 'false');
    expect(document.querySelector('dialog.popup')).not.toBeNull();

    await screen.getByRole('button', { name: 'Cancel' }).click();
    await vi.waitFor(() => {
      expect(document.querySelector('dialog.dialog')).toBeNull();
    });
    // Once the dialog is gone, so is the menu
    await vi.waitFor(() => {
      expect(document.querySelector('dialog.popup')).toBeNull();
    });
  });

  it('ignores a close request while closed', async () => {
    const onClose = vi.fn();
    const screen = await render(Modal, { onClose });

    screen.component.close('ok');
    await new Promise((resolve) => {
      setTimeout(resolve, 50);
    });
    expect(onClose).not.toHaveBeenCalled();
  });

  it('gives up on an open request that is withdrawn right away', async () => {
    const onOpen = vi.fn();
    const onClose = vi.fn();
    /** @type {ComponentProps<typeof Modal>} */
    const props = $state({ open: false, onOpen, onClose });

    await render(Modal, props);
    // Withdrawn before the effect even runs: nothing happens at all
    props.open = true;
    props.open = false;
    await new Promise((resolve) => {
      setTimeout(resolve, 100);
    });
    expect(onOpen).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(getDialog()).toBeNull();

    // Withdrawn while the dialog is being mounted: the opening is abandoned
    props.open = true;
    await Promise.resolve();
    props.open = false;
    await new Promise((resolve) => {
      setTimeout(resolve, 100);
    });
    expect(onOpen).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledOnce();
    expect(getDialog()).toBeNull();
  });

  it('leaves the focus alone when the opener has gone away', async () => {
    const opener = document.createElement('button');

    document.body.appendChild(opener);
    opener.focus();

    /** @type {ComponentProps<typeof Modal>} */
    const props = $state({ open: true, children: html('<button>Inner</button>') });

    await render(Modal, props);
    await waitFor(() => !!getDialog()?.open);
    opener.remove();
    props.open = false;
    await waitFor(() => getDialog() === null);
    expect(document.activeElement).toBe(document.body);
  });

  it('removes the dialog when unmounted while open', async () => {
    const screen = await render(Modal, { open: true });

    await waitFor(() => !!getDialog()?.open);
    await screen.unmount();
    expect(getDialog()).toBeNull();
  });
});
