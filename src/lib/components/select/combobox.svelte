<!--
  @component
  A variant of the `<Select>` widget with an auto-complete text input field. The editable mode
  follows the APG’s Editable Combobox With List Autocomplete: the focus stays on the text field,
  which filters the options as the user types, while the arrow keys move a visual focus through the
  dropdown and Enter picks the option it’s on.
  @see https://w3c.github.io/aria/#combobox
  @see https://www.w3.org/WAI/ARIA/apg/patterns/combobox/
  @see https://www.w3.org/WAI/ARIA/apg/patterns/combobox/examples/combobox-autocomplete-none/
  @see https://www.w3.org/WAI/ARIA/apg/patterns/combobox/examples/combobox-autocomplete-list/
  @see https://www.w3.org/WAI/ARIA/apg/patterns/combobox/examples/combobox-autocomplete-both/
  @todo Add DOM API compatibility.
-->
<script>
  import { _ } from '@sveltia/i18n';
  import { onMount, tick, untrack } from 'svelte';
  import { setFocusedMember } from '../../services/focus.js';
  import { getAccessibleName, getWidgetStateAttrs } from '../../services/label.js';
  import { createOptionRegistry } from '../../services/select.svelte.js';
  import { getSearchTerms, matchesSearchTerms, normalize } from '../../services/text.js';
  import { isPrintableKey, TypeAhead } from '../../services/type-ahead.js';
  import { getSelectedItemDetail } from '../../services/value.js';
  import Button from '../button/button.svelte';
  import Icon from '../icon/icon.svelte';
  import Listbox from '../listbox/listbox.svelte';
  import SearchBar from '../text-field/search-bar.svelte';
  import TextInput from '../text-field/text-input.svelte';
  import TruncatedText from '../typography/truncated-text.svelte';
  import LabelAbove from '../util/label-above.svelte';
  import Popup from '../util/popup.svelte';
  import { canCompleteInline, findCompletion, getEditableKeyAction } from './combobox.js';

  /**
   * @import {
   * ComboboxProps,
   * LabelAboveProps,
   * OptionEntry,
   * TextInputProps,
   * } from '#lib/typedefs.js';
   */

  /**
   * @type {LabelAboveProps & ComboboxProps & TextInputProps & Record<string, any>}
   */
  let {
    /* eslint-disable prefer-const */
    value = $bindable(),
    class: className,
    hidden = false,
    disabled = false,
    readonly = false,
    required = false,
    invalid = false,
    editable = true,
    position = 'bottom-left',
    filterThreshold = 5,
    autocomplete = 'list',
    autoHighlight = false,
    pickOnLeave = false,
    highlighted = $bindable(false),
    selectOnTypeAhead = true,
    ariaLabel = undefined,
    showLabelAbove = false,
    children,
    chevronIcon,
    onChange,
    onSelect,
    ...restProps
    /* eslint-enable prefer-const */
  } = $props();

  const id = $props.id();
  /** ID of the element with the `combobox` role, which a `<label>` can point to. */
  const comboboxId = $derived(restProps.id ?? id);
  let isPopupOpen = $state(false);

  /** @type {HTMLElement | undefined} */
  let comboboxElement = $state();
  /** @type {HTMLInputElement | undefined} */
  let inputElement = $state();
  /** @type {HTMLElement | undefined} */
  let popupContent = $state();
  /**
   * Wrapper holding the options while the dropdown is collapsed.
   * @type {HTMLElement | undefined}
   */
  let idleHost = $state();
  /**
   * Wrapper holding the options, moved between {@link idleHost} and {@link listboxSlot}.
   * @type {HTMLElement | undefined}
   */
  let optionHost = $state();
  /**
   * Where the options go while the dropdown is expanded.
   * @type {HTMLElement | undefined}
   */
  let listboxSlot = $state();
  /** @type {boolean} */
  let showFilter = $state(false);
  /** @type {string} */
  let searchTerms = $state('');
  /**
   * Characters typed on the collapsed combobox that opened the dropdown, to be carried over to the
   * filter once it’s shown. See {@link selectOnTypeAhead}.
   * @type {string}
   */
  let pendingSearchTerms = '';
  /**
   * Number of options matching the current search terms, as last reported by the listbox.
   * @type {number}
   */
  let matchedOptions = $state(0);
  /**
   * Whether the user has typed into the editable combobox since an option was last picked, which
   * is when its text filters the options.
   * @type {boolean}
   */
  let typed = $state(false);
  /**
   * Whether to open the dropdown of the editable combobox as soon as there are options to show.
   * It’s set as the user types, and cleared once the dropdown is dismissed, so options that arrive
   * later, such as the results of a remote search, show up without another keystroke.
   * @type {boolean}
   */
  let autoOpen = $state(false);
  /**
   * Whether the focus is within the combobox.
   * @type {boolean}
   */
  let focused = $state(false);
  /**
   * ID of the option that has the visual focus while the text field of the editable combobox keeps
   * the real one. See {@link syncActiveDescendant}.
   * @type {string | undefined}
   */
  let activeDescendant = $state();
  /**
   * What to do with the options of the editable combobox once they are rendered in the expanded
   * dropdown: move the visual focus onto the first or last one after an arrow key has expanded it,
   * or onto the one the text has been completed with. See {@link autocomplete}.
   * @type {(() => void) | undefined}
   */
  let pendingAction;
  /**
   * Whether the first option is yet to get the visual focus after the user has typed into the
   * editable combobox. See {@link autoHighlight}.
   * @type {boolean}
   */
  let awaitingHighlight = $state(false);
  /**
   * What the user has typed into the editable combobox, without the inline completion, which is
   * what the options are filtered by.
   * @type {string}
   */
  let typedText = $state('');
  /**
   * The text the combobox itself last put into the editable field, as the user typed or an arrow
   * key moved through the options with inline completion. Any other text comes from the consumer,
   * which ends the filtering by what was typed. See {@link typed}.
   * @type {string}
   */
  let ownText = '';

  /**
   * Text of the editable combobox.
   */
  const text = $derived(value === undefined ? '' : String(value));
  /**
   * Terms the options are filtered by: what has been typed into the editable combobox, or into the
   * filter of the non-editable one.
   */
  /**
   * How the editable combobox suggests options. A value other than the three of
   * `aria-autocomplete` that apply, such as the HTML `autocomplete` attribute’s `off`, is taken as
   * the default.
   * @type {'none' | 'list' | 'both'}
   */
  const autocompleteMode = $derived(
    autocomplete === 'none' || autocomplete === 'both' ? autocomplete : 'list',
  );
  const filterTerms = $derived(
    editable ? (autocompleteMode !== 'none' && typed ? typedText : '') : searchTerms,
  );
  /**
   * Whether to complete the text inline with the first matching option.
   */
  const inlineCompletion = $derived(editable && autocompleteMode === 'both');

  /**
   * Whether to keep the option list free of the “no matching options” notice. That notice is about
   * filtering, so it’s only meaningful once search terms have been entered — the listbox also
   * reports zero matches while the options are unrendered, which says nothing about the filter.
   * @type {boolean}
   */
  const hasMatchingOptions = $derived(!filterTerms.trim() || matchedOptions > 0);
  /**
   * Accessible name, given as the `ariaLabel` prop or as a plain `aria-label` attribute. It’s set
   * after the props are spread, so it has to cover both, or the attribute would be overwritten.
   */
  const accessibleName = $derived(getAccessibleName({ ariaLabel, props: restProps }));
  const labelAbove = $derived(showLabelAbove ? accessibleName : undefined);
  const anchor = $derived(/** @type {HTMLElement} */ (comboboxElement ?? inputElement));

  /**
   * The options declared as `<Option>` children. They only render while the dropdown is expanded,
   * so the label and the initial value below are resolved through the registry rather than the DOM
   * tree.
   */
  const registry = createOptionRegistry();

  /**
   * Whether the editable combobox has any options to show for what has been typed.
   */
  const hasOptionsToShow = $derived(
    filterTerms.trim() ? registry.countMatches(filterTerms) > 0 : registry.count > 0,
  );

  /**
   * Label of the option matching the {@link value}. A value that matches no option, including
   * `undefined`, gives an empty label.
   */
  const label = $derived(registry.find(value)?.label ?? '');

  /**
   * Raise a `Change` event for an option known only through its registry entry. There is no option
   * element to report while the dropdown is collapsed.
   * @param {OptionEntry} entry Selected option’s entry.
   */
  const dispatchEntryChange = ({ type, name, label: entryLabel, value: entryValue }) => {
    onChange?.(
      new CustomEvent('Change', {
        detail: { target: undefined, type, name, label: entryLabel, value: entryValue },
      }),
    );
  };

  /**
   * Update the {@link value} whenever an option is selected.
   * @param {HTMLButtonElement} target Selected option.
   */
  const _onSelect = (target) => {
    const detail = getSelectedItemDetail(target);

    value = detail.value;
    typed = false;
    autoOpen = false;
    onChange?.(new CustomEvent('Change', { detail }));
    onSelect?.(new CustomEvent('Select', { detail }));
  };

  /**
   * Keystroke buffer for type-ahead on the collapsed select.
   */
  const typeAhead = new TypeAhead();

  /**
   * Type-ahead on the collapsed, select-only combobox: a printable character picks the next option
   * whose label starts with what has been typed, without expanding the dropdown — the way a native
   * `<select>` behaves and the Select-Only Combobox pattern expects. There is no option element to
   * report while the dropdown is collapsed, so the `Change` event carries the registry entry.
   *
   * With `selectOnTypeAhead` disabled, as in `<SelectTags>` where every change commits a tag, a
   * printable character opens the dropdown instead, and goes into the filter if it’s shown, so the
   * user can narrow down the options before picking one.
   * @param {KeyboardEvent} event The `keydown` event.
   */
  const onComboboxKeyDown = (event) => {
    const { key } = event;

    if (disabled || readonly || isPopupOpen || !isPrintableKey(event)) {
      return;
    }

    // Swallow the key whether or not it matches, as a native `<select>` does. Left to the browser,
    // a printable key on a non-editable element starts Firefox’s find-as-you-type.
    event.preventDefault();

    if (!selectOnTypeAhead) {
      pendingSearchTerms = key;
      isPopupOpen = true;

      return;
    }

    const entries = registry.entries.filter((entry) => !entry.disabled);

    const index = typeAhead.match(
      entries.map((entry) => entry.label ?? ''),
      key,
      entries.findIndex((entry) => entry.value === value),
    );

    if (index === -1) {
      return;
    }

    const entry = entries[index];

    if (entry.value === value) {
      return;
    }

    value = entry.value;
    dispatchEntryChange(entry);
  };

  /**
   * The `<Listbox>` rendered for this combobox. It’s reached through {@link optionHost}, which owns
   * it wherever the options currently live, rather than through the popup, which only holds it
   * while the dropdown is expanded.
   * @returns {HTMLElement | null | undefined} Listbox element.
   */
  const getListbox = () => optionHost?.querySelector('[role="listbox"]');

  /**
   * The `<Listbox>` rendered for this combobox, while it’s known to be there: it’s rendered along
   * with the combobox, before the user can type or expand the dropdown.
   * @returns {HTMLElement} Listbox element.
   */
  const requireListbox = () => /** @type {HTMLElement} */ (getListbox());

  /**
   * Take the text of the editable combobox, including any inline completion, as what the user has
   * typed, so the options are filtered by all of it, as the APG’s example does once the user moves
   * the caret or dismisses the dropdown.
   */
  const takeTextAsTyped = () => {
    typedText = text;
  };

  /**
   * Collapse the dropdown, and keep it collapsed as options arrive, until the user types again.
   */
  const closeDropdown = () => {
    awaitingHighlight = false;
    isPopupOpen = false;
    autoOpen = false;
  };

  /**
   * Point the text field of the editable combobox at the option the listbox has moved its visual
   * focus to, so assistive technology announces it while the field keeps the real focus.
   */
  const syncActiveDescendant = () => {
    activeDescendant = getListbox()?.getAttribute('aria-activedescendant') || undefined;
  };

  /**
   * Take the visual focus off the options and put it back on the text field of the editable
   * combobox, as the user goes on editing the text. The next arrow key then starts from either end
   * of the list again.
   */
  const clearActiveDescendant = () => {
    const listbox = getListbox();

    listbox?.removeAttribute('aria-activedescendant');
    listbox?.querySelectorAll('.focused').forEach((member) => member.classList.remove('focused'));
    activeDescendant = undefined;
  };

  /**
   * Pass a key pressed on the text field of the editable combobox on to the listbox, which moves
   * its visual focus with the arrow keys and picks the focused option with Enter.
   * @param {string} key Key.
   */
  const forwardKey = (key) => {
    getListbox()?.dispatchEvent(new KeyboardEvent('keydown', { key, cancelable: true }));
    syncActiveDescendant();
  };

  /**
   * Pick the option with the visual focus, if any, as Enter does. Use it when a control outside of
   * the editable combobox that leaves the focus on the text field submits its value.
   */
  export const pickHighlighted = () => {
    if (isPopupOpen && activeDescendant) {
      forwardKey('Enter');
    }
  };

  /**
   * Raise a `Change` event for the text of the editable combobox, which is a free-form value, so
   * the event carries the text itself rather than an option.
   */
  const dispatchTextChange = () => {
    onChange?.(
      new CustomEvent('Change', {
        detail: { target: inputElement, type: 'string', name: undefined, label: text, value },
      }),
    );
  };

  /**
   * Put the given text into the text field of the editable combobox, and select it from the given
   * position to the end. The {@link value} follows, which renders the field again, so the selection
   * is applied once more after that, as the browser may have moved the caret to the end.
   * @param {string} newText Text.
   * @param {number} start Where the selection starts. The length of the text puts the caret at the
   * end.
   */
  const fillText = (newText, start) => {
    // The text field is bound before the user can type into it
    /* v8 ignore next 3 */
    if (!inputElement) {
      return;
    }

    const input = inputElement;

    input.value = newText;
    input.setSelectionRange(start, newText.length);
    value = newText;
    ownText = newText;

    tick().then(() => {
      if (input.value === newText && document.activeElement === input) {
        input.setSelectionRange(start, newText.length);
      }
    });
  };

  /**
   * Give the visual focus to the first enabled option that matches, so Enter picks it.
   * @param {(option: HTMLElement) => boolean} isMatch Function to check if an option matches.
   * @returns {boolean} Whether there is such an option rendered, and it has got the visual focus.
   */
  const highlightOption = (isMatch) => {
    const listbox = requireListbox();

    const option = /** @type {HTMLElement[]} */ ([
      ...listbox.querySelectorAll('[role="option"]:not([aria-disabled="true"])'),
    ]).find(isMatch);

    if (!option) {
      return false;
    }

    setFocusedMember(listbox, option);
    option.scrollIntoView({ block: 'nearest' });
    syncActiveDescendant();

    return true;
  };

  /**
   * Move the visual focus with an arrow key. With inline completion, the text follows, as the
   * APG’s example does, while the options are still filtered by what the user has typed.
   * @param {string} key Arrow key.
   */
  const moveVisualFocus = (key) => {
    forwardKey(key);

    const optionLabel = activeDescendant
      ? document.getElementById(activeDescendant)?.getAttribute('data-label')
      : undefined;

    if (inlineCompletion && typeof optionLabel === 'string' && optionLabel !== text) {
      fillText(optionLabel, optionLabel.length);
      dispatchTextChange();
    }
  };

  /**
   * Handle the keys on the text field of the editable combobox, following the APG’s Editable
   * Combobox With List Autocomplete. This runs in the capture phase, before the popup handler on
   * the field opens the dropdown without moving the visual focus into it.
   * @param {KeyboardEvent} event The `keydown` event.
   * @see https://www.w3.org/WAI/ARIA/apg/patterns/combobox/#keyboardinteraction
   */
  const onEditableKeyDown = (event) => {
    const { key, altKey, ctrlKey, metaKey, shiftKey, target } = event;
    // Safari fires the `keydown` of the Enter key that commits a conversion once the composition is
    // over, and only its `keyCode` tells that it belongs to the input method editor
    const isComposing = event.isComposing || event.keyCode === 229;

    if (
      !editable ||
      disabled ||
      readonly ||
      isComposing ||
      target !== inputElement ||
      ctrlKey ||
      metaKey ||
      shiftKey
    ) {
      return;
    }

    const { action, consume } = getEditableKeyAction({
      key,
      altKey,
      expanded: isPopupOpen,
      hasVisualFocus: !!activeDescendant,
      hasOptions: hasOptionsToShow,
    });

    if (consume) {
      event.preventDefault();
      event.stopPropagation();
    }

    // The user has taken over the visual focus
    if (action) {
      awaitingHighlight = false;
    }

    switch (action) {
      case 'expand':
        isPopupOpen = true;
        break;
      case 'collapse':
        closeDropdown();
        break;
      case 'move':
        moveVisualFocus(key);
        break;
      case 'expand-and-move':
        /**
         * Move the visual focus onto the first or last option once the options are rendered.
         * @returns {void}
         */
        pendingAction = () => moveVisualFocus(key);
        isPopupOpen = true;
        break;
      case 'leave':
        if (pickOnLeave) {
          pickHighlighted();
        }

        // The listbox in the dropdown is a tab stop, so put it out of reach right away, or it
        // would take the focus while the dropdown closes. The content is mounted a moment after
        // the dropdown is expanded; there is nothing to take the focus before that.
        /* v8 ignore else */
        if (popupContent) {
          popupContent.inert = true;
        }

        closeDropdown();
        break;
      case 'dismiss':
        closeDropdown();
        // The completion stays, and is taken as typed
        takeTextAsTyped();
        break;
      case 'pick':
        forwardKey(key);
        break;
      case 'close':
        closeDropdown();
        break;
      case 'caret':
        clearActiveDescendant();
        takeTextAsTyped();
        break;
      default:
    }
  };

  /**
   * Expand or collapse the dropdown from the expand button, or from a click on the text field of
   * the editable combobox, as the APG’s example does. The editable combobox leaves it collapsed
   * while there is nothing to show for the text, and keeps it collapsed once the user has done so,
   * rather than expanding it again as results arrive.
   * @see https://www.w3.org/WAI/ARIA/apg/patterns/combobox/examples/combobox-autocomplete-list/
   */
  const togglePopup = () => {
    if (disabled || readonly) {
      return;
    }

    if (isPopupOpen) {
      closeDropdown();
    } else if (!editable || hasOptionsToShow) {
      isPopupOpen = true;
    }
  };

  /**
   * Close the dropdown of the editable combobox once the focus leaves both the combobox and the
   * dropdown. The dropdown is a non-modal dialog then, which a click outside doesn’t dismiss.
   * @param {FocusEvent} event The `focusout` event.
   */
  const onFocusOut = ({ currentTarget, relatedTarget }) => {
    const wrapper = /** @type {HTMLElement} */ (currentTarget);
    const target = /** @type {Node | null} */ (relatedTarget);

    if (target && (wrapper.contains(target) || popupContent?.contains(target))) {
      return;
    }

    // There is no target when the user switches to another window, or the combobox is removed
    if (pickOnLeave && target) {
      pickHighlighted();
    }

    focused = false;

    // The non-editable combobox has no auto-opening to stop, and its dropdown is dismissed as usual
    if (editable) {
      closeDropdown();
    }
  };

  /**
   * Make the selected option the starting point of the expanded dropdown: scroll it into view, and
   * mark it as the focused member so the arrow keys carry on from there. A long option list is
   * scrollable, and the dropdown would otherwise open at the top with the current selection nowhere
   * to be seen — and the first arrow key would jump back up to the first option.
   */
  const revealSelectedOption = () => {
    const listbox = getListbox();

    const option = /** @type {HTMLElement | null | undefined} */ (
      listbox?.querySelector('[role="option"][aria-selected="true"]')
    );

    if (!listbox || !option) {
      return;
    }

    // `<Group>` tracks the focused member with this class, and moves it on from there
    setFocusedMember(listbox, option);

    option.scrollIntoView(true);
  };

  /**
   * Get the labels of the enabled options, to complete the text with. The options are taken in the
   * order they are shown while they are rendered. Otherwise, the registry has them in the order
   * they were added, which is the same unless the options have changed since.
   * @returns {string[]} Labels.
   */
  const getCompletionLabels = () => {
    const rendered = /** @type {HTMLElement[]} */ ([
      ...requireListbox().querySelectorAll('[role="option"]'),
    ]);

    return rendered.length
      ? rendered
          .filter((option) => option.getAttribute('aria-disabled') !== 'true')
          .map((option) => /** @type {string} */ (option.getAttribute('data-label')))
      : registry.entries.filter((entry) => !entry.disabled).map((entry) => entry.label);
  };

  /**
   * Update the {@link value} as the user types in the editable combobox. The text is a free-form
   * value, so the `Change` event carries the text itself rather than an option. With inline
   * completion, a character typed at the end of the text completes it with the first option whose
   * label starts with it, and selects the completed part, so the next character replaces it, and
   * Backspace or Delete takes it away. Enter picks the option, while leaving the field keeps its
   * label as the text.
   * @param {Event} event The `input` event.
   */
  const onTextInput = (event) => {
    const { target, inputType } = /** @type {InputEvent & { target: HTMLInputElement }} */ (event);
    const typedValue = target.value;

    const completion =
      inlineCompletion &&
      canCompleteInline({ inputType, text: typedValue, caret: target.selectionStart })
        ? findCompletion(getCompletionLabels(), typedValue)
        : undefined;

    value = typedValue;
    ownText = typedValue;
    typedText = typedValue;
    typed = true;
    autoOpen = !!value;
    awaitingHighlight = !!value;
    clearActiveDescendant();
    pendingAction = undefined;

    if (completion) {
      // The completed option gets the visual focus, whether or not it’s the first one
      awaitingHighlight = false;
      fillText(completion, typedValue.length);

      /**
       * Check if the given option is the one the text has been completed with.
       * @param {HTMLElement} option Option.
       * @returns {boolean} Result.
       */
      const isCompletion = ({ dataset }) => dataset.label === completion;

      if (!highlightOption(isCompletion)) {
        /**
         * Give the visual focus to the completed option once the options are rendered.
         */
        pendingAction = () => {
          highlightOption(isCompletion);
        };
      }
    }

    // The dropdown follows the text from here; see the effect below. Once the text is cleared,
    // it’s put away until the user types again.
    if (!value) {
      isPopupOpen = false;
    }

    restProps.oninput?.(event);
    dispatchTextChange();
  };

  // Tell the consumer whether Enter picks an option
  $effect(() => {
    highlighted = editable && isPopupOpen && !!activeDescendant;
  });

  // Let the options know whether they should render themselves
  $effect(() => {
    registry.expanded = isPopupOpen;
  });

  // Reveal the selected option once the dropdown is expanded. The options are rendered and moved
  // into the popup by the effects around this one, and the popup is then measured against the space
  // below the anchor to get its height, so there is nothing to scroll until all of that has
  // settled. The popup moves focus onto its first tab stop 100ms in, which scrolls that element
  // into view in turn, so this has to come after it rather than be undone by it.
  $effect(() => {
    if (!isPopupOpen) {
      return undefined;
    }

    // The text field of the editable combobox keeps the visual focus on opening, unless an arrow
    // key opened the dropdown, or the text has been completed: see `pendingAction`
    const timer = globalThis.setTimeout(() => {
      if (!editable) {
        revealSelectedOption();
      } else {
        pendingAction?.();
      }

      pendingAction = undefined;
    }, 150);

    return () => {
      globalThis.clearTimeout(timer);
      pendingAction = undefined;
      // The options are unmounted along with the popup, so the listbox is about to be pointing at
      // an element that no longer exists
      untrack(() => {
        clearActiveDescendant();
        // The arrow keys move the selection along with the visual focus, which only a pick commits
        registry.selectOnly(value);
      });
    };
  });

  // Stop filtering the options by what was typed, and expanding the dropdown as options arrive,
  // once the consumer changes the text, e.g. clears it
  $effect(() => {
    if (text !== ownText) {
      untrack(() => {
        typed = false;
        autoOpen = false;
      });
    }
  });

  // Open the dropdown of the editable combobox as the user types, once there are options to show
  // for the text, such as the results of a remote search that arrive later, and close it whenever
  // there are none
  $effect(() => {
    if (!editable || !autoOpen || !focused || disabled || readonly) {
      return;
    }

    const show = hasOptionsToShow;

    untrack(() => {
      if (isPopupOpen !== show) {
        isPopupOpen = show;
      }
    });
  });

  // Give the visual focus to the first option after the user has typed, once there are options for
  // the text. They are rendered and moved into the popup by the time the effects have settled
  $effect(() => {
    if (!awaitingHighlight || !autoHighlight || !isPopupOpen || !registry.count) {
      return;
    }

    tick().then(() => {
      // The user may have typed on, pressed another key or left in the meantime
      if (!awaitingHighlight || !autoHighlight || !isPopupOpen) {
        return;
      }

      const terms = getSearchTerms(filterTerms);

      // The listbox may not have filtered options that have just been rendered yet, so match them
      // against the text here as well
      awaitingHighlight = !highlightOption(({ dataset: { searchValue = '' } }) =>
        matchesSearchTerms(normalize(searchValue), terms),
      );
    });
  });

  // Take the visual focus off an option that is gone, such as a result of an earlier search, so
  // Enter isn’t taken to pick nothing. While the user is typing, the first of the new options gets
  // it
  $effect(() => {
    void registry.entries;

    tick().then(() => {
      if (
        editable &&
        activeDescendant &&
        !getListbox()?.querySelector(`#${CSS.escape(activeDescendant)}`)
      ) {
        clearActiveDescendant();
        awaitingHighlight = typed;
      }
    });
  });

  // Move the options into the popup while it’s expanded, and back out before it’s unmounted. Only
  // the wrapper is moved, never its children, so Svelte keeps full ownership of the subtree.
  $effect(() => {
    // The host is bound before any effect runs
    /* v8 ignore next */
    if (!optionHost) {
      return;
    }

    const parent = isPopupOpen ? listboxSlot : idleHost;

    if (parent && optionHost.parentElement !== parent) {
      parent.append(optionHost);
    }
  });

  // Derive the initial value from the `<Option>` that is marked as selected in the markup. This has
  // to be a one-off read rather than an effect on `registry.selectedEntry`: where the markup marks
  // nothing as selected, the first entry to become selected is the one the user picks, and
  // reporting that here would raise a second `Change` for a single choice. The options register
  // during their own initialization, so they are all present by the time this runs.
  onMount(() => {
    const entry = registry.selectedEntry;

    if (!entry) {
      return;
    }

    value = entry.value;

    // There is no element to report while the dropdown has never been expanded
    dispatchEntryChange(entry);
  });

  // Mark the option matching the value as selected. A value that matches no option, including
  // `undefined`, deselects every option, so the previous option doesn’t stay selected.
  $effect(() => {
    registry.selectOnly(value);
  });
