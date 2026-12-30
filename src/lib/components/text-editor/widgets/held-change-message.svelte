<!--
  @component
  Message shown above the text while a change is held back, with a way to fix it.
-->
<script>
  import { _ } from '@sveltia/i18n';
  import { getContext, tick } from 'svelte';
  import Alert from '../../alert/alert.svelte';
  import Button from '../../button/button.svelte';
  import { refocusEditor } from '../toolbar/actions.js';

  /**
   * @import { TextEditorStore } from '#lib/typedefs.js';
   */

  /**
   * @typedef {object} Props
   * @property {string} [id] ID of the message, which the text box refers to.
   * @property {boolean} [editable] Whether the user can change the content.
   */

  /** @type {Props} */
  let {
    /* eslint-disable prefer-const */
    id = undefined,
    editable = true,
    /* eslint-enable prefer-const */
  } = $props();

  /** @type {TextEditorStore} */
  const editorStore = getContext('editorStore');

  const isPasted = $derived(!!editorStore.heldChange?.isPasted);
  /** Whether the user has seen the code, or knows where it comes from. */
  const canKeep = $derived(!editorStore.useRichText || isPasted);

  const messageKey = $derived(
    !editorStore.useRichText ? 'held_source' : isPasted ? 'held_paste' : 'held_change',
  );

  /**
   * Keep the height of the message in the store, so the sticky toolbars of nested editors can be
   * placed below it.
   * @param {HTMLElement} message Message element.
   * @returns {() => void} Cleanup function.
   */
  const observeHeight = (message) => {
    const observer = new ResizeObserver(([entry]) => {
      editorStore.messageHeight = entry.borderBoxSize[0].blockSize;
    });

    observer.observe(message);

    return () => {
      observer.disconnect();
      editorStore.messageHeight = 0;
    };
  };

  /**
   * Show the source with the change.
   */
  const showSource = async () => {
    editorStore.useRichText = false;
    // The button is gone, so move the focus to the `<textarea>`
    await tick();
    await refocusEditor(editorStore);
  };

  /**
   * Accept the change.
   */
  const keepCode = async () => {
    editorStore.keepHeldChange();
    await tick();
    await refocusEditor(editorStore);
  };
</script>

<div role="none" class="held-change" {@attach observeHeight}>
  <Alert {id} status="error">
    <div role="none" class="content">
      <span>{_(`_sui.text_editor.${messageKey}`)}</span>
      {#if editable}
        <div role="none" class="buttons">
          {#if editorStore.useRichText}
            <Button
              variant="secondary"
              size="small"
              label={_(
                `_sui.text_editor.${editorStore.config.format === 'html' ? 'edit_in_html' : 'edit_in_markdown'}`,
              )}
              onclick={showSource}
            />
          {/if}
          {#if canKeep}
            <Button
              variant="secondary"
              size="small"
              label={_('_sui.text_editor.keep_code')}
              onclick={keepCode}
            />
          {/if}
        </div>
      {/if}
    </div>
  </Alert>
</div>

<style lang="scss">
  .held-change {
    --border-radius: 0;
    // Stay below the toolbar while the user scrolls through a long text
    position: sticky;
    top: calc(var(--sui-text-editor-toolbar-top, 0px) + var(--sui-text-editor-toolbar-height, 0px));
    z-index: calc(var(--sui-text-editor-toolbar-z-index, 100) - 1);
  }

  .content {
    display: flex;
    flex: auto;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 16px;

    // Let a long message wrap next to the buttons rather than push them out
    & > span {
      flex: 1 1 240px;
    }
  }

  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
</style>
