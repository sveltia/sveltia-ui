<script>
  import { _ } from '@sveltia/i18n';
  import { unique } from '@sveltia/utils/array';
  import { getContext } from 'svelte';
  import ButtonGroup from '../../button/button-group.svelte';
  import Button from '../../button/button.svelte';
  import Divider from '../../divider/divider.svelte';
  import Spacer from '../../divider/spacer.svelte';
  import Icon from '../../icon/icon.svelte';
  import MenuButton from '../../menu/menu-button.svelte';
  import Menu from '../../menu/menu.svelte';
  import {
    AVAILABLE_BUTTONS,
    BLOCK_BUTTON_TYPES,
    INLINE_BUTTON_TYPES,
    isHtmlOnlyButton,
  } from '../constants.js';
  import { getEditorSetup } from '../config.js';
  import { isInlineComponent } from '../conversion/editor-components.js';
  import CodeLanguageSwitcher from './code-language-switcher.svelte';
  import AlignMenuButton from './align-menu-button.svelte';
  import FormatTextButton from './format-text-button.svelte';
  import InsertHorizontalRuleButton from './insert-horizontal-rule-button.svelte';
  import InsertItemButton from './insert-item-button.svelte';
  import InsertLinkButton from './insert-link-button.svelte';
  import InsertMathButton from './insert-math-button.svelte';
  import InsertTableButton from './insert-table-button.svelte';
  import { arrangeToolbar } from './menus.js';
  import TableActionMenu from './table-action-menu.svelte';
  import ToggleBlockMenuItem from './toggle-block-menu-item.svelte';
  import ToolbarMenuButton from './toolbar-menu-button.svelte';
  import ToolbarWrapper from './toolbar-wrapper.svelte';

  /**
   * @import {
   * TextEditorBlockType,
   * TextEditorInlineType,
   * TextEditorStore,
   * } from '#lib/typedefs.js';
   * @import { ToolbarMenuEntry } from './menus.js';
   * @import { NormalizedEditorConfig } from '../config.js';
   */

  /**
   * @typedef {object} Props
   * @property {boolean} [disabled] Whether to disable the widget. An alias of the `aria-disabled`
   * attribute.
   * @property {boolean} [readonly] Whether to make the widget read-only. An alias of the
   * `aria-readonly` attribute.
   * @property {boolean} [canFullscreen] Whether to show the button to fill the page with the
   * editor.
   */

  /**
   * @type {Props & Record<string, any>}
   */
  let {
    /* eslint-disable prefer-const */
    disabled = false,
    readonly = false,
    canFullscreen = false,
    /* eslint-enable prefer-const */
  } = $props();

  /** @type {TextEditorStore} */
  const editorStore = getContext('editorStore');

  /**
   * Whether an editor component within the editor has the focus, which leaves the toolbar with
   * nothing to apply to, though the editor itself is editable.
   */
  const blockedByComponent = $derived(!disabled && !readonly && editorStore.componentHasFocus);

  /**
   * Enabled block level buttons.
   * @type {TextEditorBlockType[]}
   */
  const blockLevelButtons = $derived(
    unique([
      'paragraph', // Always needed
      ...editorStore.config.enabledButtons.filter((type) =>
        BLOCK_BUTTON_TYPES.includes(/** @type {any} */ (type)),
      ),
    ]),
  );

  const isHtml = $derived(editorStore.config.format === 'html');
  /**
   * Whether the user can switch between the modes. If only the rich text mode is enabled, the
   * source can still be shown to fix it, and there has to be a way back.
   */
  const canSwitchMode = $derived(
    editorStore.config.modes.length > 1 ||
      (editorStore.config.modes[0] === 'rich-text' &&
        !editorStore.useRichText &&
        !editorStore.hasConverterError),
  );

  /**
   * Whether the formatting buttons are available. They insert Markdown syntax in the plain text
   * mode, so they’re hidden while the HTML source is edited.
   */
  const canFormat = $derived(editorStore.useRichText || !isHtml);

  /**
   * Whether the HTML-only buttons, like underline and the alignment menu, are available. Markdown
   * has no syntax for them, so they’re only available for HTML, and only in the rich text mode, as
   * the plain text mode shows the source.
   */
  const canUseHtmlOnlyButtons = $derived(isHtml && editorStore.useRichText);

  // The store holds the configuration normalized
  const { hasTable, hasHorizontalRule, math } = $derived(
    getEditorSetup(/** @type {NormalizedEditorConfig} */ (editorStore.config)),
  );
  const canAlign = $derived(
    canUseHtmlOnlyButtons && editorStore.config.enabledButtons.includes('align'),
  );
  /**
   * Key of the table cell the caret is in, if any. The table menu only works with the rich text
   * editor.
   */
  const tableCellKey = $derived(
    editorStore.useRichText ? (editorStore.selection.tableCellKey ?? null) : null,
  );
  /**
   * Whether the caret is in a Markdown table cell, which can only have inline content, so neither
   * a horizontal rule nor a block editor component can be inserted.
   */
  const inMarkdownTable = $derived(!!tableCellKey && !isHtml);
  /**
   * Editor components that can be inserted at the caret: only the inline ones in a Markdown table
   * cell.
   */
  const components = $derived(
    inMarkdownTable
      ? editorStore.config.components.filter(isInlineComponent)
      : editorStore.config.components,
  );
  /**
   * Whether the block level styles are available.
   */
  const canChangeBlock = $derived(canFormat && !inMarkdownTable);

  /**
   * Enabled inline level buttons, leaving out the HTML-only ones, like underline, when they’re not
   * available.
   * @type {TextEditorInlineType[]}
   */
  const inlineLevelButtons = $derived(
    unique(
      editorStore.config.enabledButtons.filter(
        (type) =>
          INLINE_BUTTON_TYPES.includes(/** @type {any} */ (type)) &&
          (canUseHtmlOnlyButtons || !isHtmlOnlyButton(type)),
      ),
    ),
  );

  /** Where the items go: on the toolbar itself, or in a custom menu or the Insert menu. */
  const layout = $derived(
    arrangeToolbar({
      menus: editorStore.config.menus ?? [],
      inlineButtons: canFormat ? inlineLevelButtons : [],
      hasTable,
      hasHorizontalRule: hasHorizontalRule && !inMarkdownTable,
      hasMath: math && !!editorStore.config.editMath,
      components,
    }),
  );
  /** @type {Record<string, { activate: () => void }>} */
  const actionComponents = $state({});

  /**
   * Run the action of the button moved into a menu.
   * @param {ToolbarMenuEntry} entry Menu item.
   */
  const runMenuAction = ({ id }) => {
    actionComponents[id]?.activate();
  };
