/**
 * Keyboard and inline completion logic behind the editable `<Combobox>`, kept apart from the
 * component so it can be tested without rendering anything. It follows the APG’s examples of an
 * editable combobox.
 * @see https://www.w3.org/WAI/ARIA/apg/patterns/combobox/#keyboardinteraction
 * @see https://www.w3.org/WAI/ARIA/apg/patterns/combobox/examples/combobox-autocomplete-both/
 */

/**
 * What a key pressed on the text field of the editable combobox does.
 * - `expand`: Alt+Down expands the dropdown, leaving the visual focus on the text field, when there
 * are options to show.
 * - `collapse`: Alt+Up collapses it.
 * - `move`: an arrow key moves the visual focus through the options of the expanded dropdown.
 * - `expand-and-move`: an arrow key expands the dropdown, then moves the visual focus onto the
 * first or last option once the options are rendered.
 * - `leave`: Tab collapses the dropdown and moves on as usual.
 * - `dismiss`: Escape collapses the dropdown, keeping the text.
 * - `pick`: Enter picks the option with the visual focus.
 * - `close`: Enter collapses the dropdown when no option has the visual focus, and goes on to the
 * text field, which may submit a form.
 * - `caret`: a key moving the caret takes the visual focus back to the text field.
 * @typedef {'expand' | 'collapse' | 'move' | 'expand-and-move' | 'leave' | 'dismiss' | 'pick' |
 * 'close' | 'caret'} EditableKeyAction
 */

/**
 * @typedef {object} EditableKeyResult
 * @property {EditableKeyAction} [action] What to do, if anything.
 * @property {boolean} consume Whether to keep the key away from the text field and anything around
 * it, such as a dialog the combobox is in, which Escape would otherwise close.
 */

/**
 * Get what a key pressed on the text field of the editable combobox does. Keys with Control, Meta
 * or Shift, and keys pressed during an IME composition, are left to the caller to rule out.
 * @param {object} args Arguments.
 * @param {string} args.key Key.
 * @param {boolean} args.altKey Whether Alt is pressed.
 * @param {boolean} args.expanded Whether the dropdown is expanded.
 * @param {boolean} args.hasVisualFocus Whether an option has the visual focus.
 * @param {boolean} args.hasOptions Whether there are options to show for the text.
 * @returns {EditableKeyResult} Result.
 */
export const getEditableKeyAction = ({ key, altKey, expanded, hasVisualFocus, hasOptions }) => {
  // The vertical arrows are always the combobox’s: the caret has nowhere to go in a single line
  if (key === 'ArrowDown' || key === 'ArrowUp') {
    if (altKey) {
      if (key === 'ArrowUp') {
        return { action: 'collapse', consume: true };
      }

      // Like the other arrow keys, it doesn’t expand an empty dropdown
      return { action: hasOptions ? 'expand' : undefined, consume: true };
    }

    if (expanded) {
      return { action: 'move', consume: true };
    }

    return { action: hasOptions ? 'expand-and-move' : undefined, consume: true };
  }

  if (!expanded || altKey) {
    return { consume: false };
  }

  switch (key) {
    case 'Tab':
      return { action: 'leave', consume: false };
    case 'Escape':
      return { action: 'dismiss', consume: true };
    case 'Enter':
      return hasVisualFocus
        ? { action: 'pick', consume: true }
        : { action: 'close', consume: false };
    case 'ArrowLeft':
    case 'ArrowRight':
    case 'Home':
    case 'End':
      return { action: 'caret', consume: false };
    default:
      return { consume: false };
  }
};

/**
 * Check whether the text the user has just typed can be completed inline: only a character typed
 * at the end of the text, not a deletion, a paste, an IME composition or a character typed in the
 * middle, as the APG’s example does.
 * @param {object} args Arguments.
 * @param {string} args.inputType The `inputType` of the `input` event.
 * @param {string} args.text Text in the field.
 * @param {number | null} args.caret Where the caret is.
 * @returns {boolean} Result.
 */
export const canCompleteInline = ({ inputType, text, caret }) =>
  inputType === 'insertText' && !!text && caret === text.length;

/**
 * Find the option to complete the given text with inline: the first one whose label starts with
 * it, ignoring case.
 * @param {string[]} labels Labels of the enabled options, in the order they are shown.
 * @param {string} text Text the user has typed.
 * @returns {string | undefined} Label of the option, if any.
 */
export const findCompletion = (labels, text) => {
  const prefix = text.toLocaleLowerCase();

  return labels.find((label) => label.toLocaleLowerCase().startsWith(prefix));
};
