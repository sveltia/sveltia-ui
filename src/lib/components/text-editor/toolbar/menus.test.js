import { describe, expect, it } from 'vitest';
import { arrangeToolbar, resolveToolbarMenus } from './menus.js';

/**
 * @import { TextEditorComponent } from '#lib/typedefs.js';
 */

const note = /** @type {TextEditorComponent} */ (/** @type {unknown} */ ({ id: 'note' }));

/** @type {Omit<Parameters<typeof resolveToolbarMenus>[0], 'menus'>} */
const available = {
  inlineButtons: ['bold', 'code', 'link'],
  hasTable: true,
  hasHorizontalRule: true,
  components: [note],
};

describe('resolveToolbarMenus', () => {
  it('resolves each kind of item in the listed order', () => {
    const { menus, claimed } = resolveToolbarMenus({
      ...available,
      menus: [
        {
          label: 'More',
          icon: 'more',
          items: ['note', 'horizontal-rule', 'table', 'link', 'code'],
        },
      ],
    });

    expect(menus).toEqual([
      {
        label: 'More',
        icon: 'more',
        entries: [
          { id: 'note', type: 'component', component: note },
          { id: 'horizontal-rule', type: 'horizontal-rule' },
          { id: 'table', type: 'table' },
          { id: 'link', type: 'link' },
          { id: 'code', type: 'format', format: 'code' },
        ],
      },
    ]);
    expect([...claimed]).toEqual(['note', 'horizontal-rule', 'table', 'link', 'code']);
  });

  it('gives an item listed twice to the first menu', () => {
    const { menus } = resolveToolbarMenus({
      ...available,
      menus: [
        { label: 'A', items: ['bold', 'bold'] },
        { label: 'B', items: ['bold', 'code'] },
      ],
    });

    expect(menus.map(({ entries }) => entries.map(({ id }) => id))).toEqual([['bold'], ['code']]);
  });

  it('leaves out unavailable and unknown items, and the menus left empty', () => {
    const { menus, claimed } = resolveToolbarMenus({
      menus: [{ label: 'A', items: ['bold', 'table', 'horizontal-rule', 'note', 'heading-1'] }],
      inlineButtons: [],
      hasTable: false,
      hasHorizontalRule: false,
      components: [],
    });

    expect(menus).toEqual([]);
    expect(claimed.size).toBe(0);
  });
});

describe('arrangeToolbar', () => {
  it('shows the equation button unless a menu has it', () => {
    const args = {
      inlineButtons: [],
      hasTable: false,
      hasHorizontalRule: false,
      hasMath: true,
      components: [],
    };

    expect(arrangeToolbar({ ...args, menus: [] })).toMatchObject({
      showMathButton: true,
      hasInsertItems: true,
    });
    expect(arrangeToolbar({ ...args, menus: [{ label: 'M', items: ['math'] }] })).toMatchObject({
      showMathButton: false,
      menuActions: [{ id: 'math', type: 'math' }],
    });
  });

  const button = /** @type {TextEditorComponent} */ (
    /** @type {unknown} */ ({ id: 'image', trigger: 'button' })
  );

  it('keeps the items not in a menu where they are', () => {
    const layout = arrangeToolbar({ ...available, components: [note, button], menus: [] });

    expect(layout).toEqual({
      menus: [],
      menuActions: [],
      inlineButtons: ['bold', 'code', 'link'],
      showTableButton: true,
      showHorizontalRuleButton: true,
      showMathButton: false,
      buttonComponents: [button],
      insertMenuComponents: [note],
      hasInsertItems: true,
    });
  });

  it('leaves the items in a menu out of their usual places', () => {
    const layout = arrangeToolbar({
      ...available,
      components: [note, button],
      menus: [{ label: 'A', items: ['bold', 'table', 'horizontal-rule', 'image', 'note'] }],
    });

    expect(layout).toMatchObject({
      inlineButtons: ['code', 'link'],
      showTableButton: false,
      showHorizontalRuleButton: false,
      showMathButton: false,
      buttonComponents: [],
      insertMenuComponents: [],
      hasInsertItems: true,
    });
    expect(layout.menuActions.map(({ id }) => id)).toEqual(['bold', 'table', 'horizontal-rule']);
  });

  it('has no insert items without any', () => {
    expect(
      arrangeToolbar({
        menus: [],
        inlineButtons: ['bold'],
        hasTable: false,
        hasHorizontalRule: false,
        components: [],
      }).hasInsertItems,
    ).toBe(false);
  });
});
