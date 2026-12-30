import { sleep } from '@sveltia/utils/misc';
import {
  $createParagraphNode as createParagraphNode,
  $createTextNode as createTextNode,
  $getRoot as getRoot,
} from 'lexical';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { userEvent } from 'vitest/browser';
import { createTestComponent } from '../../test-utils/editor.js';
import { mdxSyntax } from './syntaxes/mdx/index.js';
import TextEditor from './text-editor.svelte';

/**
 * @import { TextEditorComponent } from '#lib/typedefs.js';
 */

const TAG = '<img src=x onerror=void(0)>';
const SOURCE = `a \`${TAG}\``;
const HELD = `${SOURCE}\n\n${TAG}`;

/**
 * Create a component that stands for a mistake in the conversion: it’s exported as a tag that
 * runs, but isn’t trusted, as the editor finds no component for it.
 * @returns {TextEditorComponent} Component.
 */
const createUntrustedComponent = () => {
  const component = createTestComponent({ id: 'a', label: 'A', markdown: TAG });
  const { node } = component;
  let isRead = false;

  // The class is first read to set up the editor, and then to tell which nodes are trusted
  Object.defineProperty(component, 'node', {
    /**
     * Get the node class.
     * @returns {any} Class.
     */
    get: () => (isRead ? /** Class of no node. */ class {} : node),
  });

  return Object.assign(component, {
    /**
     * Stop trusting the component.
     */
    distrust: () => {
      isRead = true;
    },
  });
};

/**
 * Render an editor.
 * @param {Record<string, any>} [args] Props.
 * @returns {Promise<{ props: Record<string, any>, screen: any, root: any, textArea: any }>} Props,
 * screen and text boxes.
 */
const setUp = async (args = {}) => {
  /** @type {Record<string, any>} */
  const props = $state({
    value: SOURCE,
    heldValue: undefined,
    pending: false,
    modes: ['rich-text', 'plain-text'],
    ...args,
  });

  const screen = await render(TextEditor, props);

  const root = await vi.waitFor(() => {
    const found = screen.container.querySelector('.lexical-root');

    expect(found?.textContent).toContain('a');

    return /** @type {any} */ (found);
  });

  return { props, screen, root, textArea: screen.container.querySelector('textarea') };
};

/**
 * Render an editor, and make a change that adds a tag that runs.
 * @param {Record<string, any>} [args] Props.
 * @returns {ReturnType<typeof setUp>} Result of {@link setUp}.
 */
const setUpWithMistake = async (args = {}) => {
  const component = /** @type {any} */ (createUntrustedComponent());
  const result = await setUp({ components: [component], ...args });

  component.distrust();
  result.root.__lexicalEditor.update(() => {
    getRoot().append(component.createNode());
  });
  await vi.waitFor(() => {
    expect(result.props.heldValue).toBeDefined();
  });

  return result;
};

/**
 * Paste a text as Markdown.
 * @param {any} root Editable root.
 * @param {string} text Text.
 */
