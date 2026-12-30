<script>
  import { TOGGLE_LINK_COMMAND } from '@lexical/link';
  import { _ } from '@sveltia/i18n';
  import { isMac, matchesShortcuts } from '@sveltia/utils/events';
  import {
    COMMAND_PRIORITY_NORMAL,
    KEY_DOWN_COMMAND,
    $createRangeSelection as createRangeSelection,
    $createTextNode as createTextNode,
    $getPreviousSelection as getPreviousSelection,
    $getSelection as getSelection,
    $getTextContent as getTextContent,
    $insertNodes as insertNodes,
    $isRangeSelection as isRangeSelection,
    $setSelection as setSelection,
  } from 'lexical';
  import { getContext } from 'svelte';
  import Button from '../../button/button.svelte';
  import Checkbox from '../../checkbox/checkbox.svelte';
  import Dialog from '../../dialog/dialog.svelte';
  import Icon from '../../icon/icon.svelte';
  import TextInput from '../../text-field/text-input.svelte';
  import { AVAILABLE_BUTTONS, OPEN_LINK_EDITOR_COMMAND } from '../constants.js';
  import { focusEditor } from '../editing/caret.js';
  import { isLinkableURL, isUsableLinkURL } from '../editing/link.js';
  import { $restoreLastSelection as restoreLastSelection } from '../editing/selection.js';
  import { insertLink } from '../editing/raw-markdown/insertion.js';
  import {
    editRawText,
    getRawTextState,
    registerRawTextShortcut,
  } from '../editing/raw-text-area.js';
  import LinkURLField from '../widgets/link-url-field.svelte';
  import { refocusEditor, runEditorAction } from './actions.js';

  /**
   * @import { LexicalEditor } from 'lexical';
   * @import { TextEditorStore } from '#lib/typedefs.js';
   */

  /**
   * @typedef {object} Props
   * @property {boolean} [inMenu] Whether the item is in a toolbar menu. No button is rendered
   * then, but the component stays mounted for its keyboard shortcut and dialog, and the menu calls
   * {@link activate}.
   */

  /** @type {Props} */
  let {
    /* eslint-disable prefer-const */
    inMenu = false,
    /* eslint-enable prefer-const */
  } = $props();

  const id = $props.id();

  /**
   * Button type.
   */
  const type = 'link';

  /** @type {TextEditorStore} */
  const editorStore = getContext('editorStore');
  const selectionTypeMatches = $derived(editorStore.selection.inlineTypes.includes(type));

  let openDialog = $state(false);
  let hasAnchor = $state(false);
  let anchorURL = $state('');
  let anchorText = $state('');
  /**
   * Link text filled with the name of the suggestion picked, which picking another one replaces
   * unless the user has changed it.
   */
  let suggestedText = '';
  let openInNewTab = $state(false);
  /** @type {ReturnType<typeof LinkURLField> | undefined} */
  let urlField = $state();
  /** Whether a link can be made from the URL field. */
  let submittable = $state(false);
  /**
   * Whether the link can be set to open in a new tab. Markdown has no syntax for the link target,
   * so it’s only available for HTML, whose source isn’t edited with the toolbar.
   */
  const canSetTarget = $derived(editorStore.config.format === 'html' && editorStore.useRichText);

  /**
   * Open the dialog to create a new link from the given selected text.
   * @param {string} textContent Selected text.
   */
  const openCreateDialog = (textContent) => {
    // Prefill the URL field with the selected text only if it’s a URL that can be linked to.
    // Otherwise, it’s just the link text, like a word or phrase.
    anchorURL = isLinkableURL(textContent) ? textContent : '';
    suggestedText = '';
    hasAnchor = !!textContent;
    openDialog = true;
  };

  /**
   * Create a new link by showing a dialog to accept a URL and optionally text.
   */
  const createLink = () => {
    const { textArea, useRichText } = editorStore;

    if (!useRichText) {
      // The button is only enabled while the `<textarea>` is there
      /* v8 ignore else */
      if (textArea) {
        const { value, start, end } = getRawTextState(textArea);

        openCreateDialog(value.slice(start, end).trim());
      }

      return;
    }

    editorStore.editor?.getEditorState().read(() => {
      openCreateDialog(getTextContent().trim());
    });
  };

  /**
   * Handle `click` event fired on the Link button. In the rich text mode, the floating link editor
   * takes care of a selected link or text. Otherwise, create a new link with the dialog.
   */
  const onButtonClick = () => {
    // Links are not detected in the plain text mode, so a new one is always created there
    if (
      editorStore.useRichText &&
      editorStore.editor?.dispatchCommand(OPEN_LINK_EDITOR_COMMAND, undefined)
    ) {
      return;
    }

    createLink();
  };

  /**
   * Edit or insert a link, as clicking the button does.
   */
  export const activate = () => {
    onButtonClick();
  };

  /**
   * Handle `keydown` event fired on the input fields on the dialog.
   * @param {KeyboardEvent} event `keydown` event.
   */
  const onInputKeyDown = (event) => {
    if (matchesShortcuts(event, 'Enter') && isUsableLinkURL(anchorURL)) {
      openDialog = false;
    }
  };

  /**
   * Handle `close` event fired on the dialog. Insert a link with the given URL and optionally text.
   * @param {CustomEvent} event `close` event.
   * @see https://github.com/facebook/lexical/discussions/3013
   */
  const onDialogClose = async (event) => {
    if (event.detail.returnValue === 'cancel') {
      // The dialog leaves the focus alone (see `restoreFocus` below), so bring it back here
      await refocusEditor(editorStore);
    } else {
      const url = anchorURL.trim();

      await runEditorAction(editorStore, {
        /**
         * Insert the link’s Markdown.
         * @param {HTMLTextAreaElement} textArea `<textarea>` element.
         * @returns {void | Promise<void>} Nothing.
         */
        raw: (textArea) =>
          editRawText(textArea, (state) =>
            insertLink(state, { url, text: hasAnchor ? undefined : anchorText }),
          ),
        /**
         * Insert the link text if needed, and link the selection.
         * @param {LexicalEditor} editor Editor instance.
         * @returns {Promise<void>} Nothing.
         */
        rich: async (editor) => {
          await new Promise((resolve) => {
            editor.update(async () => {
              // The dialog has taken the focus, which may have cleared the selection, so the link
              // goes where the caret was
              restoreLastSelection(editorStore, editor);

              let _selection = getSelection() ?? getPreviousSelection()?.clone();

              if (!isRangeSelection(_selection)) {
                _selection = createRangeSelection();
              }

              if (!hasAnchor) {
                anchorText = anchorText.trim();
                anchorText ||= url;
                insertNodes([createTextNode(anchorText)]);
              }

              setSelection(_selection);
              resolve(undefined);
            });
          });

          // The link applies to the selection, which the focus restores
          await focusEditor(editor);
          editor.dispatchCommand(
            TOGGLE_LINK_COMMAND,
            canSetTarget && openInNewTab ? { url, target: '_blank' } : url,
          );
        },
        // Moved within the edit above, between inserting the text and linking it
        focus: false,
      });
    }

    anchorURL = '';
    anchorText = '';
    openInNewTab = false;
  };

  /**
   * Open the dialog with a keyboard shortcut: Accel+K.
   * @returns {(() => void) | undefined} Function to unregister the command.
   */
  const _registerCommand = () =>
    editorStore.editor?.registerCommand(
      KEY_DOWN_COMMAND,
      (event) => {
        if (matchesShortcuts(event, isMac() ? 'Meta+K' : 'Ctrl+K')) {
          event.preventDefault();
          onButtonClick();
        }

        return false;
      },
      COMMAND_PRIORITY_NORMAL,
    );

  $effect(() => {
    const { textArea } = editorStore;

    if (!textArea) {
      return undefined;
    }

    // Handle the keyboard shortcut in the plain text mode
    return registerRawTextShortcut(textArea, 'K', () => {
      onButtonClick();
    });
  });

  $effect(() => {
    if (editorStore.editor) {
      // Unregister on unmount, e.g. when the toolbar swaps the button out while the caret is in a
      // code block, so the shortcut isn’t handled by a stale instance
      return _registerCommand();
    }

    return undefined;
  });
