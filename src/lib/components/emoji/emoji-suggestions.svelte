<!--
  @component
  The dropdown shown while an emoji shortcode is being typed, along with the state behind it. This
  knows nothing about where the text is being typed; a host component detects the shortcode, feeds
  it in with {@link update} and applies the chosen emoji through the `onSelect` callback.

  The list is rendered in the top layer with the Popover API, so it’s never clipped by whatever
  contains the field, and it never takes the focus, so the user can keep typing to narrow down the
  suggestions.
  @see https://developer.mozilla.org/en-US/docs/Web/API/Popover_API
-->
<script>
  import { _, isRTL } from '@sveltia/i18n';
  import { onMount, untrack } from 'svelte';
  import { isEmojiListLoaded, loadEmojiList, searchEmojis } from './emoji.js';
  import { getSuggestionListPosition } from './position.js';

  /**
   * @import { EmojiAnchorRect, EmojiEntry, EmojiTrigger } from '#lib/typedefs.js';
   */

  /**
   * @typedef {object} Props
   * @property {(trigger: EmojiTrigger) => EmojiAnchorRect | undefined} getAnchorRect Get the
   * viewport-relative bounds of the shortcode being typed, which the dropdown is anchored to.
   * @property {(entry: EmojiEntry, trigger: EmojiTrigger) => void} onSelect Called with the emoji
   * the user picked and the shortcode it should replace.
   * @property {HTMLElement} [ariaOwner] The element holding the caret, which is labelled with the
   * highlighted suggestion because the focus never moves to the dropdown.
   */

  /**
   * @type {Props}
   */
  let {
    /* eslint-disable prefer-const */
    getAnchorRect,
    onSelect,
    ariaOwner = undefined,
    /* eslint-enable prefer-const */
  } = $props();

  /**
   * How many suggestions are visible at once. The rest are reached by scrolling.
   */
  const VISIBLE_ROWS = 5;
  /**
   * Height to assume until a row has been measured, so the first open is positioned sensibly.
   */
  const FALLBACK_MAX_HEIGHT = 180;

  const listId = $props.id();

  /**
   * The shortcode currently being typed, if any.
   * @type {EmojiTrigger | undefined}
   */
  let trigger = $state();
  /**
   * Emojis matching the {@link trigger}’s query.
   * @type {EmojiEntry[]}
   */
  let candidates = $state([]);
  /**
   * Index of the highlighted candidate.
   * @type {number}
   */
  let selectedIndex = $state(0);
  /**
   * Viewport-relative bounds of the shortcode being typed.
   * @type {EmojiAnchorRect | undefined}
   */
  let anchorRect = $state();
  /**
   * A reference to the dropdown element, which is only mounted while suggestions are shown.
   * @type {HTMLElement | undefined}
   */
  let listElement = $state();
  /**
   * Identifier of the shortcode the user has dismissed with the Escape key, so the suggestions
   * don’t come back while they keep typing it.
   * @type {string | undefined}
   */
  let dismissedShortcodeId = $state();
  /**
   * Identifier of the shortcode the emoji data couldn’t be loaded for, so typing more of it doesn’t
   * send another request. The next shortcode tries again.
   * @type {string | undefined}
   */
  let loadFailedShortcodeId;

  const open = $derived(!!trigger && !!candidates.length);

  /**
   * Height of one suggestion, measured rather than assumed so the dropdown still shows exactly
   * {@link VISIBLE_ROWS} of them whatever the theme makes a row.
   * @type {number}
   */
  let rowHeight = $state(0);
  /**
   * The dropdown’s own vertical padding and border, which sit outside the rows. `box-sizing` is
   * `border-box`, so `max-height` has to cover them for the rows to get their full share.
   * @type {number}
   */
  let listChrome = $state(0);

  const listMaxHeight = $derived(
    rowHeight ? rowHeight * VISIBLE_ROWS + listChrome : FALLBACK_MAX_HEIGHT,
  );

  /**
   * Position of the dropdown, flipped above the caret and clamped to the viewport as needed.
   */
  const position = $derived(
    anchorRect
      ? getSuggestionListPosition({
          anchorRect,
          listMaxHeight,
          viewport: { width: window.innerWidth, height: window.innerHeight },
          rtl: isRTL(),
        })
      : undefined,
  );

  /**
   * Whether any suggestions are currently shown.
   * @returns {boolean} Result.
   */
  export const isOpen = () => open;

  /**
   * Close the list and forget the current shortcode.
   * @param {boolean} [dismissed] Whether the user has dismissed the list, in which case it stays
   * closed until they move on to another shortcode.
   */
  export const close = (dismissed = false) => {
    // The state is reset within `untrack()`, because a host closes the list when its field loses
    // the focus, and the browser fires that `blur` synchronously while it removes the field from
    // the DOM — which is to say, in the middle of Svelte rendering the block the field lives in,
    // where a plain assignment would be reported as an unsafe mutation. The same goes for a host
    // closing the list from an effect teardown. Not tracking the reads is what’s wanted anyway:
    // whatever happens to be rendering has no business depending on this state.
    untrack(() => {
      dismissedShortcodeId = dismissed && trigger ? trigger.id : undefined;
      trigger = undefined;
      candidates = [];
      selectedIndex = 0;
      anchorRect = undefined;
    });
  };

  /**
   * Handle the Escape key, which dismisses the shortcode being typed: the open list closes, and one
   * still waiting for the emoji data doesn’t open once it’s there. Both hosts call this, the text
   * fields through {@link handleKeyDown} and the rich text editor from its own Escape command.
   * @returns {boolean} `true` if the open list took the key, in which case the field should ignore
   * it. A list still waiting for the data isn’t open yet, so the field still gets the key then.
   */
  export const handleEscape = () => {
    if (open) {
      close(true);

      return true;
    }

    if (trigger && !isEmojiListLoaded()) {
      close(true);
    }

    return false;
  };

  /**
   * Feed the shortcode being typed into the list, or nothing to close it.
   * @param {EmojiTrigger} [newTrigger] Shortcode state.
   */
  export const update = (newTrigger) => {
    if (!newTrigger) {
      if (trigger || dismissedShortcodeId) {
        close();
      }

      return;
    }

    // The user has dismissed this very shortcode with the Escape key
    if (dismissedShortcodeId === newTrigger.id) {
      return;
    }

    const { id, query } = newTrigger;

    dismissedShortcodeId = undefined;
    anchorRect = getAnchorRect(newTrigger);

    // The caret may have moved without the query changing, e.g. with an undo; keep the existing
    // suggestions in that case, so the highlighted item doesn’t jump back to the top
    if (trigger?.id === id && trigger.query === query) {
      trigger = newTrigger;

      return;
    }

    trigger = newTrigger;
    candidates = searchEmojis(query);
    selectedIndex = 0;

    if (!isEmojiListLoaded() && loadFailedShortcodeId !== id) {
      // The data is fetched the first time a shortcode is typed. Search again once it’s there, for
      // whatever shortcode is being typed by then, unless the user has moved on
      loadEmojiList().then(
        () => {
          if (trigger && !candidates.length) {
            candidates = searchEmojis(trigger.query);
            selectedIndex = 0;
          }
        },
        () => {
          // No suggestions without the data, e.g. offline
          loadFailedShortcodeId = id;
        },
      );
    }
  };

  /**
   * Move the highlight by the given amount, wrapping around at both ends.
   * @param {number} delta Number of items to move.
   */
  export const moveSelection = (delta) => {
    const { length } = candidates;

    if (length) {
      selectedIndex = (selectedIndex + delta + length) % length;
    }
  };

  /**
   * Apply the highlighted suggestion and close the list.
   */
  export const selectHighlighted = () => {
    const entry = candidates[selectedIndex];

    if (entry && trigger) {
      onSelect(entry, trigger);
    }

    close();
  };

  /**
   * Handle a `keydown` event on the field the list is attached to.
   * @param {KeyboardEvent} event `keydown` event.
   * @returns {boolean} `true` if the list consumed the event, in which case the field should
   * ignore it.
   */
  export const handleKeyDown = (event) => {
    const { key, altKey, ctrlKey, metaKey, shiftKey } = event;

    if (altKey || ctrlKey || metaKey) {
      return false;
    }

    if (key === 'Escape') {
      if (!handleEscape()) {
        return false;
      }
    } else if (!open) {
      return false;
    } else if (key === 'ArrowDown' || key === 'ArrowUp') {
      moveSelection(key === 'ArrowDown' ? 1 : -1);
    } else if ((key === 'Enter' || key === 'Tab') && !shiftKey) {
      selectHighlighted();
    } else {
      return false;
    }

    event.preventDefault();

    return true;
  };

  // Move the dropdown to the top layer, so it’s not clipped by anything around the field, then
  // measure a row. The measurement has to happen after the popover is shown, because until then the
  // element isn’t rendered at all and everything measures zero. A row’s height comes from the
  // theme’s control height plus its padding, so it’s read back rather than assumed.
  $effect(() => {
    void candidates;

    if (!listElement) {
      return;
    }

    if (!listElement.matches(':popover-open')) {
      listElement.showPopover?.();
    }

    const row = listElement.querySelector('.option');

    // The list is only mounted while there are candidates, so there is always a row
    /* v8 ignore else */
    if (row) {
      const { paddingTop, paddingBottom, borderTopWidth, borderBottomWidth } =
        getComputedStyle(listElement);

      rowHeight = row.getBoundingClientRect().height;
      listChrome =
        Number.parseFloat(paddingTop) +
        Number.parseFloat(paddingBottom) +
        Number.parseFloat(borderTopWidth) +
        Number.parseFloat(borderBottomWidth);
    }
  });

  // Advertise that typing here can bring up predictions, for as long as the autocomplete is
  // attached. `aria-autocomplete` applies to a textbox as much as to a combobox, so the field keeps
  // whatever role it already had rather than being relabelled — a rich text editor is not a
  // combobox, and neither is a comment field. `list` says the predictions appear in a popup rather
  // than being completed inline.
  // @see https://w3c.github.io/aria/#aria-autocomplete
  $effect(() => {
    if (!ariaOwner) {
      return undefined;
    }

    const owner = ariaOwner;

    owner.setAttribute('aria-autocomplete', 'list');
    owner.setAttribute('aria-haspopup', 'listbox');

    return () => {
      owner.removeAttribute('aria-autocomplete');
      owner.removeAttribute('aria-haspopup');
    };
  });

  // Point at the highlighted suggestion, given the focus stays in the field. The list is only in
  // the DOM while open, so it can only be referenced while it is. There is deliberately no
  // `aria-expanded`, which a textbox doesn’t support; the active descendant appearing and
  // disappearing is what conveys the list opening and closing.
  $effect(() => {
    if (!ariaOwner) {
      return undefined;
    }

    const owner = ariaOwner;

    if (open) {
      owner.setAttribute('aria-controls', listId);
      owner.setAttribute('aria-activedescendant', `${listId}-option-${selectedIndex}`);
    } else {
      owner.removeAttribute('aria-controls');
      owner.removeAttribute('aria-activedescendant');
    }

    return () => {
      owner.removeAttribute('aria-controls');
      owner.removeAttribute('aria-activedescendant');
    };
  });

  // Keep the highlighted suggestion visible while the user arrows through a long list. The scroll
  // has to be instant: an inherited `scroll-behavior: smooth` otherwise animates it, and the
  // animation never lands while the list is in the top layer, leaving the highlight off screen.
  $effect(() => {
    void selectedIndex;

    listElement
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  });

  onMount(() => {
    /**
     * Follow the caret when the page or an ancestor is scrolled or the window is resized.
     */
    const reposition = () => {
      if (trigger) {
        anchorRect = getAnchorRect(trigger);
      }
    };

    /**
     * Dismiss the list when the user presses somewhere else on the page.
     *
     * The popover is `manual` rather than `auto`, so the platform’s own light dismiss is off: an
     * `auto` popover also closes itself on Escape, which would fight the Escape handling here, and
     * it would close on a press inside the field the list belongs to, where the caret moving is
     * what should decide. This covers the one behavior worth borrowing.
     * @param {PointerEvent} event `pointerdown` event.
     */
    const onPointerDown = ({ target }) => {
      const node = /** @type {Node} */ (target);

      // A press on the list is a choice, not a dismissal, and this runs before the option’s own
      // handler; a press in the field is left to the caret to sort out
      if (!open || listElement?.contains(node) || ariaOwner?.contains(node)) {
        return;
      }

      close();
    };

    window.addEventListener('scroll', reposition, { capture: true, passive: true });
    window.addEventListener('resize', reposition, { passive: true });
    document.addEventListener('pointerdown', onPointerDown, { capture: true });

    return () => {
      window.removeEventListener('scroll', reposition, { capture: true });
      window.removeEventListener('resize', reposition);
      document.removeEventListener('pointerdown', onPointerDown, { capture: true });
    };
  });
