<!--
  @component
  Toolbar button to insert a table. It opens a dialog to choose the number of rows and columns, then
  inserts an empty table with a header row: a table node in the rich text mode, or its Markdown in
  the plain text mode.
-->
<script>
  import { _ } from '@sveltia/i18n';
  import { matchesShortcuts } from '@sveltia/utils/events';
  import { getContext } from 'svelte';
  import Button from '../../button/button.svelte';
  import Dialog from '../../dialog/dialog.svelte';
  import Icon from '../../icon/icon.svelte';
  import NumberInput from '../../text-field/number-input.svelte';
  import { AVAILABLE_BUTTONS, DEFAULT_TABLE_SIZE, MAX_TABLE_SIZE } from '../constants.js';
  import { insertMarkdown } from '../editing/raw-markdown/insertion.js';
  import { editRawText } from '../editing/raw-text-area.js';
  import {
    $insertTable as insertTable,
    createTableMarkdown,
    parseTableSize,
  } from '../editing/table.js';
  import { refocusEditor, runEditorAction } from './actions.js';

  /**
   * @import { LexicalEditor } from 'lexical';
   * @import { TextEditorStore } from '#lib/typedefs.js';
   */

  /**
   * Number of rows, including the header row, and columns of a new table.
   * @typedef {{ rows: number, columns: number }} TableSize
   */

  /**
   * @typedef {object} Props
   * @property {boolean} [disabled] Whether to disable the button, like when the caret is already in
   * a table, as tables can’t be nested.
   * @property {boolean} [inMenu] Whether the item is in a toolbar menu. No button is rendered
   * then, but the component stays mounted for its keyboard shortcut and dialog, and the menu calls
   * {@link activate}.
   */

  /** @type {Props} */
  let {
    /* eslint-disable prefer-const */
    disabled = false,
    inMenu = false,
    /* eslint-enable prefer-const */
  } = $props();

  const id = $props.id();

  /** @type {TextEditorStore} */
  const editorStore = getContext('editorStore');

  let openDialog = $state(false);
  /** @type {number | undefined} */
  let rows = $state(DEFAULT_TABLE_SIZE);
  /** @type {number | undefined} */
  let columns = $state(DEFAULT_TABLE_SIZE);

  const rowCount = $derived(parseTableSize(rows));
  const columnCount = $derived(parseTableSize(columns));
  const isValid = $derived(!!rowCount && !!columnCount);

  /**
   * Open the dialog. The size last chosen is kept, unless it was left invalid when the dialog was
   * canceled.
   */
  const onButtonClick = () => {
    if (!rowCount) {
      rows = DEFAULT_TABLE_SIZE;
    }

    if (!columnCount) {
      columns = DEFAULT_TABLE_SIZE;
    }

    openDialog = true;
  };

  /**
   * Open the dialog, as clicking the button does.
   */
  export const activate = () => {
    onButtonClick();
  };

  /**
   * Handle `keydown` event fired on the input fields on the dialog: insert the table with Enter.
   * @param {KeyboardEvent} event `keydown` event.
   */
  const onInputKeyDown = (event) => {
    if (matchesShortcuts(event, 'Enter') && isValid) {
      openDialog = false;
    }
  };

  /**
   * Insert the table: a table node into the rich text editor, then move the focus back to it, or
   * the table’s Markdown into the `<textarea>`. Either way, the caret ends up in the first cell.
   * @param {TableSize} size Table size.
   * @returns {Promise<void>} Nothing.
   */
  const insert = ({ rows: rowSize, columns: columnSize }) =>
    runEditorAction(editorStore, {
      /**
       * Insert the table’s Markdown, with the caret in the first cell.
       * @param {HTMLTextAreaElement} textArea `<textarea>` element.
       * @returns {void | Promise<void>} Nothing.
       */
      raw: (textArea) => {
        const markdown = createTableMarkdown(rowSize, columnSize);

        return editRawText(textArea, (state) => {
          const edit = insertMarkdown(state, markdown, { block: true });
          // Right after the leading pipe and space of the first cell
          const caret = edit.start + edit.text.indexOf(markdown) + 2;

          return { ...edit, selectionStart: caret, selectionEnd: caret };
        });
      },
      /**
       * Insert a table node.
       * @param {LexicalEditor} editor Editor instance.
       */
      rich: (editor) => {
        editor.update(() => {
          insertTable(rowSize, columnSize);
        });
      },
    });

  /**
   * Handle `close` event fired on the dialog. Insert the table unless the dialog has been canceled.
   * @param {CustomEvent} event `close` event.
   */
  const onDialogClose = async (event) => {
    const canceled = event.detail.returnValue === 'cancel';

    if (!canceled && rowCount && columnCount) {
      await insert({ rows: rowCount, columns: columnCount });
    } else {
      // The dialog leaves the focus alone (see `restoreFocus` below), so bring it back here
      await refocusEditor(editorStore);
    }
  };
</script>

{#if !inMenu}
  <Button
    iconic
    {disabled}
    aria-label={_(`_sui.text_editor.${AVAILABLE_BUTTONS.table.labelKey}`)}
    aria-controls={editorStore.controlId}
    onclick={() => {
      onButtonClick();
    }}
  >
    {#snippet startIcon()}
      <Icon name={AVAILABLE_BUTTONS.table.icon} />
    {/snippet}
  </Button>
{/if}

<Dialog
  size="x-small"
  title={_('_sui.text_editor.insert_table')}
  bind:open={openDialog}
  okDisabled={!isValid}
  okLabel={_('_sui.insert')}
  restoreFocus={false}
  onClose={(event) => {
    onDialogClose(event);
  }}
>
  <div role="none" class="table-size">
    <label for="{id}-rows">{_('_sui.text_editor.rows')}</label>
    <NumberInput
      id="{id}-rows"
      bind:value={rows}
      min={1}
      max={MAX_TABLE_SIZE}
      invalid={!rowCount}
      aria-label={_('_sui.text_editor.rows')}
      onkeydown={(event) => {
        onInputKeyDown(event);
      }}
    />
    <label for="{id}-columns">{_('_sui.text_editor.columns')}</label>
    <NumberInput
      id="{id}-columns"
      bind:value={columns}
      min={1}
      max={MAX_TABLE_SIZE}
      invalid={!columnCount}
      aria-label={_('_sui.text_editor.columns')}
      onkeydown={(event) => {
        onInputKeyDown(event);
      }}
    />
  </div>
</Dialog>

<style lang="scss">
  .table-size {
    display: grid;
    grid-template-columns: auto 1fr;
    align-items: center;
    gap: 8px 16px;
  }
</style>