</script>

{#if !inMenu}
  <Button
    iconic
    aria-label={_(`_sui.text_editor.${AVAILABLE_BUTTONS[type].labelKey}`)}
    aria-controls={editorStore.controlId}
    pressed={selectionTypeMatches && editorStore.useRichText}
    onclick={() => {
      onButtonClick();
    }}
  >
    {#snippet startIcon()}
      <Icon name={AVAILABLE_BUTTONS[type].icon} />
    {/snippet}
  </Button>
{/if}

<Dialog
  title={_('_sui.text_editor.insert_link')}
  bind:open={openDialog}
  okDisabled={!submittable}
  onBeforeOk={() => {
    // Moving the focus to the button does this already, but a click doesn’t always move it, e.g.
    // one from a screen reader
    urlField?.pickHighlighted();
  }}
  okLabel={_('_sui.insert')}
  restoreFocus={false}
  onClose={(event) => {
    onDialogClose(event);
  }}
>
  <div role="none">
    <label for="{id}-url">{_('_sui.text_editor.url')}</label>
    <LinkURLField
      bind:this={urlField}
      bind:submittable
      id="{id}-url"
      bind:value={anchorURL}
      onSuggestionSelect={({ label }) => {
        if (!anchorText.trim() || anchorText === suggestedText) {
          anchorText = label;
          suggestedText = label;
        }
      }}
      onkeydown={(event) => {
        onInputKeyDown(event);
      }}
    />
  </div>
  {#if !hasAnchor}
    <div role="none">
      <label for="{id}-text">{_('_sui.text_editor.text')}</label>
      <TextInput
        dir="auto"
        id="{id}-text"
        bind:value={anchorText}
        flex
        aria-label={_('_sui.text_editor.text')}
        onkeydown={(event) => {
          onInputKeyDown(event);
        }}
      />
    </div>
  {/if}
  {#if canSetTarget}
    <div role="none">
      <Checkbox bind:checked={openInNewTab} label={_('_sui.text_editor.open_in_new_tab')} />
    </div>
  {/if}
</Dialog>
