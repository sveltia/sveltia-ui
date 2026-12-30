<!--
  @component
  Toolbar button to insert a horizontal rule: a node in the rich text mode, with the caret moved
  below it, or its Markdown in the plain text mode.
-->
<script>
  import { _ } from '@sveltia/i18n';
  import { getContext } from 'svelte';
  import Button from '../../button/button.svelte';
  import Icon from '../../icon/icon.svelte';
  import { $insertHorizontalRule as insertHorizontalRule } from '../editing/block.js';
  import { AVAILABLE_BUTTONS } from '../constants.js';
  import { insertMarkdown } from '../editing/raw-markdown/insertion.js';
  import { editRawText } from '../editing/raw-text-area.js';
  import { HORIZONTAL_RULE_MARKDOWN } from '../conversion/transformers/hr.js';
  import { runEditorAction } from './actions.js';

  /**
   * @import { LexicalEditor } from 'lexical';
   * @import { TextEditorStore } from '#lib/typedefs.js';
   */

  /**
   * @typedef {object} Props
   * @property {boolean} [inMenu] Whether the item is in a toolbar menu. No button is rendered
   * then, but the component stays mounted, and the menu calls {@link activate}.
   */

  /** @type {Props} */
  let {
    /* eslint-disable prefer-const */
    inMenu = false,
    /* eslint-enable prefer-const */
  } = $props();

  /** @type {TextEditorStore} */
  const editorStore = getContext('editorStore');

  const { labelKey, icon } = AVAILABLE_BUTTONS['horizontal-rule'];

  /**
   * Insert a horizontal rule, then move the focus back to the editor.
   * @returns {Promise<void>} Nothing.
   */
  const insert = () =>
    runEditorAction(editorStore, {
      /**
       * Insert the Markdown.
       * @param {HTMLTextAreaElement} textArea `<textarea>` element.
       * @returns {void | Promise<void>} Nothing.
       */
      raw: (textArea) =>
        editRawText(textArea, (state) =>
          insertMarkdown(state, HORIZONTAL_RULE_MARKDOWN, { block: true }),
        ),
      /**
       * Insert a horizontal rule node.
       * @param {LexicalEditor} editor Editor instance.
       */
      rich: (editor) => {
        editor.update(() => {
          insertHorizontalRule();
        });
      },
    });

  /**
   * Insert the horizontal rule, as clicking the button does.
   */
  export const activate = () => {
    insert();
  };
</script>

{#if !inMenu}
  <Button
    iconic
    aria-label={_(`_sui.text_editor.${labelKey}`)}
    aria-controls={editorStore.controlId}
    onclick={() => {
      insert();
    }}
  >
    {#snippet startIcon()}
      <Icon name={icon} />
    {/snippet}
  </Button>
{/if}