const pasteAsMarkdown = async (root, text) => {
  await userEvent.click(root);

  const isMac = navigator.platform.startsWith('Mac');

  root.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'V',
      code: 'KeyV',
      shiftKey: true,
      metaKey: isMac,
      ctrlKey: !isMac,
      bubbles: true,
      cancelable: true,
    }),
  );

  const clipboardData = new DataTransfer();
  const event = new ClipboardEvent('paste', { bubbles: true, cancelable: true });

  clipboardData.setData('text/plain', text);
  // Firefox ignores `clipboardData` in the constructor
  Object.defineProperty(event, 'clipboardData', { value: clipboardData });
  root.dispatchEvent(event);
};

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('change held back', () => {
  it('stays in the editor, and the value stays as it was', async () => {
    const { props, screen, root } = await setUpWithMistake();

    expect(props.value).toBe(SOURCE);
    expect(props.heldValue).toBe(HELD);
    expect(props.pending).toBe(false);
    expect(root.textContent).toContain('A');
    expect(root.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByRole('alert').element().textContent).toContain('can’t be saved yet');
    // There’s nothing to agree to before the source has been seen
    expect(screen.getByRole('button', { name: 'Keep Code' }).query()).toBeNull();

    // Undoing the change is enough
    root.__lexicalEditor.update(() => {
      getRoot().getLastChild()?.remove();
    });
    await vi.waitFor(() => {
      expect(props.heldValue).toBeUndefined();
    });
    expect(props.value).toBe(SOURCE);
    expect(root.getAttribute('aria-invalid')).not.toBe('true');
    expect(screen.getByRole('alert').query()).toBeNull();
  });

  it('can be fixed in the source', async () => {
    const { props, screen, root, textArea } = await setUpWithMistake();

    await screen.getByRole('alert').getByRole('button', { name: 'Edit in Markdown' }).click();
    await vi.waitFor(() => {
      expect(document.activeElement).toBe(textArea);
    });
    expect(textArea.value).toBe(`${SOURCE}\n\n${TAG}`);
    expect(props.value).toBe(SOURCE);

    await userEvent.fill(textArea, `${TAG} b`);
    expect(props.heldValue).toBeDefined();
    expect(props.value).toBe(SOURCE);

    await userEvent.fill(textArea, `a \`${TAG}\` b`);
    await vi.waitFor(() => {
      expect(props.heldValue).toBeUndefined();
    });
    expect(props.value).toBe(`a \`${TAG}\` b`);

    await screen.getByRole('button', { name: 'Edit in Markdown' }).click();
    await vi.waitFor(() => {
      expect(root.textContent).toMatch(/ b$/);
    });
  });

  it('can be kept after looking at the source', async () => {
    const { props, screen, textArea } = await setUpWithMistake();

    await screen.getByRole('alert').getByRole('button', { name: 'Edit in Markdown' }).click();
    await screen.getByRole('button', { name: 'Keep Code' }).click();
    await vi.waitFor(() => {
      expect(props.heldValue).toBeUndefined();
    });
    expect(props.value).toBe(`${SOURCE}\n\n${TAG}`);
    expect(textArea.value).toBe(props.value);
  });

  it('is still held back after going back to the rich text mode', async () => {
    const { props, screen, root } = await setUpWithMistake({ modes: ['rich-text'] });

    expect(screen.getByRole('button', { name: 'Edit in Markdown' }).elements()).toHaveLength(1);
    await screen.getByRole('button', { name: 'Edit in Markdown' }).click();
    // There’s a way back even if only the rich text mode is enabled
    await screen.getByRole('button', { name: 'Edit in Markdown' }).click();
    await vi.waitFor(() => {
      expect(root.textContent).toContain('onerror');
    });
    await userEvent.click(root);
    await userEvent.keyboard('b');
    await sleep(300);
    expect(props.heldValue).toBeDefined();
    expect(props.value).toBe(SOURCE);
  });

  it('is dropped when the app sets a value', async () => {
    const { props, root } = await setUpWithMistake();

    props.value = 'new a';
    await vi.waitFor(() => {
      expect(root.textContent).toBe('new a');
      expect(props.heldValue).toBeUndefined();
    });
    expect(props.value).toBe('new a');
  });

  it('is dropped when the app clears it', async () => {
    const { props, root } = await setUpWithMistake();

    props.heldValue = undefined;
    await vi.waitFor(() => {
      expect(root.textContent).toBe(`a ${TAG}`);
    });
    expect(root.getAttribute('aria-invalid')).not.toBe('true');
    expect(props.value).toBe(SOURCE);
    expect(props.heldValue).toBeUndefined();
  });

  it('is kept when the editor is removed, but not passed on as the value', async () => {
    const { props, screen } = await setUpWithMistake();

    await screen.unmount();
    await sleep(50);
    expect(props.value).toBe(SOURCE);
    expect(props.heldValue).toBe(HELD);
    expect(props.pending).toBe(false);
  });

  it('is passed on if it’s made right before the editor is removed', async () => {
    const component = /** @type {any} */ (createUntrustedComponent());
    const { props, screen, root } = await setUp({ components: [component] });

    component.distrust();
    root.__lexicalEditor.update(
      () => {
        getRoot().append(component.createNode());
      },
      { discrete: true },
    );
    await screen.unmount();
    await sleep(50);
    expect(props.value).toBe(SOURCE);
    expect(props.heldValue).toBe(HELD);
  });

  it('is cleared if it’s fixed right before the editor is removed', async () => {
    const { props, screen, root } = await setUpWithMistake();

    root.__lexicalEditor.update(
      () => {
        getRoot()
          .getLastChild()
          ?.replace(createParagraphNode().append(createTextNode('b')));
      },
      { discrete: true },
    );
    await screen.unmount();
    await sleep(50);
    expect(props.value).toBe(`${SOURCE}\n\nb`);
    expect(props.heldValue).toBeUndefined();
  });

  it.each([
    ['format', { format: 'mdx' }],
    ['syntax', { syntax: mdxSyntax }],
  ])('isn’t there for text typed in MDX with an HTML comment: %s', async (_name, args) => {
    const { props, root } = await setUp({ value: '<!-- b -->\n\na', ...args });

    await userEvent.click([...root.querySelectorAll('p')].at(-1));
    await userEvent.keyboard('{End}c');
    await vi.waitFor(() => {
      expect(props.value).toBe('<!-- b -->\n\nac');
    });
    expect(props.heldValue).toBeUndefined();
  });

  it('isn’t there for a tag typed as text', async () => {
    const { props, root } = await setUp();

    await userEvent.click(root);
    await userEvent.keyboard('{Enter}<script>');
    await vi.waitFor(() => {
      expect(props.value).toContain('script');
    });
    expect(props.heldValue).toBeUndefined();
  });
});

