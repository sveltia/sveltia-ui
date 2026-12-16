import { tick, untrack } from 'svelte';
import { setFocusedMember } from '../../services/focus.js';
import { getSearchTerms, matchesSearchTerms, normalize } from '../../services/text.js';
import { canCompleteInline, findCompletion, getEditableKeyAction } from './combobox.js';

/**
 * @import { OptionRegistry } from '../../services/select.svelte.js';
 */

/**
 * What the behavior of a `<Combobox>` needs from the component: its props and elements as live
 * accessors, as they change over time.
 * @typedef {object} EditableComboboxHost
 * @property {boolean} editable Whether the combobox is editable. The behavior is idle otherwise.
 * @property {boolean} locked Whether the combobox is disabled or read-only.
 * @property {'none' | 'list' | 'both'} autocomplete How to suggest options.
 * @property {boolean} autoHighlight Whether to give the visual focus to the first option as the
 * user types.
 * @property {boolean} pickOnLeave Whether moving the focus out picks the option with the visual
 * focus.
 * @property {any} value Value of the combobox.
 * @property {boolean} open Whether the dropdown is expanded.
 * @property {HTMLInputElement | undefined} input Text field.
 * @property {HTMLElement | undefined} popupContent Content of the dropdown, while it’s mounted.
 * @property {HTMLElement | null | undefined} listbox Listbox holding the options.
 * @property {OptionRegistry} registry Registry of the options.
 * @property {(text: string) => void} onTextChange Function to call with the text once an arrow key
 * has changed it. The component takes care of what the user types itself.
 */

/**
 * Behavior of the editable `<Combobox>`, whose text field keeps the focus while the arrow keys move
 * a visual focus through the options in the dropdown.
 * @see https://www.w3.org/WAI/ARIA/apg/patterns/combobox/
 */
export class EditableCombobox {
  /** @type {EditableComboboxHost} */
  #host;

  /**
   * Whether the user has typed since an option was last picked, which is when the text filters the
   * options.
   */
  #typed = $state(false);

  /**
   * What the user has typed, without the inline completion, which is what the options are filtered
   * by.
   */
  #typedText = $state('');

  /**
   * The text the combobox itself last put into the field, as the user typed or an arrow key moved
   * through the options with inline completion. Any other text comes from the consumer, which ends
   * the filtering by what was typed. See {@link #typed}.
   */
  #ownText = '';

  /**
   * Whether to open the dropdown as soon as there are options to show. It’s set as the user types,
   * and cleared once the dropdown is dismissed, so options that arrive later, such as the results
   * of a remote search, show up without another keystroke.
   */
  #autoOpen = $state(false);

  /**
   * Whether the first option is yet to get the visual focus after the user has typed. See
   * {@link EditableComboboxHost.autoHighlight}.
   */
  #awaitingHighlight = $state(false);

  /**
   * What to do with the options once they are rendered in the expanded dropdown: move the visual
   * focus onto the first or last one after an arrow key has expanded it, or onto the one the text
   * has been completed with.
   * @type {(() => void) | undefined}
   */
  #pendingAction;

  /**
   * Whether the focus is within the combobox.
   */
  focused = $state(false);

  /**
   * ID of the option that has the visual focus while the text field keeps the real one. See
   * {@link #syncActiveDescendant}.
   * @type {string | undefined}
   */
  activeDescendant = $state();

