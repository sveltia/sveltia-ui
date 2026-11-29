/**
 * Helpers behind `<AppShell>`, kept apart from the component so they can be tested on their own.
 */

import { getUserSelect } from '../../services/selection.js';

/**
 * `<input>` types that hold editable text.
 */
const TEXT_INPUT_TYPES = ['text', 'search', 'url', 'tel', 'email', 'password', 'number'];
/**
 * Media elements, which can sit within selectable text but get the browser’s media menu rather than
 * a copy command.
 */
const MEDIA_SELECTOR = 'img, picture, video, audio, canvas, svg';

/**
 * Whether the browser’s context menu should be allowed on the given element. The shell suppresses
 * it to feel more like a native app, except where it’s actually useful: on text fields and rich
 * text editors, where the menu carries the cut/copy/paste and spell-checking commands, and on
 * selected text, like a message within `.selectable-text`, where it carries the copy command.
 * @param {EventTarget | null} target The element that was right-clicked.
 * @param {object} [options] Options.
 * @param {boolean} [options.touch] Whether the menu was opened with a long press on a touch
 * screen.
 * @returns {boolean} `true` to leave the browser’s context menu alone.
 */
export const shouldAllowContextMenu = (target, { touch = false } = {}) => {
  // Allow context menu in developer mode
  if (document.documentElement.matches('[data-env="dev"]')) {
    return true;
  }

  if (!(target instanceof Element)) {
    return false;
  }

  // Allow context menu on selectable text, so it can be copied, but only where it carries the copy
  // command. With a mouse, that’s a selection under the pointer. A range also intersects every
  // ancestor of the text and any control within it, hence the check of the target itself, or the
  // menu would come back on the background of the app and on the buttons next to the selection. A
  // long press on a touch screen fires the event before a word is selected, and cancelling it would
  // cancel the selection too, so it’s allowed on any selectable text. Media are left out, as their
  // menu offers to download or share them instead
  if (getUserSelect(target) !== 'none' && !target.closest(MEDIA_SELECTOR)) {
    if (touch) {
      return true;
    }

    const selection = globalThis.getSelection();

    if (
      selection &&
      !selection.isCollapsed &&
      Array.from({ length: selection.rangeCount }, (_, index) => selection.getRangeAt(index)).some(
        (range) => range.intersectsNode(target),
      )
    ) {
      return true;
    }
  }

  // Allow context menu on text inputs and contentEditable elements. Only the input types that hold
  // editable text qualify, not a checkbox or a button. (Every `<input>` has a `maxLength` property
  // whatever its type, so that can’t tell them apart.)
  return (
    target instanceof HTMLTextAreaElement ||
    // The `type` property is normalized: lowercased, and `text` for a missing or unknown type
    (target instanceof HTMLInputElement && TEXT_INPUT_TYPES.includes(target.type)) ||
    /** @type {HTMLElement | null} */ (target.closest('[role="textbox"]'))?.contentEditable ===
      'true'
  );
};