</script>

<!--
  `aria-controls` is deliberately absent from the `role="combobox"` element below: the popup is
  only in the DOM tree while it’s expanded, and a reference to a missing element is worse than no
  reference at all. The popup service adds it on open and removes it on close.
-->
<div
  role="none"
  class="sui combobox {className}"
  class:editable
  class:readonly
  class:has-label-above={!!labelAbove}
  {hidden}
  onfocusin={() => {
    focused = true;
  }}
  onfocusout={onFocusOut}
  onkeydowncapture={onEditableKeyDown}
  onclick={(event) => {
    if (editable && event.target === inputElement) {
      togglePopup();
    }
  }}
>
  {#if labelAbove}
    <!-- A non-editable combobox is a `<div>`, which a label can’t point to -->
    <LabelAbove
      label={labelAbove}
      for={editable ? comboboxId : undefined}
      getTarget={editable ? undefined : () => comboboxElement}
    />
  {/if}
  {#if !editable}
    <div
      bind:this={comboboxElement}
      {...restProps}
      role="combobox"
      id={comboboxId}
      class:selected={value !== undefined}
      tabindex={disabled ? -1 : 0}
      aria-expanded={isPopupOpen}
      {...getWidgetStateAttrs({ hidden, disabled, readonly, required, invalid })}
      aria-haspopup="listbox"
      aria-label={accessibleName}
      onkeydown={onComboboxKeyDown}
    >
      <div role="none" class="label">
        <TruncatedText>
          {value !== undefined ? label : _('_sui.combobox.select_an_option')}
        </TruncatedText>
      </div>
    </div>
  {:else}
    <!--
      The text is set by `onTextInput()`, which may complete it. The value is bound rather than
      passed as a prop, which would let the field hold on to what was typed when the completed text
      stays the same.
    -->
    <TextInput
      {...restProps}
      dir={restProps.dir ?? 'auto'}
      bind:element={inputElement}
      role="combobox"
      id={comboboxId}
      bind:value={() => text, () => {}}
      {hidden}
      {disabled}
      {readonly}
      {required}
      {invalid}
      aria-expanded={isPopupOpen}
      aria-haspopup="listbox"
      aria-autocomplete={autocompleteMode}
      aria-activedescendant={isPopupOpen ? activeDescendant : undefined}
      autocomplete="off"
      ariaLabel={accessibleName}
      oninput={onTextInput}
    />
  {/if}
  <Button
    variant="ghost"
    iconic
    {hidden}
    {disabled}
    tabindex="-1"
    aria-label={isPopupOpen ? _('_sui.collapse') : _('_sui.expand')}
    aria-controls={isPopupOpen ? `${id}-popup` : undefined}
    aria-expanded={isPopupOpen}
    onclick={(event) => {
      event.preventDefault();
      event.stopPropagation();

      togglePopup();
      // The text field keeps the focus, so the user can go on typing or use the arrow keys
      inputElement?.focus();
    }}
  >
    {#snippet startIcon()}
      {#if chevronIcon}
        {@render chevronIcon()}
      {:else}
        <Icon name="expand_more" />
      {/if}
    {/snippet}
  </Button>
</div>
<!--
  The `<Option>`s have to stay instantiated while the dropdown is collapsed, so that the registry
  above can resolve the current label. They render no DOM of their own in that state, so this host
  is empty apart from any other markup the consumer interleaved, such as a `<Divider>`. It’s moved
  into the popup when the dropdown expands, which keeps a single set of component instances and lets
  Svelte own the rendering order.
-->
<div bind:this={idleHost} role="none" class="idle-host" hidden>
  <div bind:this={optionHost} role="none" class="option-host">
    <Listbox
      id="{id}-listbox"
      class="in-combobox"
      ariaLabel={accessibleName}
      searchTerms={filterTerms}
      onclick={(event) => {
        if (/** @type {HTMLElement} */ (event.target).matches('[role="option"]')) {
          _onSelect(/** @type {HTMLButtonElement} */ (event.target));
        }
      }}
      onFilter={(event) => {
        matchedOptions = /** @type {CustomEvent} */ (event).detail.matched;
      }}
    >
      {@render children?.()}
    </Listbox>
  </div>
</div>
<Popup
  bind:content={popupContent}
  id="{id}-popup"
  class="combobox"
  {anchor}
  {position}
  touchOptimized={!editable}
  keepFocus={editable}
  bind:open={isPopupOpen}
  onOpen={() => {
    // Tab makes the content inert as the dropdown closes. The content is kept when the dropdown is
    // opened again before the closing transition is over, so it has to be made usable again.
    /** @type {HTMLElement} */ (popupContent).inert = false;
    showFilter = !editable && filterThreshold !== -1 && registry.count > filterThreshold;
    searchTerms = showFilter ? pendingSearchTerms : '';
    pendingSearchTerms = '';
  }}
>
  <div role="none" class="combobox-inner">
    {#if showFilter}
      <SearchBar
        flex
        aria-label={_('_sui.combobox.filter_options')}
        aria-controls="{id}-listbox"
        bind:value={searchTerms}
        onkeydown={(event) => {
          if (['ArrowUp', 'ArrowDown', 'Enter'].includes(event.key)) {
            event.preventDefault();
            popupContent
              ?.querySelector('.sui.listbox')
              ?.dispatchEvent(new KeyboardEvent('keydown', event));
          }
        }}
      />
    {/if}
    <div bind:this={listboxSlot} role="none" class="listbox-slot"></div>
    {#if !hasMatchingOptions}
      <div role="status" class="no-options">
        {_('_sui.combobox.no_matching_options')}
      </div>
    {/if}
  </div>
</Popup>

<style lang="scss">
  // Transparent wrappers, so the `<Listbox>` stays a direct flex child of `.combobox-inner` once
  // it’s moved into the popup
  :is(.option-host, .listbox-slot) {
    display: contents;
  }

  .combobox {
    // Keep the stacking of the text field and the expand button over it to the combobox itself
    isolation: isolate;
    margin: var(--sui-focus-ring-width);
    display: flex;
    align-items: center;
    position: relative;
    min-width: var(--sui-combobox-min-width, calc(var(--sui-option-height) * 5));

    // The non-editable combobox itself is the anchor, so clicks go through the button to it. A
    // read-only combobox can’t be expanded, so the button gives no feedback either.
    &:is(:not(.editable), .readonly) > :global(button) {
      pointer-events: none;
    }

    // The label takes a line of its own, above the field
    &.has-label-above {
      flex-wrap: wrap;

      // The button sits on the field rather than at the top of the wrapper
      & > :global(button) {
        inset-block: auto 0;
      }
    }

    div[role='combobox'] {
      display: flex;
      align-items: center;
      border-width: 1px;
      border-color: var(--sui-control-border-color);
      border-radius: var(--sui-textbox-border-radius);
      padding-block: 0;
      padding-inline-start: calc(var(--sui-textbox-height) / 4);
      padding-inline-end: var(--sui-textbox-height);
      width: 100%;
      height: var(--sui-textbox-height);
      color: var(--sui-control-foreground-color);
      background-color: var(--sui-disabled-background-color);
      font-family: var(--sui-control-font-family);
      font-size: var(--sui-control-font-size);
      line-height: var(--sui-control-line-height);
      -webkit-user-select: none;
      user-select: none;
      cursor: pointer;
      transition: all 200ms;

      &:not(.selected) {
        font-style: italic;
      }

      &:is(:hover, :focus) {
        background-color: var(--sui-hover-background-color);
      }

      // Pointing at or clicking a read-only combobox gives no feedback, as it can’t be opened. The
      // keyboard focus keeps its highlight.
      &[aria-readonly='true'] {
        cursor: default;

        &:is(:hover, :focus):not(:focus-visible) {
          background-color: var(--sui-disabled-background-color);
        }
      }

      &[aria-invalid='true'] {
        border-color: var(--sui-error-border-color);
      }

      .label {
        width: 100%;
      }
    }

    :global {
      .icon {
        font-size: var(--sui-font-size-xx-large);
        opacity: 0.5;
      }

      & > button {
        position: absolute;
        inset-block-start: 0;
        inset-inline-end: 0;
        // Above the text field, which a focus raises to `2`, so the button stays visible
        z-index: 3;
        margin: 0 !important;
        border-start-start-radius: 0;
        border-end-start-radius: 0;
        background-color: transparent !important;
      }

      .text-input {
        margin: 0 !important;
        width: 100% !important;
      }

      input {
        padding-block: 0;
        padding-inline: 8px 32px;
        width: 0; // = auto
      }
    }
  }

  .combobox-inner {
    // Fill the popup, so the option list below is the part that gives way once the popup runs out
    // of room. `overflow: hidden` is what lets this shrink past the height of its own contents.
    flex: auto;
    display: flex;
    flex-direction: column;
    overflow: hidden;

    :global {
      .sui.search-bar {
        flex: none;
        margin-bottom: calc(8px - var(--sui-focus-ring-width));
      }

      .sui.listbox {
        flex: auto;
        overflow-y: auto;
      }
    }

    .no-options {
      flex: none;
      display: flex;
      align-items: center;
      padding: var(--sui-option-padding);
      height: var(--sui-option-height);
      color: var(--sui-tertiary-foreground-color);
    }
  }
</style>