describe('held value given by the app', () => {
  it('is shown with the message, and can be fixed', async () => {
    const { props, screen, root, textArea } = await setUp({ heldValue: HELD });

    await vi.waitFor(() => {
      expect(root.textContent).toContain(`${TAG}${TAG}`);
    });
    expect(props.value).toBe(SOURCE);
    expect(props.heldValue).toBe(HELD);

    // A change elsewhere doesn’t let it through
    await userEvent.click(root);
    await userEvent.keyboard('{ControlOrMeta>}a{/ControlOrMeta}{ArrowRight}b');
    await vi.waitFor(() => {
      expect(props.heldValue).toBe(`${HELD}b`);
    });
    expect(props.value).toBe(SOURCE);

    await screen.getByRole('alert').getByRole('button', { name: 'Edit in Markdown' }).click();
    await userEvent.fill(textArea, `${SOURCE} c`);
    await vi.waitFor(() => {
      expect(props.heldValue).toBeUndefined();
    });
    expect(props.value).toBe(`${SOURCE} c`);
  });

  it('is shown in the plain text mode', async () => {
    const props = $state({
      value: SOURCE,
      heldValue: HELD,
      modes: /** @type {any} */ (['plain-text']),
    });

    const screen = await render(TextEditor, props);

    await vi.waitFor(() => {
      expect(screen.container.querySelector('textarea')?.value).toBe(HELD);
    });
    expect(props.value).toBe(SOURCE);
    await screen.getByRole('button', { name: 'Keep Code' }).click();
    await vi.waitFor(() => {
      expect(props.value).toBe(HELD);
    });
    expect(props.heldValue).toBeUndefined();
  });

  it('goes along with another value, like for another locale', async () => {
    const { props, root } = await setUpWithMistake();

    Object.assign(props, { value: 'b', heldValue: undefined });
    await vi.waitFor(() => {
      expect(root.textContent).toBe('b');
    });
    await sleep(300);
    expect({ ...props }).toMatchObject({ value: 'b', heldValue: undefined });

    Object.assign(props, { value: SOURCE, heldValue: HELD });
    await vi.waitFor(() => {
      expect(root.textContent).toContain(`${TAG}${TAG}`);
    });
    await sleep(300);
    expect({ ...props }).toMatchObject({ value: SOURCE, heldValue: HELD });

    Object.assign(props, { value: 'c', heldValue: `c ${TAG}` });
    await vi.waitFor(() => {
      expect(root.textContent).toBe(`c ${TAG}`);
    });
    await sleep(300);
    expect({ ...props }).toMatchObject({ value: 'c', heldValue: `c ${TAG}` });
  });

  it.each([
    ['empty', ''],
    ['the value itself', SOURCE],
  ])('is ignored if it’s %s', async (_label, heldValue) => {
    const { props, screen } = await setUp({ heldValue });

    await vi.waitFor(() => {
      expect(props.heldValue).toBeUndefined();
    });
    expect(props.value).toBe(SOURCE);
    expect(screen.getByRole('alert').query()).toBeNull();
  });
});

