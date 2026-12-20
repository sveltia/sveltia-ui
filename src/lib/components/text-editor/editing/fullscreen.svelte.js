/**
 * Helpers for the fullscreen mode, in which the editor is shown as a modal dialog.
 */

import { $getRoot as getRoot } from 'lexical';
import { untrack } from 'svelte';
import { on } from 'svelte/events';
import { getFieldCaretRect } from '../../emoji/caret.js';
import { forgetModalDialog, rememberModalDialog } from '../../util/modal.js';
import { refocusEditor } from '../toolbar/actions.js';
import { mergeUnregisters } from '../utils.js';

/**
 * @import { TextEditorStore } from '#lib/typedefs.js';
 */

/**
 * Remember how far the containers of the given element are scrolled. A modal dialog is taken out of
 * the flow, so they can shrink while the editor fills the page, and lose their position.
 * @param {Element} element Element.
 * @returns {() => void} Function to scroll them back.
 */
const saveScrollPositions = (element) => {
  /** @type {[Element, number, number][]} */
  const positions = [];

  for (let node = element.parentElement; node; node = node.parentElement) {
    if (node.scrollTop || node.scrollLeft) {
      positions.push([node, node.scrollTop, node.scrollLeft]);
    }
  }

  return () => {
    positions.forEach(([node, top, left]) => {
      node.scrollTo({ top, left, behavior: 'instant' });
    });
  };
};

/**
 * Put the caret at the start of the text. Without this, focusing a text that has never had the
 * focus puts the caret at its end, and scrolls there.
 * @param {TextEditorStore} editorStore Editor store.
 */
const moveCaretToStart = ({ useRichText, editor, textArea }) => {
  if (!useRichText) {
    textArea?.setSelectionRange(0, 0);

    return;
  }

  editor?.update(() => {
    getRoot().selectStart();
  });
};

/**
 * Scroll the focused text box so the caret is in view.
 * @param {TextEditorStore} editorStore Editor store.
 */
const scrollCaretIntoView = ({ useRichText, editor, textArea }) => {
  if (!useRichText) {
    /* v8 ignore next 3 -- the text area is there as long as the editor is */
    if (!textArea) {
      return;
    }

    const caret = getFieldCaretRect(textArea, textArea.selectionStart, textArea.selectionStart);
    const box = textArea.getBoundingClientRect();

    if (caret && (caret.top < box.top || caret.bottom > box.bottom)) {
      // Not smooth, like the scrolls of the elements around it, which WebKit may not finish
      textArea.scrollTo({
        top: textArea.scrollTop + caret.top - box.top - box.height / 2,
        behavior: 'instant',
      });
    }

    return;
  }

  const root = editor?.getRootElement();
  const node = window.getSelection()?.focusNode;
  const element = node instanceof Element ? node : node?.parentElement;

  if (element && element !== root && root?.contains(element)) {
    element.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
  }
};

/**
 * Keep track of whether the text shown has a caret the user has put there.
 * @param {TextEditorStore} editorStore Editor store.
 * @returns {{ onFocusIn: (target: EventTarget | null) => void,
 * onFocusOut: (target: EventTarget | null) => void, forget: () => void,
 * hasCaret: () => boolean }} Tracker.
 */
const createCaretTracker = (editorStore) => {
  /** Whether the text shown has had the focus. */
  let focused = false;
  /**
   * Content of the text area when it last lost the focus.
   * @type {string | undefined}
   */
  let blurredText;

  return {
    /**
     * Note that the text has the focus, not a field of a component within it.
     * @param {EventTarget | null} target Focused element.
     */
    onFocusIn: (target) => {
      if (target === editorStore.textArea || target === editorStore.editor?.getRootElement()) {
        focused = true;
      }
    },
    /**
     * Remember the content of the text area as it loses the focus.
     * @param {EventTarget | null} target Element losing the focus.
     */
    onFocusOut: (target) => {
      if (target === editorStore.textArea) {
        blurredText = editorStore.textArea?.value;
      }
    },
    /** Forget the caret, like when another text is shown. */
    forget: () => {
      focused = false;
    },
    /**
     * Check whether there is a caret to go back to. Replacing the content of a text area, like when
     * changes are reverted, moves its caret to the end, where the user has never put it.
     * @returns {boolean} Result.
     */
    hasCaret: () => {
      const { useRichText, textArea } = editorStore;

      // Clicking a button doesn’t take the focus from the text in Safari
      if (useRichText || document.activeElement === textArea) {
        return focused;
      }

      return focused && textArea?.value === blurredText;
    },
  };
};

