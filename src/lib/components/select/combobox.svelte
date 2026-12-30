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
  import { onMount, untrack } from 'svelte';
  import { getAccessibleName, getWidgetStateAttrs } from '../../services/label.js';
  import { createOptionRegistry } from '../../services/select.svelte.js';
  import { getSelectedItemDetail } from '../../services/value.js';
  import Button from '../button/button.svelte';
  import Icon from '../icon/icon.svelte';
  import Listbox from '../listbox/listbox.svelte';
  import { keepValue } from '../text-field/keep-value.svelte.js';
  import SearchBar from '../text-field/search-bar.svelte';
  import TextInput from '../text-field/text-input.svelte';
  import TruncatedText from '../typography/truncated-text.svelte';
  import LabelAbove from '../util/label-above.svelte';
  import Popup from '../util/popup.svelte';
  import { EditableCombobox } from './combobox-editable.svelte.js';
  import { SelectOnlyCombobox } from './combobox-select-only.svelte.js';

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
    value: passedValue,
    class: className,
    hidden = false,
    disabled = false,
    readonly = false,
    required = false,
    invalid = false,
    editable = true,
    variant = undefined,
    size = 'medium',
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

  const selected = keepValue({
    /* eslint-disable jsdoc/require-jsdoc */
    passed: () => passedValue,
    get: () => value,
    set: (newValue) => {
      value = newValue;
    },
    /* eslint-enable jsdoc/require-jsdoc */
  });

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
  /**
   * Number of options matching the current search terms, as last reported by the listbox.
   * @type {number}
   */
  let matchedOptions = $state(0);
  /**
   * How the editable combobox suggests options. A value other than the three of
   * `aria-autocomplete` that apply, such as the HTML `autocomplete` attribute’s `off`, is taken as
   * the default.
   * @type {'none' | 'list' | 'both'}
   */
  const autocompleteMode = $derived(
    autocomplete === 'none' || autocomplete === 'both' ? autocomplete : 'list',
  );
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
   * Label of the option matching the {@link value}. A value that matches no option, including
   * `undefined`, gives an empty label.
   */
  const label = $derived(registry.find(selected.current)?.label ?? '');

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
   * The `<Listbox>` rendered for this combobox. It’s reached through {@link optionHost}, which owns
   * it wherever the options currently live, rather than through the popup, which only holds it
   * while the dropdown is expanded.
   * @returns {HTMLElement | null | undefined} Listbox element.
   */
  const getListbox = () => optionHost?.querySelector('[role="listbox"]');

  /**
   * Raise a `Change` event for the text of the editable combobox, which is a free-form value, so
   * the event carries the text itself rather than an option.
   * @param {string} text Text.
   */
  const dispatchTextChange = (text) => {
    onChange?.(
      new CustomEvent('Change', {
        detail: {
          target: inputElement,
          type: 'string',
          name: undefined,
          label: text,
          value: selected.current,
        },
      }),
    );
  };

  /** Behavior of the editable combobox. */
  const editableMode = new EditableCombobox({
    /* eslint-disable jsdoc/require-jsdoc */
    get editable() {
      return editable;
    },
    get locked() {
      return disabled || readonly;
    },
    get autocomplete() {
      return autocompleteMode;
    },
    get autoHighlight() {
      return autoHighlight;
    },
    get pickOnLeave() {
      return pickOnLeave;
    },
    get value() {
      return selected.current;
    },
    set value(newValue) {
      selected.current = newValue;
    },
    get open() {
      return isPopupOpen;
    },
    set open(newValue) {
      isPopupOpen = newValue;
    },
    get input() {
      return inputElement;
    },
    get popupContent() {
      return popupContent;
    },
    get listbox() {
      return getListbox();
    },
    registry,
    onTextChange: dispatchTextChange,
    /* eslint-enable jsdoc/require-jsdoc */
  });

  /** Behavior of the non-editable combobox. */
  const selectOnlyMode = new SelectOnlyCombobox({
    /* eslint-disable jsdoc/require-jsdoc */
    get locked() {
      return disabled || readonly;
    },
    get selectOnTypeAhead() {
      return selectOnTypeAhead;
    },
    get filterThreshold() {
      return filterThreshold;
    },
    get value() {
      return selected.current;
    },
    get open() {
      return isPopupOpen;
    },
    set open(newValue) {
      isPopupOpen = newValue;
    },
    get listbox() {
      return getListbox();
    },
    registry,
    onPickEntry: (entry) => {
      selected.current = entry.value;
      dispatchEntryChange(entry);
    },
    /* eslint-enable jsdoc/require-jsdoc */
  });

  /**
   * Update the {@link value} whenever an option is selected.
   * @param {HTMLButtonElement} target Selected option.
   */
  const _onSelect = (target) => {
    const detail = getSelectedItemDetail(target);

    selected.current = detail.value;
    editableMode.onPick();
    onChange?.(new CustomEvent('Change', { detail }));
    onSelect?.(new CustomEvent('Select', { detail }));
  };

  /**
   * Terms the options are filtered by: what has been typed into the editable combobox, or into the
   * filter of the non-editable one.
   */
  const filterTerms = $derived(editable ? editableMode.filterTerms : selectOnlyMode.searchTerms);
  /**
   * Whether to keep the option list free of the “no matching options” notice. That notice is about
   * filtering, so it’s only meaningful once search terms have been entered — the listbox also
   * reports zero matches while the options are unrendered, which says nothing about the filter.
   * @type {boolean}
   */
  const hasMatchingOptions = $derived(!filterTerms.trim() || matchedOptions > 0);

  /**
   * Pick the option with the visual focus, if any, as Enter does. Use it when a control outside of
   * the editable combobox that leaves the focus on the text field submits its value.
   */
  export const pickHighlighted = () => {
    editableMode.pickHighlighted();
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
      editableMode.close();
    } else if (!editable || editableMode.hasOptionsToShow) {
      isPopupOpen = true;
    }
  };

  /**
   * Handle the text typed in the editable combobox.
   * @param {Event} event The `input` event.
   */
  const onTextInput = (event) => {
    editableMode.onInput(event);
    restProps.oninput?.(event);
    dispatchTextChange(editableMode.text);
  };

  // Tell the consumer whether Enter picks an option
  $effect(() => {
    highlighted = editableMode.highlighted;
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

    const timer = globalThis.setTimeout(() => {
      (editable ? editableMode : selectOnlyMode).onExpanded();
    }, 150);

    return () => {
      globalThis.clearTimeout(timer);
      untrack(() => {
        editableMode.onCollapsed();
        // The arrow keys move the selection along with the visual focus, which only a pick commits
        registry.selectOnly(selected.current);
      });
    };
  });

  editableMode.registerEffects();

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

    selected.current = entry.value;

    // There is no element to report while the dropdown has never been expanded
    dispatchEntryChange(entry);
  });

  // Mark the option matching the value as selected. A value that matches no option, including
  // `undefined`, deselects every option, so the previous option doesn’t stay selected.
  $effect(() => {
    registry.selectOnly(selected.current);
  });
