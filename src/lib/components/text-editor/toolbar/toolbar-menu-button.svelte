<!--
  @component
  Toolbar menu button holding formatting and insert actions: the Insert menu, or one of the custom
  menus defined with the `menus` prop.
-->
<script>
  import { _ } from '@sveltia/i18n';
  import { getContext } from 'svelte';
  import Icon from '../../icon/icon.svelte';
  import MenuButton from '../../menu/menu-button.svelte';
  import MenuItemCheckbox from '../../menu/menu-item-checkbox.svelte';
  import MenuItem from '../../menu/menu-item.svelte';
  import Menu from '../../menu/menu.svelte';
  import { AVAILABLE_BUTTONS } from '../constants.js';
  import { insertEditorComponent } from './actions.js';
  import { waitForMenuToClose } from './menu.js';

  /**
   * @import { TextEditorStore } from '#lib/typedefs.js';
   * @import { ToolbarMenuEntry } from './menus.js';
   */

  /**
   * @typedef {object} Props
   * @property {string} label Menu button label, its accessible name if there is an icon.
   * @property {string} [icon] Material Symbols icon name, shown in place of the label.
   * @property {ToolbarMenuEntry[]} entries Menu items.
   * @property {(entry: ToolbarMenuEntry) => void} [onAction] Function to run a button action once
   * the menu has closed. Only needed for entries other than components.
   * @property {boolean} [disableTable] Whether to disable the table item.
   */

  /** @type {Props} */
  let {
    /* eslint-disable prefer-const */
    label,
    icon = undefined,
    entries,
    onAction = undefined,
    disableTable = false,
    /* eslint-enable prefer-const */
  } = $props();

  /** @type {TextEditorStore} */
  const editorStore = getContext('editorStore');

  /**
   * Check whether a format item is applied to the selection.
   * @param {ToolbarMenuEntry} entry Menu item.
   * @returns {boolean} Result.
   */
  const isChecked = ({ id }) =>
    editorStore.selection.inlineTypes.includes(/** @type {any} */ (id)) &&
    // Links are not detected in the plain text mode
    (id !== 'link' || editorStore.useRichText);

  /**
   * Run a button’s action once the menu has closed, as the page is inert while it’s open.
   * @param {ToolbarMenuEntry} entry Menu item.
   * @param {Event} event `click` event.
   */
  const runAction = async (entry, event) => {
    await waitForMenuToClose(/** @type {HTMLElement} */ (event.currentTarget));
    onAction?.(entry);
  };
</script>

<MenuButton label={icon ? undefined : label} aria-label={label} title={icon ? label : undefined}>
  {#snippet startIcon()}
    {#if icon}
      <Icon name={icon} />
    {/if}
  {/snippet}
  {#snippet endIcon()}
    <Icon name="arrow_drop_down" class="small-arrow" />
  {/snippet}
  {#snippet popup()}
    <Menu ariaLabel={label}>
      {#each entries as entry (entry.id)}
        {#if entry.type === 'component'}
          {const { component } = $derived(entry)}
          <MenuItem
            label={component.label}
            onclick={() => {
              insertEditorComponent(editorStore, component);
            }}
          >
            {#snippet startIcon()}
              {#if component.icon}
                <Icon name={component.icon} />
              {/if}
            {/snippet}
          </MenuItem>
        {:else}
          {const { labelKey, icon: itemIcon } = $derived(AVAILABLE_BUTTONS[entry.id])}
          {const itemLabel = $derived(_(`_sui.text_editor.${labelKey}`))}
          {#if entry.type === 'format' || entry.type === 'link'}
            <!--
              The menu checks the item chosen on its own, which is wrong if nothing was changed, so
              start over whenever the editor reports the selection
            -->
            {#key editorStore.selection}
              <MenuItemCheckbox
                label={itemLabel}
                checked={isChecked(entry)}
                onclick={(/** @type {MouseEvent} */ event) => {
                  runAction(entry, event);
                }}
              >
                {#snippet startIcon()}
                  <Icon name={itemIcon} />
                {/snippet}
              </MenuItemCheckbox>
            {/key}
          {:else}
            <MenuItem
              label={itemLabel}
              disabled={entry.type === 'table' && disableTable}
              onclick={(/** @type {MouseEvent} */ event) => {
                runAction(entry, event);
              }}
            >
              {#snippet startIcon()}
                <Icon name={itemIcon} />
              {/snippet}
            </MenuItem>
          {/if}
        {/if}
      {/each}
    </Menu>
  {/snippet}
</MenuButton>