/**
 * Show the editor, which is a `<dialog>`, as a modal in fullscreen mode, and back where it is on
 * the page. Switching it in place rather than moving the content to another dialog keeps the
 * editor, its undo history, and anything in its components as they are.
 * @param {TextEditorStore} editorStore Editor store.
 * @returns {(dialog: HTMLDialogElement) => () => void} Attachment for the editor element.
 */
export const attachFullscreen = (editorStore) => (dialog) => {
  const caret = createCaretTracker(editorStore);
  /**
   * Function to scroll the page back to where it was, saved as the editor starts to fill it.
   * @type {() => void}
   */
  let restoreScrollPositions = () => {};

  /**
   * Move the focus back to the text, which `showModal()` and `close()` move away from it.
   */
  const refocus = async () => {
    // There is nothing to focus in a hidden editor
    if (!dialog.hidden) {
      await refocusEditor(editorStore);
    }
  };

  /**
   * Fill the page.
   */
  const enter = async () => {
    restoreScrollPositions = saveScrollPositions(dialog);
    // `close()` first, as `showModal()` throws on an open non-modal dialog
    dialog.close();
    dialog.showModal();
    // Let non-modal dialogs and toasts know they belong in this one
    rememberModalDialog(dialog);

    if (!caret.hasCaret()) {
      moveCaretToStart(editorStore);
    }

    await refocus();
    scrollCaretIntoView(editorStore);
  };

  /**
   * Put the editor back on the page, once the modal has been closed.
   */
  const exit = async () => {
    // Set the attribute rather than call `show()`, which would move the focus
    dialog.setAttribute('open', '');
    forgetModalDialog(dialog);
    await refocus();
    // Only now, as Chromium scrolls to the caret of a `<textarea>` as it’s focused
    restoreScrollPositions();
  };

  // The rich text and plain text modes each have a caret of their own
  $effect(() => {
    void editorStore.useRichText;
    caret.forget();
  });

  $effect(() => {
    const { fullscreen } = editorStore;

    if (fullscreen !== dialog.matches(':modal')) {
      untrack(() => {
        if (fullscreen) {
          enter();
        } else {
          dialog.close();
          exit();
        }
      });
    }
  });

  // Leave fullscreen mode with the Escape key, unless something in the editor has used the key, or
  // the browser asks to close the dialog in another way, like with the back gesture
  const unregister = mergeUnregisters(
    on(dialog, 'focusin', ({ target }) => {
      caret.onFocusIn(target);
    }),
    on(dialog, 'focusout', ({ target }) => {
      caret.onFocusOut(target);
    }),
    on(dialog, 'keydown', (event) => {
      if (
        editorStore.fullscreen &&
        event.key === 'Escape' &&
        !event.isComposing &&
        !event.defaultPrevented
      ) {
        event.preventDefault();
        editorStore.fullscreen = false;
      }
    }),
    on(dialog, 'cancel', (event) => {
      if (event.target === dialog) {
        event.preventDefault();
        editorStore.fullscreen = false;
      }
    }),
    on(dialog, 'close', (event) => {
      // The browser has closed the dialog on its own, as it does when Escape is pressed again
      // without any user activation in between, rather than the effect above switching it
      if (event.target === dialog && !dialog.open) {
        editorStore.fullscreen = false;
        exit();
      }
    }),
  );

  return () => {
    unregister();
    forgetModalDialog(dialog);
  };
};