</script>

<!--
  `aria-controls` is deliberately absent from the `role="combobox"` element below: the popup is
  only in the DOM tree while it’s expanded, and a reference to a missing element is worse than no
  reference at all. The popup service adds it on open and removes it on close.
-->
<div
  role="none"
  class={[
    'sui combobox',
    className,
    {
      editable,
      ghost: !editable && variant === 'ghost',
      small: !editable && size === 'small',
      readonly,
      'has-label-above': !!labelAbove,
    },
  ]}
  {hidden}
  onfocusin={() => {
    editableMode.focused = true;
  }}
  onfocusout={(event) => {
    editableMode.onFocusOut(event);
  }}
  onkeydowncapture={(event) => {
    editableMode.onKeyDown(event);
  }}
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
      class={[{ selected: selected.current !== undefined }]}
      tabindex={disabled ? -1 : 0}
      aria-expanded={isPopupOpen}
      {...getWidgetStateAttrs({ hidden, disabled, readonly, required, invalid })}
      aria-haspopup="listbox"
      aria-label={accessibleName}
      onkeydown={(event) => {
        selectOnlyMode.onKeyDown(event);
      }}
    >
      <div role="none" class="label">
        <TruncatedText>
          {selected.current !== undefined ? label : _('_sui.combobox.select_an_option')}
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
      bind:value={() => editableMode.text, () => {}}
      {hidden}
      {disabled}
      {readonly}
      {required}
      {invalid}
      aria-expanded={isPopupOpen}
      aria-haspopup="listbox"
      aria-autocomplete={autocompleteMode}
      aria-activedescendant={isPopupOpen ? editableMode.activeDescendant : undefined}
      autocomplete="off"
      ariaLabel={accessibleName}
      oninput={onTextInput}
    />
  {/if}
  <Button
    variant="ghost"
    size={editable ? 'medium' : size}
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

    if (!editable) {
      selectOnlyMode.onOpen();
    }
  }}
>
  <div role="none" class="combobox-inner">
    {#if !editable && selectOnlyMode.showFilter}
      <SearchBar
        flex
        aria-label={_('_sui.combobox.filter_options')}
        aria-controls="{id}-listbox"
        bind:value={selectOnlyMode.searchTerms}
        onkeydown={(event) => {
          selectOnlyMode.onFilterKeyDown(event);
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
      color: var(--sui-control-color);
      background-color: var(--sui-color-background-disabled);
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
        background-color: var(--sui-color-background-hover);
      }

      // Pointing at or clicking a read-only combobox gives no feedback, as it can’t be opened. The
      // keyboard focus keeps its highlight.
      &[aria-readonly='true'] {
        cursor: default;

        &:is(:hover, :focus):not(:focus-visible) {
          background-color: var(--sui-color-background-disabled);
        }
      }

      &[aria-invalid='true'] {
        border-color: var(--sui-color-error-border);
      }

      .label {
        width: 100%;
      }
    }

    &.ghost {
      min-width: var(--sui-combobox-min-width, 0);

      div[role='combobox'] {
        border-color: transparent;

        &:not(:hover, :focus),
        &[aria-readonly='true']:not(:focus-visible) {
          background-color: transparent;
        }

        &[aria-invalid='true'] {
          border-color: var(--sui-color-error-border);
        }
      }
    }

    &.small div[role='combobox'] {
      border-radius: var(--sui-control-sm-border-radius);
      padding-inline-start: calc(var(--sui-control-sm-height) / 4);
      padding-inline-end: var(--sui-control-sm-height);
      height: var(--sui-control-sm-height);
      font-size: var(--sui-font-size-sm);
    }

    :global {
      .icon {
        font-size: var(--sui-font-size-2xl);
        opacity: 0.5;
      }

      button.small .icon {
        font-size: var(--sui-font-size-lg);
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
      color: var(--sui-color-text-tertiary);
    }
  }
</style>