  /**
   * Text of the combobox.
   */
  text = $derived.by(() => (this.#host.value === undefined ? '' : String(this.#host.value)));

  /**
   * Terms the options are filtered by.
   */
  filterTerms = $derived.by(() =>
    this.#host.autocomplete !== 'none' && this.#typed ? this.#typedText : '',
  );

  /**
   * Whether there are any options to show for what has been typed.
   */
  hasOptionsToShow = $derived.by(() => {
    const { registry } = this.#host;

    return this.filterTerms.trim()
      ? registry.countMatches(this.filterTerms) > 0
      : registry.count > 0;
  });

  /**
   * Whether an option has the visual focus, so Enter picks it.
   */
  highlighted = $derived.by(
    () => this.#host.editable && this.#host.open && !!this.activeDescendant,
  );

  /**
   * Initialize a new `EditableCombobox` instance.
   * @param {EditableComboboxHost} host Live accessors onto the component.
   */
  constructor(host) {
    this.#host = host;
  }

  /**
   * Keep the dropdown and the visual focus in sync with the text and the options. Call it during
   * the component initialization.
   */
  registerEffects() {
    const host = this.#host;

    // Stop filtering the options by what was typed, and expanding the dropdown as options arrive,
    // once the consumer changes the text, e.g. clears it
    $effect(() => {
      if (this.text !== this.#ownText) {
        untrack(() => {
          this.#typed = false;
          this.#autoOpen = false;
        });
      }
    });

    // Open the dropdown as the user types, once there are options to show for the text, such as the
    // results of a remote search that arrive later, and close it whenever there are none
    $effect(() => {
      if (!host.editable || !this.#autoOpen || !this.focused || host.locked) {
        return;
      }

      const show = this.hasOptionsToShow;

      untrack(() => {
        if (host.open !== show) {
          host.open = show;
        }
      });
    });

    // Give the visual focus to the first option after the user has typed, once there are options
    // for the text. They are rendered and moved into the popup by the time the effects have settled
    $effect(() => {
      if (!this.#canAutoHighlight() || !host.registry.count) {
        return;
      }

      tick().then(() => {
        // The user may have typed on, pressed another key or left in the meantime
        if (!this.#canAutoHighlight()) {
          return;
        }

        const terms = getSearchTerms(this.filterTerms);

        // The listbox may not have filtered options that have just been rendered yet, so match
        // them against the text here as well
        this.#awaitingHighlight = !this.#highlightOption(({ dataset: { searchValue = '' } }) =>
          matchesSearchTerms(normalize(searchValue), terms),
        );
      });
    });

    // Take the visual focus off an option that is gone, such as a result of an earlier search, so
    // Enter isn’t taken to pick nothing. While the user is typing, the first of the new options
    // gets it
    $effect(() => {
      void host.registry.entries;

      tick().then(() => {
        if (
          host.editable &&
          this.activeDescendant &&
          !host.listbox?.querySelector(`#${CSS.escape(this.activeDescendant)}`)
        ) {
          this.clearActiveDescendant();
          this.#awaitingHighlight = this.#typed;
        }
      });
    });
  }

  /**
   * Check if the first option is to get the visual focus now.
   * @returns {boolean} Result.
   */
  #canAutoHighlight() {
    return this.#awaitingHighlight && this.#host.autoHighlight && this.#host.open;
  }

  /**
   * The listbox, while it’s known to be there: it’s rendered along with the combobox, before the
   * user can type or expand the dropdown.
   * @returns {HTMLElement} Listbox element.
   */
  get #requiredListbox() {
    return /** @type {HTMLElement} */ (this.#host.listbox);
  }

  /**
   * Collapse the dropdown, and keep it collapsed as options arrive, until the user types again.
   */
  close() {
    this.#awaitingHighlight = false;
    this.#host.open = false;
    this.#autoOpen = false;
  }

  /**
   * Stop filtering the options by what was typed, once one is picked.
   */
  onPick() {
    this.#typed = false;
    this.#autoOpen = false;
  }

  /**
   * Run what was put off until the options are rendered in the expanded dropdown, if anything. The
   * text field keeps the visual focus on opening otherwise.
   */
  onExpanded() {
    this.#pendingAction?.();
    this.#pendingAction = undefined;
  }

  /**
   * Reset the state that only applies to the expanded dropdown. The options are unmounted along
   * with it, so the listbox is about to be pointing at an element that no longer exists.
   */
  onCollapsed() {
    this.#pendingAction = undefined;
    this.clearActiveDescendant();
  }