describe('code pasted as MDX', () => {
  it('is only used if the user agrees to it', async () => {
    const { props, screen, root } = await setUp({ format: 'mdx', value: 'a' });

    await pasteAsMarkdown(root, '<B c={d()} />');
    await vi.waitFor(() => {
      expect(props.heldValue).toBeDefined();
    });
    expect(props.value).toBe('a');
    expect(screen.getByRole('alert').element().textContent).toContain('you pasted');

    await screen.getByRole('button', { name: 'Keep Code' }).click();
    await vi.waitFor(() => {
      expect(props.heldValue).toBeUndefined();
    });
    expect(props.value).toContain('<B c={d()} />');

    // Later changes are fine as well
    await userEvent.keyboard('e');
    await vi.waitFor(() => {
      expect(props.value).toContain('e');
      expect(props.pending).toBe(false);
    });
    expect(props.heldValue).toBeUndefined();
  });

  it('is used right away if it’s only text', async () => {
    const { props, root } = await setUp({ format: 'mdx', value: 'a' });

    await pasteAsMarkdown(root, ' *b*');
    await vi.waitFor(() => {
      expect(props.value).toContain('_b_');
    });
    expect(props.heldValue).toBeUndefined();
  });

  it('has nothing to do with an equation', async () => {
    const { props, root } = await setUp({ format: 'mdx', value: 'a', math: true });

    await userEvent.click(root);
    await userEvent.keyboard('{End} $\\frac{{b}{{c}$ d');
    await vi.waitFor(() => {
      expect(props.value).toBe('a $\\frac{b}{c}$ d');
    });
    expect(props.heldValue).toBeUndefined();
  });
});

it('ties the message to the text box, and keeps it in view', async () => {
  const { screen, root, textArea } = await setUpWithMistake({
    value: Array(100).fill('a').join('\n\n'),
  });

  const message = /** @type {HTMLElement} */ (screen.container.querySelector('.held-change'));
  const toolbar = /** @type {HTMLElement} */ (screen.container.querySelector('[role="toolbar"]'));
  const { id } = /** @type {HTMLElement} */ (message.querySelector('[role="alert"]'));

  expect(id).toBeTruthy();
  expect(root.getAttribute('aria-errormessage')).toBe(id);
  expect(textArea?.getAttribute('aria-errormessage')).toBe(id);

  root.lastElementChild?.scrollIntoView({ block: 'end' });
  await vi.waitFor(() => {
    expect(root.getBoundingClientRect().top).toBeLessThan(-100);
    expect(message.getBoundingClientRect().top).toBeCloseTo(
      toolbar.getBoundingClientRect().bottom,
      0,
    );
  });
});

it('leaves the value alone in a read-only editor even if what was held back is safe', async () => {
  const { props } = await setUp({ value: 'a', heldValue: 'a b', readonly: true });

  await sleep(500);
  expect(props.value).toBe('a');
  expect(props.heldValue).toBe('a b');
});

it('moves what was held back to the value once it can be edited, if it’s safe', async () => {
  const { props, screen } = await setUp({ value: 'a', heldValue: 'a b', disabled: true });

  await sleep(500);
  expect(props.heldValue).toBe('a b');

  props.disabled = false;
  await vi.waitFor(() => {
    expect(props.value).toBe('a b');
    expect(props.heldValue).toBeUndefined();
  });
  expect(screen.container.querySelector('[role="alert"]')).toBeNull();
});

it.each([
  ['a b', { value: 'a b', heldValue: undefined }],
  [HELD, { value: SOURCE, heldValue: HELD }],
])('checks what was held back in the plain text mode as well: %j', async (heldValue, expected) => {
  /** @type {Record<string, any>} */
  const props = $state({ value: SOURCE, heldValue, modes: ['plain-text'] });

  await render(TextEditor, props);
  await sleep(500);
  expect(props).toMatchObject(expected);
});