</script>

<!-- Disabled while an editor component has focus, as the buttons only apply to this editor -->
<ToolbarWrapper
  disabled={disabled || readonly || blockedByComponent}
  ariaLabel={_('_sui.text_editor.text_editor')}
  title={blockedByComponent ? _('_sui.text_editor.toolbar_unavailable') : undefined}
>
  {#if canChangeBlock && blockLevelButtons.length > 1}
    <MenuButton
      aria-label={_('_sui.text_editor.show_text_style_options')}
      aria-controls={editorStore.controlId}
    >
      {#snippet startIcon()}
        <Icon
          name={AVAILABLE_BUTTONS[editorStore.selection.blockType]?.icon ?? 'format_paragraph'}
        />
      {/snippet}
      {#snippet popup()}
        <Menu ariaLabel={_('_sui.text_editor.text_style_options')}>
          {#each blockLevelButtons as type (type)}
            <ToggleBlockMenuItem {type} />
          {/each}
        </Menu>
      {/snippet}
    </MenuButton>
  {/if}
  <!-- The language switcher only works with the rich text editor -->
  {#if editorStore.useRichText && editorStore.selection.blockType === 'code-block'}
    <Divider orientation="vertical" />
    <CodeLanguageSwitcher />
  {:else if canFormat}
    {#each layout.menuActions as entry (entry.id)}
      {#if entry.type === 'link'}
        <InsertLinkButton inMenu bind:this={actionComponents[entry.id]} />
      {:else if entry.type === 'table'}
        <InsertTableButton inMenu bind:this={actionComponents[entry.id]} />
      {:else if entry.type === 'horizontal-rule'}
        <InsertHorizontalRuleButton inMenu bind:this={actionComponents[entry.id]} />
      {:else if entry.type === 'math'}
        <InsertMathButton inMenu bind:this={actionComponents[entry.id]} />
      {:else if entry.type === 'format'}
        <FormatTextButton type={entry.format} inMenu bind:this={actionComponents[entry.id]} />
      {/if}
    {/each}
    {#if hasTable && tableCellKey}
      {#if canChangeBlock && blockLevelButtons.length > 1}
        <Divider orientation="vertical" />
      {/if}
      <MenuButton
        aria-label={_('_sui.text_editor.show_table_options')}
        aria-controls={editorStore.controlId}
      >
        {#snippet startIcon()}
          <Icon name="table_edit" />
        {/snippet}
        {#snippet popup()}
          <TableActionMenu cellKey={tableCellKey} />
        {/snippet}
      </MenuButton>
    {/if}
    {#if layout.inlineButtons.length}
      <Divider orientation="vertical" />
      <ButtonGroup>
        {#each layout.inlineButtons as type (type)}
          {#if type === 'link'}
            <InsertLinkButton />
          {:else}
            <FormatTextButton {type} />
          {/if}
        {/each}
      </ButtonGroup>
    {/if}
    {#if canAlign}
      <Divider orientation="vertical" />
      <AlignMenuButton />
    {/if}
    {#if layout.hasInsertItems}
      <Divider orientation="vertical" />
      {#if layout.showTableButton}
        <!-- Tables can’t be nested -->
        <InsertTableButton disabled={!!tableCellKey} />
      {/if}
      {#if layout.showHorizontalRuleButton}
        <InsertHorizontalRuleButton />
      {/if}
      {#if layout.showMathButton}
        <InsertMathButton />
      {/if}
      {#each layout.buttonComponents as button (button.id)}
        <InsertItemButton component={button} />
      {/each}
      {#each layout.menus as { label, icon, entries }, index (index)}
        <ToolbarMenuButton
          {label}
          {icon}
          {entries}
          disableTable={!!tableCellKey}
          onAction={runMenuAction}
        />
      {/each}
      {#if layout.insertMenuComponents.length}
        <ToolbarMenuButton
          label={_('_sui.insert')}
          entries={layout.insertMenuComponents.map((component) => ({
            id: component.id,
            type: 'component',
            component,
          }))}
        />
      {/if}
    {/if}
  {/if}
  <Spacer flex />
  {#if canSwitchMode}
    <Button
      iconic
      disabled={editorStore.hasConverterError}
      pressed={!editorStore.useRichText}
      aria-label={_(`_sui.text_editor.${isHtml ? 'edit_in_html' : 'edit_in_markdown'}`)}
      onclick={() => {
        // The source shows the value, which has to include what was just typed
        if (editorStore.useRichText) {
          editorStore.flushExport();
        }

        editorStore.useRichText = !editorStore.useRichText;

        if (editorStore.useRichText) {
          editorStore.convertToLexical();
        }
      }}
    >
      {#snippet startIcon()}
        <Icon name={isHtml ? 'html' : 'markdown'} />
      {/snippet}
    </Button>
  {/if}
  {#snippet trailingContent()}
    <!-- Outside the inert content, so fullscreen can always be exited -->
    {#if canFullscreen}
      {const fullscreenLabel = $derived(
        _(`_sui.text_editor.${editorStore.fullscreen ? 'exit_fullscreen' : 'enter_fullscreen'}`),
      )}
      <!-- The title keeps the one of the disabled toolbar from showing on this button -->
      <Button
        iconic
        class="fullscreen-toggle"
        disabled={disabled && !editorStore.fullscreen}
        title={fullscreenLabel}
        aria-label={fullscreenLabel}
        onclick={() => {
          editorStore.fullscreen = !editorStore.fullscreen;
        }}
      >
        {#snippet startIcon()}
          <Icon name={editorStore.fullscreen ? 'fullscreen_exit' : 'fullscreen'} />
        {/snippet}
      </Button>
    {/if}
  {/snippet}
</ToolbarWrapper>
