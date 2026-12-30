import { sleep } from '@sveltia/utils/misc';
import { tick } from 'svelte';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page, userEvent } from 'vitest/browser';
import { getDialog, waitForOpen } from '../../test-utils/dialog.js';
import { testScrollRegion } from '../../test-utils/scroll-region.js';
import { html, text } from '../../test-utils/snippets.js';
import { getUserSelect } from '../../test-utils/styles.js';
import Dialog from './dialog.svelte';

/**
 * @import { ComponentProps } from 'svelte';
 */

describe('Dialog', () => {
  it('renders the title, body and default buttons', async () => {
    await render(Dialog, { open: true, title: 'Confirm', children: text('Are you sure?') });
    await waitForOpen();

    const dialog = /** @type {HTMLDialogElement} */ (getDialog());
    const title = /** @type {HTMLElement} */ (dialog.querySelector('.title'));
    const body = /** @type {HTMLElement} */ (dialog.querySelector('.body'));

    expect(dialog.getAttribute('role')).toBe('dialog');
    expect(dialog.classList.contains('dialog')).toBe(true);
    expect(dialog.classList.contains('backdrop')).toBe(true);
    // The built-in title element names the dialog; `aria-label` would only shadow it
    expect(dialog.hasAttribute('aria-label')).toBe(false);
    expect(dialog.getAttribute('aria-labelledby')).toBe(title.id);
    expect(dialog.getAttribute('aria-describedby')).toBe(body.firstElementChild?.id);
    expect(title.textContent?.trim()).toBe('Confirm');
    expect(body.textContent).toContain('Are you sure?');
    expect(dialog.querySelector('.content')?.classList.contains('medium')).toBe(true);
    expect(dialog.querySelector('button.primary')?.textContent?.trim()).toBe('OK');
    expect(dialog.querySelector('button.secondary')?.textContent?.trim()).toBe('Cancel');
    expect(dialog.querySelector('.header button')).toBeNull();
  });

  it('applies the role, size, class and custom button labels', async () => {
    await render(Dialog, {
      open: true,
      title: 'T',
      role: 'alertdialog',
      size: 'large',
      class: 'custom',
      okLabel: 'Yes',
      cancelLabel: 'No',
      okDisabled: true,
      cancelDisabled: true,
      showClose: true,
    });

    await waitForOpen();

    const dialog = /** @type {HTMLDialogElement} */ (getDialog());
    const ok = /** @type {HTMLButtonElement} */ (dialog.querySelector('button.primary'));
    const cancel = /** @type {HTMLButtonElement} */ (dialog.querySelector('button.secondary'));

    expect(dialog.getAttribute('role')).toBe('alertdialog');
    expect(dialog.querySelector('.content')?.classList.contains('large')).toBe(true);
    expect(dialog.querySelector('.content')?.classList.contains('custom')).toBe(true);
    expect(ok.textContent?.trim()).toBe('Yes');
    expect(ok.disabled).toBe(true);
    expect(cancel.textContent?.trim()).toBe('No');
    expect(cancel.disabled).toBe(true);
    expect(dialog.querySelector('.header button')?.getAttribute('aria-label')).toBe('Close');
  });

  it('does not scroll a body whose text fits, even when its glyphs are taller than a line', async () => {
    // A font like Source Sans 3 draws glyphs taller than the compact line height; Chrome counts the
    // excess as scrollable overflow, which showed a scrollbar beside a single line of text
    await render(Dialog, {
      open: true,
      title: 'T',
      children: html('<div style="line-height: 0.8">Are you sure?</div>'),
    });

    await waitForOpen();

    const body = /** @type {HTMLElement} */ (getDialog()?.querySelector('.body'));

    expect(body.scrollHeight).toBe(body.clientHeight);
  });

  it('applies the x-small size class', async () => {
    await render(Dialog, { open: true, title: 'T', size: 'x-small' });
    await waitForOpen();

    expect(getDialog()?.querySelector('.content')?.classList.contains('x-small')).toBe(true);
  });

  it('closes with the OK button', async () => {
    const onOk = vi.fn();
    const onClose = vi.fn();
    /** @type {ComponentProps<typeof Dialog>} */
    const props = $state({ open: true, title: 'T', onOk, onClose });

    await render(Dialog, props);
    await waitForOpen();
    /** @type {HTMLButtonElement} */ (
      /** @type {HTMLDialogElement} */ (getDialog()).querySelector('button.primary')
    ).click();
    expect(props.open).toBe(false);
    await vi.waitFor(() => {
      expect(onClose).toHaveBeenCalledOnce();
    });
    expect(onOk).toHaveBeenCalledOnce();
    expect(onClose.mock.calls[0][0].detail.returnValue).toBe('ok');
  });

  it('stays open when the function called before closing with OK says so', async () => {
    const onOk = vi.fn();
    /** @type {PromiseWithResolvers<boolean>} */
    let saving = Promise.withResolvers();
    const onBeforeOk = vi.fn(() => saving.promise);
    /** @type {ComponentProps<typeof Dialog>} */
    const props = $state({ open: true, title: 'T', onOk, onBeforeOk });

    await render(Dialog, props);
    await waitForOpen();

    const okButton = /** @type {HTMLButtonElement} */ (
      /** @type {HTMLDialogElement} */ (getDialog()).querySelector('button.primary')
    );

    // Refused, e.g. by the server: the dialog stays, and OK can be clicked again once it’s done
    okButton.click();
    await vi.waitFor(() => {
      expect(okButton.getAttribute('aria-disabled')).toBe('true');
    });
    saving.resolve(false);
    await vi.waitFor(() => {
      expect(okButton.getAttribute('aria-disabled')).toBe('false');
    });
    expect(props.open).toBe(true);
    expect(onOk).not.toHaveBeenCalled();

    // An error keeps it open too
    onBeforeOk.mockImplementationOnce(() => {
      throw new Error('Network');
    });
    okButton.click();
    await vi.waitFor(() => {
      expect(onBeforeOk).toHaveBeenCalledTimes(2);
    });
    expect(props.open).toBe(true);

    // Done: it closes as usual
    saving = Promise.withResolvers();
    okButton.click();
    saving.resolve(true);
    await vi.waitFor(() => {
      expect(props.open).toBe(false);
    });
    await vi.waitFor(() => {
      expect(onOk).toHaveBeenCalledOnce();
    });
  });

  it.each([
    ['Cancel', 'resolves'],
    ['Escape', 'resolves'],
    ['the `open` prop', 'resolves'],
    ['Cancel', 'rejects'],
  ])('ignores a confirmation dismissed with %s once it %s', async (way, outcome) => {
    const onOk = vi.fn();
    /** @type {PromiseWithResolvers<boolean>[]} */
    const requests = [];

    /**
     * Start a request that stays pending until the test settles it.
     * @returns {Promise<boolean>} Request.
     */
    const onBeforeOk = () => {
      requests.push(Promise.withResolvers());

      return requests[requests.length - 1].promise;
    };

    /** @type {ComponentProps<typeof Dialog>} */
    const props = $state({ open: true, title: 'First', onOk, onBeforeOk });

    await render(Dialog, props);
    await waitForOpen();

    /**
     * Get the OK button.
     * @returns {HTMLButtonElement} Button.
     */
    const getOkButton = () =>
      /** @type {HTMLButtonElement} */ (getDialog()?.querySelector('button.primary'));

    getOkButton().click();

    if (way === 'Cancel') {
      /** @type {HTMLButtonElement} */ (
        /** @type {HTMLDialogElement} */ (getDialog()).querySelector('button.secondary')
      ).click();
    } else if (way === 'Escape') {
      await userEvent.keyboard('{Escape}');
    } else {
      props.open = false;
    }

    await vi.waitFor(() => {
      expect(getDialog()).toBeNull();
    });
    props.title = 'Second';
    props.open = true;
    await waitForOpen();
    // Not busy with the request made for the first one
    expect(getOkButton().getAttribute('aria-disabled')).toBe('false');

    // The second confirmation is unaffected by the first one settling
    getOkButton().click();
    await vi.waitFor(() => {
      expect(getOkButton().getAttribute('aria-disabled')).toBe('true');
    });

    if (outcome === 'resolves') {
      requests[0].resolve(true);
    } else {
      requests[0].reject(new Error('Network'));
    }

    await sleep(100);
    expect(props.open).toBe(true);
    expect(onOk).not.toHaveBeenCalled();
    expect(getOkButton().getAttribute('aria-disabled')).toBe('true');

    requests[1].resolve(true);
    await vi.waitFor(() => {
      expect(onOk).toHaveBeenCalledOnce();
    });
    expect(props.open).toBe(false);
  });

  it('closes with the Cancel and Close buttons', async () => {
    const onCancel = vi.fn();
    const onClose = vi.fn();
    /** @type {ComponentProps<typeof Dialog>} */
    const props = $state({ open: true, title: 'T', showClose: true, onCancel, onClose });

    await render(Dialog, props);
    await waitForOpen();
    /** @type {HTMLButtonElement} */ (
      /** @type {HTMLDialogElement} */ (getDialog()).querySelector('button.secondary')
    ).click();
    await vi.waitFor(() => {
      expect(onCancel).toHaveBeenCalledOnce();
    });
    expect(onClose.mock.calls[0][0].detail.returnValue).toBe('cancel');

    props.open = true;
    await waitForOpen();
    /** @type {HTMLButtonElement} */ (
      /** @type {HTMLDialogElement} */ (getDialog()).querySelector('.header button')
    ).click();
    await vi.waitFor(() => {
      expect(onClose).toHaveBeenCalledTimes(2);
    });
    expect(onClose.mock.calls[1][0].detail.returnValue).toBe('close');
  });

  it('hides the buttons on demand', async () => {
    await render(Dialog, { open: true, title: 'T', showOk: false, showCancel: false });
    await waitForOpen();
    expect(getDialog()?.querySelector('.footer')).toBeNull();
  });

  it('renders the custom header and footer snippets', async () => {
    await render(Dialog, {
      open: true,
      title: 'T',
      header: html('<h2 class="custom-header">Custom</h2>'),
      footer: html('<p class="custom-footer">Footer</p>'),
      extraContent: html('<p class="extra">Extra</p>'),
    });

    await waitForOpen();

    const dialog = /** @type {HTMLDialogElement} */ (getDialog());

    expect(dialog.querySelector('.custom-header')).not.toBeNull();
    expect(dialog.querySelector('.title')).toBeNull();
    expect(dialog.querySelector('.custom-footer')).not.toBeNull();
    expect(dialog.querySelector('button.primary')).toBeNull();
    expect(dialog.querySelector('.extra')).not.toBeNull();
    // With a custom header, there is no built-in title element to point at, so the title text
    // becomes the accessible name
    expect(dialog.getAttribute('aria-label')).toBe('T');
    expect(dialog.hasAttribute('aria-labelledby')).toBe(false);
  });

  it('lets a custom header name the dialog by element ID', async () => {
    await render(Dialog, {
      open: true,
      title: 'T',
      ariaLabelledby: 'custom-title',
      header: html('<h2 id="custom-title">Custom</h2>'),
    });

    await waitForOpen();

    const dialog = /** @type {HTMLDialogElement} */ (getDialog());

    expect(dialog.getAttribute('aria-labelledby')).toBe('custom-title');
    expect(dialog.hasAttribute('aria-label')).toBe(false);
  });

  it('renders the extra header and footer snippets alongside the defaults', async () => {
    await render(Dialog, {
      open: true,
      title: 'T',
      headerExtra: html('<span class="header-extra">H</span>'),
      footerExtra: html('<span class="footer-extra">F</span>'),
      closeIcon: html('<i class="close-icon">x</i>'),
      showClose: true,
    });

    await waitForOpen();

    const dialog = /** @type {HTMLDialogElement} */ (getDialog());

    expect(dialog.querySelector('.header .header-extra')).not.toBeNull();
    expect(dialog.querySelector('.footer .footer-extra')).not.toBeNull();
    expect(dialog.querySelector('.footer button.primary')).not.toBeNull();
    expect(dialog.querySelector('.header .close-icon')).not.toBeNull();
  });

  it('focuses the first input and selects its content', async () => {
    await render(Dialog, {
      open: true,
      title: 'T',
      children: html('<div><input value="hello"><button>Other</button></div>'),
    });

    await waitForOpen();
    await vi.waitFor(() => {
      expect(document.activeElement).toBe(getDialog()?.querySelector('input'));
    });

    const input = /** @type {HTMLInputElement} */ (document.activeElement);

    expect(input.selectionStart).toBe(0);
    expect(input.selectionEnd).toBe(5);
  });

  it('skips a read-only or disabled input', async () => {
    await render(Dialog, {
      open: true,
      title: 'T',
      children: html(
        '<div><input value="fixed" readonly><input value="off" disabled><input value="name"></div>',
      ),
    });

    await waitForOpen();
    await vi.waitFor(() => {
      expect(document.activeElement).toBe(getDialog()?.querySelectorAll('input')[2]);
    });
  });

  it('skips an input that can’t take the focus', async () => {
    await render(Dialog, {
      open: true,
      title: 'T',
      children: html(
        '<div><input type="hidden" value="id"><div hidden><input value="gone"></div><input value="name"></div>',
      ),
    });

    await waitForOpen();
    await vi.waitFor(() => {
      expect(document.activeElement).toBe(getDialog()?.querySelectorAll('input')[2]);
    });
  });

  it('focuses the primary button when every input is read-only', async () => {
    await render(Dialog, {
      open: true,
      title: 'T',
      children: html('<div><input value="fixed" readonly></div>'),
    });

    await waitForOpen();
    await vi.waitFor(() => {
      expect(document.activeElement).toBe(getDialog()?.querySelector('button.primary'));
    });
  });

  it('focuses the primary button without an input', async () => {
    await render(Dialog, { open: true, title: 'T', children: text('Body') });
    await waitForOpen();
    await vi.waitFor(() => {
      expect(document.activeElement).toBe(getDialog()?.querySelector('button.primary'));
    });
  });

  it('focuses the dialog itself when there is nothing to focus', async () => {
    await render(Dialog, { open: true, title: 'T', showOk: false, showCancel: false });
    await waitForOpen();
    // Give the dialog’s own focus management a chance to run as well
    await new Promise((resolve) => {
      setTimeout(resolve, 100);
    });
    expect(document.activeElement).toBe(getDialog());
  });

  it('leaves the focus on content that takes it by itself', async () => {
    await render(Dialog, {
      open: true,
      title: 'T',
      showOk: false,
      showCancel: false,
      children: html('<div><button class="own">Mine</button></div>'),
      /**
       * Have the content take the focus on its own as soon as the dialog is interactive.
       */
      onOpen: () => {
        setTimeout(() => {
          /** @type {HTMLElement} */ (
            /** @type {HTMLDialogElement} */ (getDialog()).querySelector('.own')
          ).focus();
        }, 10);
      },
    });

    await waitForOpen();
    await vi.waitFor(() => {
      expect(getDialog()?.classList.contains('active')).toBe(true);
    });
    expect(document.activeElement).toBe(getDialog()?.querySelector('.own'));
  });

  it('leaves the focus on an input the user has focused before the first one gets it', async () => {
    await render(Dialog, {
      open: true,
      title: 'T',
      children: html('<div><input class="first" value="hello"><input class="second"></div>'),
      /**
       * Focus the second input as soon as the dialog is interactive, before the dialog focuses the
       * first one, as if the user clicked it right away. The `inert` attribute is removed with the
       * next update, so waiting for it rather than a timer keeps this ahead of the dialog’s own
       * focusing even on a slow runner.
       */
      onOpen: () => {
        tick().then(() => {
          /** @type {HTMLElement} */ (
            /** @type {HTMLDialogElement} */ (getDialog()).querySelector('.second')
          ).focus();
        });
      },
    });

    await waitForOpen();
    // Give the dialog’s own focus management a chance to run as well
    await new Promise((resolve) => {
      setTimeout(resolve, 100);
    });

    const first = /** @type {HTMLInputElement} */ (getDialog()?.querySelector('.first'));

    expect(document.activeElement).toBe(getDialog()?.querySelector('.second'));
    // The value of the first input is not selected either
    expect(first.selectionEnd).toBe(first.selectionStart);
  });

  it('omits the header and footer when there is nothing to show', async () => {
    await render(Dialog, { open: true, title: '', showOk: false, showCancel: false });
    await waitForOpen();
    expect(getDialog()?.querySelector('.header')).toBeNull();
    expect(getDialog()?.querySelector('.footer')).toBeNull();
  });

  it('focuses the dialog itself when asked not to focus an input', async () => {
    await render(Dialog, {
      open: true,
      title: 'T',
      focusInput: false,
      children: html('<div><input value="hello"></div>'),
    });

    await waitForOpen();
    // Give the dialog’s own focus management a chance to run as well
    await new Promise((resolve) => {
      setTimeout(resolve, 100);
    });
    expect(document.activeElement).toBe(getDialog());
  });

  it('shows the Cancel button alone', async () => {
    await render(Dialog, { open: true, title: 'T', showOk: false });
    await waitForOpen();
    expect(getDialog()?.querySelector('.footer button.primary')).toBeNull();
    expect(getDialog()?.querySelector('.footer button.secondary')).not.toBeNull();
  });

  it('triggers the OK button with its keyboard shortcut', async () => {
    const onOk = vi.fn();

    await render(Dialog, { open: true, title: 'T', okShortcuts: 'Accel+Enter', onOk });
    await waitForOpen();
    // The shortcut only applies once the button is actually clickable, i.e. once the opening
    // transition is complete
    await vi.waitFor(() => {
      expect(getDialog()?.classList.contains('active')).toBe(true);
    });

    const shortcuts = getDialog()
      ?.querySelector('button.primary')
      ?.getAttribute('aria-keyshortcuts');

    expect(shortcuts).toMatch(/^(Control|Meta)\+Enter$/);

    const modifier = shortcuts?.startsWith('Meta') ? 'Meta' : 'Control';

    await userEvent.keyboard(`{${modifier}>}{Enter}{/${modifier}}`);
    await vi.waitFor(() => {
      expect(onOk).toHaveBeenCalledOnce();
    });
  });

  it('opens without a backdrop when not modal', async () => {
    await render(Dialog, { open: true, title: 'T', modal: false });
    await waitForOpen();

    const dialog = /** @type {HTMLDialogElement} */ (getDialog());

    expect(dialog.matches(':modal')).toBe(false);
    expect(dialog.classList.contains('backdrop')).toBe(false);
    expect(dialog.querySelector('.header')?.classList.contains('movable')).toBe(false);
  });

  it('can have a backdrop when not modal, which leaves the page usable', async () => {
    await render(Dialog, { open: true, title: 'T', modal: false, showBackdrop: true });
    await waitForOpen();

    const dialog = /** @type {HTMLDialogElement} */ (getDialog());

    expect(dialog.matches(':modal')).toBe(false);
    expect(dialog.classList.contains('backdrop')).toBe(true);
    await vi.waitFor(() => {
      expect(dialog.classList.contains('active')).toBe(true);
    });
    // The backdrop doesn’t catch the clicks meant for the page
    expect(getComputedStyle(dialog).pointerEvents).toBe('none');
  });

  it('follows the modal option for the backdrop unless told otherwise', async () => {
    /** @type {ComponentProps<typeof Dialog>} */
    const props = $state({ open: true, title: 'T', modal: true });

    await render(Dialog, props);
    await waitForOpen();
    expect(getDialog()?.classList.contains('backdrop')).toBe(true);

    props.open = false;
    await vi.waitFor(() => {
      expect(getDialog()).toBeNull();
    });
    props.modal = false;
    props.open = true;
    await waitForOpen();
    expect(getDialog()?.classList.contains('backdrop')).toBe(false);
  });

  it('can do without a backdrop when modal', async () => {
    await render(Dialog, { open: true, title: 'T', showBackdrop: false });
    await waitForOpen();

    const dialog = /** @type {HTMLDialogElement} */ (getDialog());

    expect(dialog.matches(':modal')).toBe(true);
    expect(dialog.classList.contains('backdrop')).toBe(false);
  });

  it('can be moved by dragging the header, within the viewport', async () => {
    /** @type {ComponentProps<typeof Dialog>} */
    const props = $state({ open: true, title: 'T', movable: true, showClose: true });

    await render(Dialog, props);
    await waitForOpen();
    await vi.waitFor(() => {
      expect(getDialog()?.classList.contains('active')).toBe(true);
    });

    const dialog = /** @type {HTMLDialogElement} */ (getDialog());
    const header = /** @type {HTMLElement} */ (dialog.querySelector('.header'));
    const content = /** @type {HTMLElement} */ (dialog.querySelector('.content'));
    const title = /** @type {HTMLElement} */ (dialog.querySelector('.title'));
    const { left, top } = content.getBoundingClientRect();

    /**
     * Get how far the dialog has been moved from where it opened.
     * @returns {[number, number]} Horizontal and vertical distance.
     */
    const getMoved = () => {
      const rect = content.getBoundingClientRect();

      return [Math.round(rect.left - left), Math.round(rect.top - top)];
    };

    /**
     * Fire a pointer event on the header.
     * @param {string} type Event type.
     * @param {number} x Client X.
     * @param {number} y Client Y.
     * @param {object} [init] Other event properties.
     * @param {HTMLElement} [target] Event target.
     */
    const fire = (type, x, y, init = {}, target = title) => {
      target.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          pointerId: 1,
          isPrimary: true,
          pointerType: 'mouse',
          clientX: x,
          clientY: y,
          // The primary button is held while moving
          buttons: type === 'pointermove' ? 1 : 0,
          ...init,
        }),
      );
    };

    // A synthetic pointer isn’t an active one the browser could capture
    header.setPointerCapture = vi.fn();
    expect(header.classList.contains('movable')).toBe(true);
    expect(getMoved()).toEqual([0, 0]);

    // A move without a drag does nothing
    fire('pointermove', 50, 50);
    expect(getMoved()).toEqual([0, 0]);

    fire('pointerdown', 100, 100);
    expect(header.setPointerCapture).toHaveBeenCalledWith(1);
    // Another pointer doesn’t move it
    fire('pointermove', 200, 200, { pointerId: 2 });
    fire('pointerup', 200, 200, { pointerId: 2 });
    expect(getMoved()).toEqual([0, 0]);
    fire('pointermove', 90, 120);
    await vi.waitFor(() => {
      expect(getMoved()).toEqual([-10, 20]);
    });
    // Kept within the viewport
    fire('pointermove', -10000, -10000);
    await vi.waitFor(() => {
      expect(content.getBoundingClientRect()).toMatchObject({ left: 0, top: 0 });
    });
    fire('pointerup', -10000, -10000);
    fire('pointermove', 100, 100);
    expect(content.getBoundingClientRect()).toMatchObject({ left: 0, top: 0 });

    // Neither a secondary button nor the Close button starts a drag
    fire('pointerdown', 100, 100, { button: 2 });
    fire('pointermove', 200, 200);
    fire('pointercancel', 200, 200);
    fire('pointerdown', 100, 100, {}, /** @type {HTMLElement} */ (header.querySelector('button')));
    fire('pointermove', 200, 200);
    fire('pointercancel', 200, 200);
    expect(content.getBoundingClientRect()).toMatchObject({ left: 0, top: 0 });

    // Back to the center when the viewport is resized
    window.dispatchEvent(new Event('resize'));
    await vi.waitFor(() => {
      expect(getMoved()).toEqual([0, 0]);
    });
    fire('pointerdown', 100, 100);
    fire('pointermove', 90, 120);
    fire('pointerup', 90, 120);
    await vi.waitFor(() => {
      expect(getMoved()).toEqual([-10, 20]);
    });

    // A move without the button held ends a drag that lost its `pointerup`
    fire('pointerdown', 100, 100);
    fire('pointermove', 100, 110, { buttons: 0 });
    fire('pointermove', 100, 130);
    await expect.poll(getMoved).toEqual([-10, 20]);

    // Back to the center when opened again
    props.open = false;
    await vi.waitFor(() => {
      expect(getDialog()).toBeNull();
    });
    props.open = true;
    await waitForOpen();
    await vi.waitFor(() => {
      expect(getDialog()?.querySelector('.content')?.getBoundingClientRect().left).toBe(left);
    });
  });

  it('still closes and reopens after its title has changed', async () => {
    /** @type {ComponentProps<typeof Dialog>} */
    const props = $state({ open: true, title: 'Large File' });

    await render(Dialog, props);
    await waitForOpen();

    // A new title is passed down to the modal with the other labelling attributes, which must not
    // cost the modal its reference to the `<dialog>` element
    props.title = 'Invalid File';
    await vi.waitFor(() => {
      expect(getDialog()?.querySelector('.title')?.textContent?.trim()).toBe('Invalid File');
    });
    /** @type {HTMLButtonElement} */ (
      /** @type {HTMLDialogElement} */ (getDialog()).querySelector('button.primary')
    ).click();
    expect(props.open).toBe(false);
    await vi.waitFor(() => {
      expect(getDialog()).toBeNull();
    });

    // Reopen it with yet another title while it’s still closing
    props.open = true;
    await waitForOpen();
    /** @type {HTMLButtonElement} */ (
      /** @type {HTMLDialogElement} */ (getDialog()).querySelector('button.primary')
    ).click();
    props.title = 'Files Cannot Be Uploaded';
    props.open = true;
    await vi.waitFor(() => {
      expect(getDialog()?.open).toBe(true);
      expect(getDialog()?.inert).toBe(false);
    });
  });

  it('is not movable by default', async () => {
    await render(Dialog, { open: true, title: 'T' });
    await waitForOpen();

    const content = /** @type {HTMLElement} */ (getDialog()?.querySelector('.content'));

    expect(content.style.translate).toBe('');
    window.dispatchEvent(new Event('resize'));
    getDialog()
      ?.querySelector('.title')
      ?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1, clientX: 1 }));
    expect(content.style.translate).toBe('');
  });

  it('lets the body text be selected to copy, but not the buttons', async () => {
    await render(Dialog, {
      open: true,
      title: 'Error',
      children: html(
        '<div><p>Couldn’t save the file.</p><button type="button">Retry</button></div>',
      ),
    });
    await waitForOpen();

    const dialog = /** @type {HTMLDialogElement} */ (getDialog());
    const body = /** @type {HTMLElement} */ (dialog.querySelector('.body'));

    expect(getUserSelect(dialog)).toBe('none');
    expect(getUserSelect(body)).toBe('text');
    expect(getUserSelect(/** @type {Element} */ (body.querySelector('p')))).toBe('text');
    expect(getUserSelect(/** @type {Element} */ (body.querySelector('button')))).toBe('none');
    expect(getUserSelect(/** @type {Element} */ (dialog.querySelector('.title')))).toBe('none');
    expect(getUserSelect(/** @type {Element} */ (dialog.querySelector('.footer button')))).toBe(
      'none',
    );
  });

  it('selects the body text with a triple click, but not the title', async () => {
    await render(Dialog, { open: true, title: 'Error', children: html('<p>Couldn’t save.</p>') });
    await waitForOpen();

    const dialog = /** @type {HTMLDialogElement} */ (getDialog());

    // Let the dialog finish moving in, or the clicks can land beside the text on a loaded runner
    await Promise.allSettled(
      dialog.getAnimations({ subtree: true }).map((animation) => animation.finished),
    );
    await userEvent.tripleClick(/** @type {HTMLElement} */ (dialog.querySelector('.body p')));
    expect(getSelection()?.toString().trim()).toBe('Couldn’t save.');
    getSelection()?.removeAllRanges();
    await userEvent.tripleClick(/** @type {HTMLElement} */ (dialog.querySelector('.title')));
    expect(getSelection()?.toString()).toBe('');
  });

  describe('with text to scroll', () => {
    const children = html('<p style="height: 2000px">Text</p>');

    /**
     * Wait until the body has been made focusable.
     */
    const waitForFocusableBody = async () => {
      await vi.waitFor(() => {
        expect(getDialog()?.querySelector('.body')?.getAttribute('tabindex')).toBe('0');
      });
    };

    it('is still described by the text rather than the name of the body', async () => {
      // With a custom header, the body is named with `aria-label`, which would take the place of
      // the text if the dialog were described by the body itself
      await render(Dialog, {
        open: true,
        title: 'Terms',
        header: html('<h2>Custom</h2>'),
        children,
      });
      await waitForOpen();
      await waitForFocusableBody();
      expect(getDialog()?.querySelector('.body')?.getAttribute('aria-label')).toBe('Terms');
      await expect.element(getDialog()).toHaveAccessibleDescription('Text');
    });

    it.each([
      [1024, 16, 24],
      [400, 8, 16],
    ])('keeps the buttons off the body at a width of %i pixels', async (width, gap, padding) => {
      const { innerWidth, innerHeight } = window;

      // Leave the other tests with the viewport they expect
      onTestFinished(() => page.viewport(innerWidth, innerHeight));
      await page.viewport(width, 600);
      await render(Dialog, { open: true, title: 'Terms', children });
      await waitForOpen();

      const dialog = /** @type {HTMLDialogElement} */ (getDialog());
      const body = /** @type {HTMLElement} */ (dialog.querySelector('.body'));
      const footer = /** @type {HTMLElement} */ (dialog.querySelector('.footer'));

      expect(getComputedStyle(footer).marginTop).toBe(`${gap}px`);
      // Along with the padding of the body, the gap is as large as the space around the content
      expect(gap + parseFloat(getComputedStyle(body).paddingBottom)).toBe(padding);
      expect(getComputedStyle(body).paddingTop).toBe(`${padding}px`);
    });

    it('keeps the initial focus on the primary button', async () => {
      await render(Dialog, { open: true, title: 'Terms', children });
      await waitForOpen();
      await waitForFocusableBody();
      await vi.waitFor(() => {
        expect(document.activeElement).toBe(getDialog()?.querySelector('button.primary'));
      });
    });

    it('keeps the initial focus on the dialog when there is no button', async () => {
      await render(Dialog, {
        open: true,
        title: 'Terms',
        showOk: false,
        showCancel: false,
        children,
      });
      await waitForOpen();
      await waitForFocusableBody();
      // Give the dialog’s own focus management a chance to run as well
      await new Promise((resolve) => {
        setTimeout(resolve, 100);
      });
      expect(document.activeElement).toBe(getDialog());
    });
  });

  testScrollRegion(Dialog, '.body');
});
