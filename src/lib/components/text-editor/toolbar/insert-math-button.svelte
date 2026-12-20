<!--
  @component
  Toolbar button to write an equation with the app’s dialog, given with the `editMath` option. With
  the selection on an equation, the dialog changes that one instead.
-->
<script>
  import { _ } from '@sveltia/i18n';
  import { getContext } from 'svelte';
  import Button from '../../button/button.svelte';
  import Icon from '../../icon/icon.svelte';
  import { AVAILABLE_BUTTONS } from '../constants.js';
  import { editMathAtSelection } from '../syntaxes/math/dialog.js';

  /**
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

  const { labelKey, icon } = AVAILABLE_BUTTONS.math;

  /**
   * Open the dialog, as clicking the button does.
   */
  export const activate = () => {
    editMathAtSelection(editorStore);
  };
</script>

{#if !inMenu}
  <Button
    iconic
    aria-label={_(`_sui.text_editor.${labelKey}`)}
    aria-controls={editorStore.controlId}
    onclick={() => {
      activate();
    }}
  >
    {#snippet startIcon()}
      <Icon name={icon} />
    {/snippet}
  </Button>
{/if}