</script>

{#if open && position}
  <div
    bind:this={listElement}
    id={listId}
    role="listbox"
    class="sui emoji-suggestions"
    aria-label={_('_sui.emoji_suggestions')}
    popover="manual"
    style:top={position.top}
    style:bottom={position.bottom}
    style:left={position.left}
    style:max-height={position.maxHeight}
  >
    {#each candidates as entry, index (entry.emoji)}
      <div
        id={`${listId}-option-${index}`}
        role="option"
        class="option"
        tabindex="-1"
        aria-selected={index === selectedIndex}
        onmouseenter={() => {
          selectedIndex = index;
        }}
        onmousedown={(event) => {
          // Keep the focus and the caret where they are, so the shortcode can be replaced
          event.preventDefault();
          selectedIndex = index;
          selectHighlighted();
        }}
      >
        <span role="none" class="emoji">{entry.emoji}</span>
        <span role="none" class="name">{`:${entry.name}:`}</span>
      </div>
    {/each}
  </div>
{/if}

<style lang="scss">
  @use '../../styles/mixins';

  .emoji-suggestions {
    position: fixed;
    inset: auto;
    z-index: 1000;
    display: flex;
    flex-direction: column;
    overflow-y: auto;
    margin: 0;
    padding: var(--sui-listbox-padding, 4px);
    width: 280px;
    font-family: var(--sui-control-font-family);
    font-size: var(--sui-control-font-size);
    line-height: var(--sui-control-line-height);
    -webkit-user-select: none;
    user-select: none;

    @include mixins.popup-border;
    @include mixins.popup-surface;
  }

  .option {
    flex: none;
    display: flex;
    align-items: center;
    gap: 8px;
    border-radius: var(--sui-option-border-radius);
    padding: var(--sui-option-padding);
    min-height: var(--sui-option-height);
    cursor: default;

    &[aria-selected='true'] {
      color: var(--sui-highlight-foreground-color);
      background-color: var(--sui-hover-background-color);
    }

    .emoji {
      flex: none;
      width: 1.5em;
      font-size: var(--sui-font-size-large);
      text-align: center;
    }

    .name {
      flex: auto;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
  }
</style>
