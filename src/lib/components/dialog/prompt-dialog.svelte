<!--
  @component
  A modal prompt dialog. It shows the OK and Cancel buttons as well as a textbox, just like
  `window.prompt()`.
  @see https://w3c.github.io/aria/#alertdialog
  @see https://www.w3.org/WAI/ARIA/apg/patterns/alertdialog/
  @see https://developer.mozilla.org/en-US/docs/Web/API/Window/prompt
-->
<script>
  import TextInput from '../text-field/text-input.svelte';
  import Dialog from './dialog.svelte';

  /**
   * @import { Snippet } from 'svelte';
   * @import {
   * CommonEventHandlers,
   * DialogProps,
   * InputEventHandlers,
   * ModalProps,
   * } from '#lib/typedefs.js';
   */

  /**
   * @typedef {object} Props
   * @property {string} [value] Value entered on the textbox.
   * @property {object} [textboxAttrs] Extra attributes for the `<TextInput>`. The text box is
   * labelled by the dialog `title` unless an `aria-label` or `aria-labelledby` is given here.
   * @property {Snippet} [children] Primary slot content.
   * @property {Snippet} [input] Input slot content.
   */

  /**
   * @type {ModalProps & DialogProps & CommonEventHandlers & InputEventHandlers &
   * Props & Record<string, any>}
   */
  let {
    /* eslint-disable prefer-const */
    open = $bindable(false),
    value = $bindable(''),
    title,
    textboxAttrs = {},
    children,
    input,
    onkeydown,
    onkeyup,
    onkeypress,
    oninput,
    ...restProps
    /* eslint-enable prefer-const */
  } = $props();

  /**
   * The extra attributes, typed so the event handlers among them can be read.
   * @type {Record<string, any>}
   */
  const attrs = $derived(textboxAttrs);
</script>

<!--
  The built-in text box is the point of the dialog, so it takes the dialog title as its name unless
  the consumer labels it; the dialog itself is still named by the title as usual.
-->
<Dialog {...restProps} {title} bind:open role="alertdialog">
  {@render children?.()}
  <div class="input-outer">
    {#if input}
      {@render input()}
    {:else}
      <TextInput
        dir="auto"
        bind:value
        flex
        autofocus
        aria-label={'aria-labelledby' in textboxAttrs ? undefined : title}
        {...textboxAttrs}
        onkeydown={onkeydown ?? attrs.onkeydown}
        onkeyup={onkeyup ?? attrs.onkeyup}
        onkeypress={onkeypress ?? attrs.onkeypress}
        oninput={oninput ?? attrs.oninput}
      />
    {/if}
  </div>
</Dialog>

<style lang="scss">
  .input-outer {
    margin: 12px 0 0;
  }
</style>
