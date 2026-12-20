/**
 * The custom menus on the text editor toolbar, which the `menus` prop defines.
 */

/**
 * @import {
 * TextEditorComponent,
 * TextEditorFormatType,
 * TextEditorInlineType,
 * TextEditorToolbarMenu,
 * } from '#lib/typedefs.js';
 */

/**
 * An item of a toolbar menu.
 * @typedef {{ id: string, type: 'format', format: TextEditorFormatType } |
 * { id: string, type: 'link' | 'table' | 'horizontal-rule' | 'math' } |
 * { id: string, type: 'component', component: TextEditorComponent }} ToolbarMenuEntry
 */

/**
 * A toolbar menu with its items resolved.
 * @typedef {object} ResolvedToolbarMenu
 * @property {string} label Menu label.
 * @property {string} [icon] Material Symbols icon name.
 * @property {ToolbarMenuEntry[]} entries Items available now.
 */

/**
 * Resolve the items of the custom toolbar menus, keeping only those that are currently available.
 * A menu can hold the inline formatting buttons, `link`, `table`, `horizontal-rule`, `math` and
 * editor components; any other ID, such as a block type, is ignored. An item listed more than once
 * goes in the first menu that lists it, and a menu with no available item is left out.
 * @param {object} args Arguments.
 * @param {TextEditorToolbarMenu[]} args.menus Menu definitions.
 * @param {TextEditorInlineType[]} args.inlineButtons Inline buttons available now.
 * @param {boolean} args.hasTable Whether a table can be inserted.
 * @param {boolean} args.hasHorizontalRule Whether a horizontal rule can be inserted.
 * @param {boolean} [args.hasMath] Whether an equation can be written.
 * @param {TextEditorComponent[]} args.components Editor components available now.
 * @returns {{ menus: ResolvedToolbarMenu[], claimed: Set<string> }} Menus to show, and the IDs of
 * the items they hold, which are left out of their usual places.
 */
export const resolveToolbarMenus = ({
  menus,
  inlineButtons,
  hasTable,
  hasHorizontalRule,
  hasMath = false,
  components,
}) => {
  /** @type {Set<string>} */
  const claimed = new Set();

  /**
   * Get the menu item with the given ID.
   * @param {string} id Button type or component ID. A button takes precedence.
   * @returns {ToolbarMenuEntry | undefined} Item, or `undefined` if it’s not available.
   */
  const getEntry = (id) => {
    if (inlineButtons.includes(/** @type {TextEditorInlineType} */ (id))) {
      return id === 'link'
        ? { id, type: 'link' }
        : { id, type: 'format', format: /** @type {TextEditorFormatType} */ (id) };
    }

    if ((id === 'table' && hasTable) || (id === 'horizontal-rule' && hasHorizontalRule)) {
      return { id, type: /** @type {'table' | 'horizontal-rule'} */ (id) };
    }

    if (id === 'math' && hasMath) {
      return { id, type: 'math' };
    }

    const component = components.find((item) => item.id === id);

    return component ? { id, type: 'component', component } : undefined;
  };

  const resolved = menus.map(({ label, icon, items }) => {
    const entries = items.flatMap((id) => {
      const entry = claimed.has(id) ? undefined : getEntry(id);

      if (!entry) {
        return [];
      }

      claimed.add(id);

      return [entry];
    });

    return { label, icon, entries };
  });

  return { menus: resolved.filter(({ entries }) => entries.length), claimed };
};

/**
 * Where the inline buttons, the insert buttons and the editor components go on the toolbar.
 * @typedef {object} ToolbarLayout
 * @property {ResolvedToolbarMenu[]} menus Custom menus to show.
 * @property {ToolbarMenuEntry[]} menuActions Buttons moved into a menu, whose components stay
 * mounted for their keyboard shortcuts and dialogs, which would be lost if they were within the
 * menu.
 * @property {TextEditorInlineType[]} inlineButtons Inline buttons shown on the toolbar itself.
 * @property {boolean} showTableButton Whether to show the Insert Table button.
 * @property {boolean} showHorizontalRuleButton Whether to show the Insert Horizontal Rule button.
 * @property {boolean} showMathButton Whether to show the Insert Equation button.
 * @property {TextEditorComponent[]} buttonComponents Components shown as buttons.
 * @property {TextEditorComponent[]} insertMenuComponents Components in the Insert menu.
 * @property {boolean} hasInsertItems Whether any insert button or menu is shown.
 */

/**
 * Arrange the items available now on the toolbar. An item in a custom menu is left out of its usual
 * place. See {@link resolveToolbarMenus} for the arguments.
 * @param {Parameters<typeof resolveToolbarMenus>[0]} args Arguments.
 * @returns {ToolbarLayout} Layout.
 */
export const arrangeToolbar = (args) => {
  const { inlineButtons, hasTable, hasHorizontalRule, hasMath = false, components } = args;
  const { menus, claimed } = resolveToolbarMenus(args);
  const unclaimed = components.filter(({ id }) => !claimed.has(id));
  const buttonComponents = unclaimed.filter(({ trigger }) => trigger === 'button');

  const insertMenuComponents = unclaimed.filter(
    ({ trigger = 'menuitem' }) => trigger === 'menuitem',
  );

  const showTableButton = hasTable && !claimed.has('table');
  const showHorizontalRuleButton = hasHorizontalRule && !claimed.has('horizontal-rule');
  const showMathButton = hasMath && !claimed.has('math');

  return {
    menus,
    menuActions: menus.flatMap(({ entries }) => entries.filter(({ type }) => type !== 'component')),
    inlineButtons: inlineButtons.filter((type) => !claimed.has(type)),
    showTableButton,
    showHorizontalRuleButton,
    showMathButton,
    buttonComponents,
    insertMenuComponents,
    hasInsertItems:
      showTableButton ||
      showHorizontalRuleButton ||
      showMathButton ||
      menus.length > 0 ||
      buttonComponents.length > 0 ||
      insertMenuComponents.length > 0,
  };
};
