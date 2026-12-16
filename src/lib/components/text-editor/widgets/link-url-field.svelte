<!--
  @component
  Internal: the URL field of the link dialog and the floating link editor. If the app suggests link
  destinations with the editor’s `getLinkSuggestions` function, it’s a combobox listing the ones
  matching what the user has typed, and picking one fills the field with its URL. Any other URL can
  still be entered.
  @see https://github.com/sveltia/sveltia-cms/issues/1242
-->
<script>
  import { _ } from '@sveltia/i18n';
  import { getContext } from 'svelte';
  import { getSearchTerms, matchesSearchTerms, normalize } from '../../../services/text.js';
  import Option from '../../listbox/option.svelte';
  import Combobox from '../../select/combobox.svelte';
  import TextInput from '../../text-field/text-input.svelte';
  import { isUsableLinkURL } from '../editing/link.js';

  /**
   * @import { LinkSuggestion, TextEditorStore } from '#lib/typedefs.js';
   */

  /**
   * @typedef {object} Props
   * @property {string} [value] URL.
   * @property {boolean} [submittable] Whether a link can be made from the field: it has a usable
   * URL, or a suggestion is highlighted, which {@link pickHighlighted} picks. Bind it to read the
   * state, for example to disable a submit button. Read-only.
   * @property {string} id The `id` attribute on the `<input>` element.
   * @property {(suggestion: LinkSuggestion) => void} [onSuggestionSelect] Function called when a
   * suggestion is picked.
   * @property {(event: KeyboardEvent) => void} [onkeydown] The `keydown` event handler. It’s not
   * called for a key that operates the list of suggestions, such as Enter picking one.
   */

  /** @type {Props} */
  let {
    /* eslint-disable prefer-const */
    value = $bindable(''),
    submittable = $bindable(false),
    id,
    onSuggestionSelect = undefined,
    onkeydown = undefined,
    /* eslint-enable prefer-const */
  } = $props();

  /** @type {TextEditorStore} */
  const editorStore = getContext('editorStore');

  /**
   * What the user has typed since the field was shown or a suggestion was picked, which the
   * suggestions are looked up with. The URL the field starts with is not a query: the list would
   * only have the page it already links to.
   */
  let query = $state('');
  /** @type {ReturnType<typeof Combobox> | undefined} */
  let combobox = $state();
  /** Whether a suggestion is highlighted, whose URL is about to replace the text. */
  let highlighted = $state(false);

  const { getLinkSuggestions } = $derived(editorStore.config);
  /**
   * Suggestions by a key that identifies each of them, so the highlighted one stays highlighted
   * when the list changes while it’s open. Two can have the same URL, but only with another name.
   */
  const suggestions = $derived(
    new Map(
      (getLinkSuggestions?.(query.trim()) ?? []).map((suggestion) => [
        `${suggestion.label}\n${suggestion.url}`,
        suggestion,
      ]),
    ),
  );
  const firstSuggestion = $derived(suggestions.values().next().value);

  /**
   * Whether the user is typing the title of the first suggestion, in which case Enter picks it
   * rather than linking to the title. A path, like `/about` or `../about`, a query or a fragment is
   * meant as a URL.
   */
  const isTypingTitle = $derived(
    !!query.trim() &&
      !!firstSuggestion &&
      !/^\s*(?:\/|\.{1,2}\/|[?#])/.test(query) &&
      matchesSearchTerms(normalize(firstSuggestion.label), getSearchTerms(query)),
  );

  /**
   * Fill the field with the URL of the highlighted suggestion, if any, as Enter does. Call it
   * before using the URL on a button that leaves the focus on the field. Otherwise, moving the
   * focus to the button does the same.
   */
  export const pickHighlighted = () => {
    combobox?.pickHighlighted();
  };

  // A title being typed can look like a URL with an unsafe scheme, e.g. `Guide: Getting Started`
  const canSubmit = $derived(highlighted || isUsableLinkURL(value));

  $effect(() => {
    submittable = canSubmit;
  });

  const commonProps = $derived({
    id,
    dir: /** @type {const} */ ('ltr'),
    invalid: !!value.trim() && !canSubmit,
    'aria-label': _('_sui.text_editor.url'),
    onkeydown,
  });
</script>

{#if getLinkSuggestions}
  <!-- The suggestions have been matched against the text already, so they are shown as they are -->
  <Combobox
    bind:this={combobox}
    {...commonProps}
    bind:value
    bind:highlighted
    class="link-url"
    autocomplete="none"
    autoHighlight={isTypingTitle}
    pickOnLeave
    oninput={(/** @type {Event} */ event) => {
      query = /** @type {HTMLInputElement} */ (event.target).value;
    }}
    onSelect={({ detail }) => {
      query = '';
      onSuggestionSelect?.({ label: detail.label, url: detail.value });
    }}
  >
    {#each suggestions as [key, { label, url }] (key)}
      <Option class="link-suggestion" {label} value={url}>
        <span role="none" class="url" dir="ltr">{url}</span>
      </Option>
    {/each}
  </Combobox>
{:else}
  <TextInput {...commonProps} bind:value flex />
{/if}

<style lang="scss">
  // The options are moved to the dropdown, outside of this component
  :global(.sui.option.link-suggestion) {
    // Keep a long title or URL from stretching the dropdown across the page, or past a small screen
    :global(.label),
    .url {
      max-width: 320px;
    }

    :global(.icon.check) {
      order: 1;
    }

    .url {
      flex: 0 1 auto;
      overflow: hidden;
      margin-inline-start: auto;
      min-width: 0;
      white-space: nowrap;
      text-overflow: ellipsis;
      color: var(--sui-secondary-foreground-color);
      font-size: var(--sui-font-size-small);
    }
  }
</style>