  /**
   * Take the text, including any inline completion, as what the user has typed, so the options are
   * filtered by all of it, as the APG’s example does once the user moves the caret or dismisses the
   * dropdown.
   */
  #takeTextAsTyped() {
    this.#typedText = this.text;
  }

  /**
   * Point the text field at the option the listbox has moved its visual focus to, so assistive
   * technology announces it while the field keeps the real focus.
   */
  #syncActiveDescendant() {
    this.activeDescendant = this.#host.listbox?.getAttribute('aria-activedescendant') || undefined;
  }

  /**
   * Take the visual focus off the options and put it back on the text field, as the user goes on
   * editing the text. The next arrow key then starts from either end of the list again.
   */
  clearActiveDescendant() {
    const { listbox } = this.#host;

    listbox?.removeAttribute('aria-activedescendant');
    listbox?.querySelectorAll('.focused').forEach((member) => member.classList.remove('focused'));
    this.activeDescendant = undefined;
  }

  /**
   * Pass a key pressed on the text field on to the listbox, which moves its visual focus with the
   * arrow keys and picks the focused option with Enter.
   * @param {string} key Key.
   */
  #forwardKey(key) {
    this.#host.listbox?.dispatchEvent(new KeyboardEvent('keydown', { key, cancelable: true }));
    this.#syncActiveDescendant();
  }

  /**
   * Pick the option with the visual focus, if any, as Enter does.
   */
  pickHighlighted() {
    if (this.#host.open && this.activeDescendant) {
      this.#forwardKey('Enter');
    }
  }

  /**
   * Put the given text into the text field, and select it from the given position to the end. The
   * value follows, which renders the field again, so the selection is applied once more after that,
   * as the browser may have moved the caret to the end.
   * @param {string} newText Text.
   * @param {number} start Where the selection starts. The length of the text puts the caret at the
   * end.
   */
  #fillText(newText, start) {
    const { input } = this.#host;

    // The text field is bound before the user can type into it
    /* v8 ignore next 3 */
    if (!input) {
      return;
    }

    input.value = newText;
    input.setSelectionRange(start, newText.length);
    this.#host.value = newText;
    this.#ownText = newText;

    tick().then(() => {
      if (input.value === newText && document.activeElement === input) {
        input.setSelectionRange(start, newText.length);
      }
    });
  }

  /**
   * Give the visual focus to the first enabled option that matches, so Enter picks it.
   * @param {(option: HTMLElement) => boolean} isMatch Function to check if an option matches.
   * @returns {boolean} Whether there is such an option rendered, and it has got the visual focus.
   */
  #highlightOption(isMatch) {
    const listbox = this.#requiredListbox;

    const option = /** @type {HTMLElement[]} */ ([
      ...listbox.querySelectorAll('[role="option"]:not([aria-disabled="true"])'),
    ]).find(isMatch);

    if (!option) {
      return false;
    }

    setFocusedMember(listbox, option);
    option.scrollIntoView({ block: 'nearest' });
    this.#syncActiveDescendant();

    return true;
  }

  /**
   * Move the visual focus with an arrow key. With inline completion, the text follows, as the APG’s
   * example does, while the options are still filtered by what the user has typed.
   * @param {string} key Arrow key.
   */
  #moveVisualFocus(key) {
    this.#forwardKey(key);

    const optionLabel = this.activeDescendant
      ? document.getElementById(this.activeDescendant)?.getAttribute('data-label')
      : undefined;

    if (
      this.#host.autocomplete === 'both' &&
      typeof optionLabel === 'string' &&
      optionLabel !== this.text
    ) {
      this.#fillText(optionLabel, optionLabel.length);
      this.#host.onTextChange(this.text);
    }
  }

  /**
   * Get the labels of the enabled options, to complete the text with. The options are taken in the
   * order they are shown while they are rendered. Otherwise, the registry has them in the order
   * they were added, which is the same unless the options have changed since.
   * @returns {string[]} Labels.
   */
  #getCompletionLabels() {
    const rendered = /** @type {HTMLElement[]} */ ([
      ...this.#requiredListbox.querySelectorAll('[role="option"]'),
    ]);

    return rendered.length
      ? rendered
          .filter((option) => option.getAttribute('aria-disabled') !== 'true')
          .map((option) => /** @type {string} */ (option.getAttribute('data-label')))
      : this.#host.registry.entries.filter((entry) => !entry.disabled).map((entry) => entry.label);
  }

  /**
   * Handle the keys on the text field, following the APG’s Editable Combobox With List
   * Autocomplete. This is meant for the capture phase, before the popup handler on the field opens
   * the dropdown without moving the visual focus into it.
   * @param {KeyboardEvent} event The `keydown` event.
   * @see https://www.w3.org/WAI/ARIA/apg/patterns/combobox/#keyboardinteraction
   */
  onKeyDown(event) {
    const host = this.#host;
    const { key, altKey, ctrlKey, metaKey, shiftKey, target } = event;
    // Safari fires the `keydown` of the Enter key that commits a conversion once the composition is
    // over, and only its `keyCode` tells that it belongs to the input method editor
    const isComposing = event.isComposing || event.keyCode === 229;

    if (
      !host.editable ||
      host.locked ||
      isComposing ||
      target !== host.input ||
      ctrlKey ||
      metaKey ||
      shiftKey
    ) {
      return;
    }

    const { action, consume } = getEditableKeyAction({
      key,
      altKey,
      expanded: host.open,
      hasVisualFocus: !!this.activeDescendant,
      hasOptions: this.hasOptionsToShow,
    });

    if (consume) {
      event.preventDefault();
      event.stopPropagation();
    }

    // The user has taken over the visual focus
    if (action) {
      this.#awaitingHighlight = false;
    }

    switch (action) {
      case 'expand':
        host.open = true;
        break;
      case 'collapse':
        this.close();
        break;
      case 'move':
        this.#moveVisualFocus(key);
        break;
      case 'expand-and-move':
        /**
         * Move the visual focus onto the first or last option once the options are rendered.
         * @returns {void}
         */
        this.#pendingAction = () => this.#moveVisualFocus(key);
        host.open = true;
        break;
      case 'leave':
        if (host.pickOnLeave) {
          this.pickHighlighted();
        }

        // The listbox in the dropdown is a tab stop, so put it out of reach right away, or it
        // would take the focus while the dropdown closes. The content is mounted a moment after
        // the dropdown is expanded; there is nothing to take the focus before that.
        /* v8 ignore else */
        if (host.popupContent) {
          host.popupContent.inert = true;
        }

        this.close();
        break;
      case 'dismiss':
        this.close();
        // The completion stays, and is taken as typed
        this.#takeTextAsTyped();
        break;
      case 'pick':
        this.#forwardKey(key);
        break;
      case 'close':
        this.close();
        break;
      case 'caret':
        this.clearActiveDescendant();
        this.#takeTextAsTyped();
        break;
      default:
    }
  }

  /**
   * Close the dropdown once the focus leaves both the combobox and the dropdown, which is a
   * non-modal dialog that a click outside doesn’t dismiss.
   * @param {FocusEvent} event The `focusout` event.
   */
  onFocusOut({ currentTarget, relatedTarget }) {
    const wrapper = /** @type {HTMLElement} */ (currentTarget);
    const target = /** @type {Node | null} */ (relatedTarget);

    if (target && (wrapper.contains(target) || this.#host.popupContent?.contains(target))) {
      return;
    }

    this.focused = false;

    // The non-editable combobox has no auto-opening to stop, and its dropdown is dismissed as usual
    if (!this.#host.editable) {
      return;
    }

    // There is no target when the user switches to another window, or the combobox is removed
    if (this.#host.pickOnLeave && target) {
      this.pickHighlighted();
    }

    this.close();
  }

  /**
   * Update the value as the user types. The text is a free-form value. With inline completion, a
   * character typed at the end of the text completes it with the first option whose label starts
   * with it, and selects the completed part, so the next character replaces it, and Backspace or
   * Delete takes it away. Enter picks the option, while leaving the field keeps its label as the
   * text.
   * @param {Event} event The `input` event.
   */
  onInput(event) {
    const host = this.#host;
    const { target, inputType } = /** @type {InputEvent & { target: HTMLInputElement }} */ (event);
    const typedValue = target.value;

    const completion =
      host.autocomplete === 'both' &&
      canCompleteInline({ inputType, text: typedValue, caret: target.selectionStart })
        ? findCompletion(this.#getCompletionLabels(), typedValue)
        : undefined;

    host.value = typedValue;
    this.#ownText = typedValue;
    this.#typedText = typedValue;
    this.#typed = true;
    this.#autoOpen = !!typedValue;
    // The completed option gets the visual focus, if any, whether or not it’s the first one
    this.#awaitingHighlight = !!typedValue && !completion;
    this.clearActiveDescendant();
    this.#pendingAction = undefined;

    if (completion) {
      this.#fillText(completion, typedValue.length);

      /**
       * Check if the given option is the one the text has been completed with.
       * @param {HTMLElement} option Option.
       * @returns {boolean} Result.
       */
      const isCompletion = ({ dataset }) => dataset.label === completion;

      if (!this.#highlightOption(isCompletion)) {
        /**
         * Give the visual focus to the completed option once the options are rendered.
         */
        this.#pendingAction = () => {
          this.#highlightOption(isCompletion);
        };
      }
    }

    // The dropdown follows the text from here; see `registerEffects()`. Once the text is cleared,
    // it’s put away until the user types again.
    if (!typedValue) {
      host.open = false;
    }
  }
}
