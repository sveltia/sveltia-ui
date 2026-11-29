import { afterEach, describe, expect, it } from 'vitest';
import { shouldAllowContextMenu } from './app-shell.js';

describe('shouldAllowContextMenu', () => {
  afterEach(() => {
    delete document.documentElement.dataset.env;
    document.body.innerHTML = '';
    globalThis.getSelection()?.removeAllRanges();
  });

  it('should block the menu on ordinary elements', () => {
    const div = document.createElement('div');
    const button = document.createElement('button');

    expect(shouldAllowContextMenu(div)).toBe(false);
    expect(shouldAllowContextMenu(button)).toBe(false);
    expect(shouldAllowContextMenu(null)).toBe(false);
    expect(shouldAllowContextMenu(document)).toBe(false);
  });

  it('should allow the menu on text fields', () => {
    const input = document.createElement('input');
    const textarea = document.createElement('textarea');

    expect(shouldAllowContextMenu(input)).toBe(true);
    expect(shouldAllowContextMenu(textarea)).toBe(true);
  });

  it('should block the menu on inputs that hold no text', () => {
    ['checkbox', 'radio', 'button', 'submit', 'range', 'color', 'file'].forEach((type) => {
      const input = document.createElement('input');

      input.type = type;
      expect(shouldAllowContextMenu(input)).toBe(false);
    });
  });

  it('should allow the menu on every text input type', () => {
    ['text', 'search', 'url', 'tel', 'email', 'password', 'number', 'TEXT', 'unknown'].forEach(
      (type) => {
        const input = document.createElement('input');

        input.setAttribute('type', type);
        expect(shouldAllowContextMenu(input)).toBe(true);
      },
    );
  });

  it('should allow the menu within a rich text editor', () => {
    document.body.innerHTML =
      '<div role="textbox" contenteditable="true"><p><strong>text</strong></p></div>';

    expect(shouldAllowContextMenu(document.querySelector('strong'))).toBe(true);
  });

  it('should allow the menu on selected text only', () => {
    document.body.innerHTML =
      '<div class="shell" style="user-select: none">' +
      '<p style="user-select: text"><span>Saved</span> <button>Undo</button></p>' +
      '<p style="user-select: text">Other</p>' +
      '</div>';

    const shell = /** @type {HTMLElement} */ (document.querySelector('.shell'));
    const message = /** @type {HTMLElement} */ (document.querySelector('p'));
    const span = /** @type {HTMLElement} */ (document.querySelector('span'));
    const button = /** @type {HTMLElement} */ (document.querySelector('button'));
    const other = /** @type {HTMLElement} */ (document.querySelector('p:last-child'));

    button.style.userSelect = 'none';
    expect(shouldAllowContextMenu(span)).toBe(false);
    globalThis.getSelection()?.selectAllChildren(message);
    expect(shouldAllowContextMenu(span)).toBe(true);
    expect(shouldAllowContextMenu(message)).toBe(true);
    // An unselectable control within the selection, and the background around it
    expect(shouldAllowContextMenu(button)).toBe(false);
    expect(shouldAllowContextMenu(shell)).toBe(false);
    // Text outside the selection
    expect(shouldAllowContextMenu(other)).toBe(false);
  });

  it('should allow the menu on a long press on selectable text only', () => {
    document.body.innerHTML =
      '<div style="user-select: none"><p style="user-select: text">Saved</p><span>Label</span>' +
      '</div>';

    const paragraph = /** @type {HTMLElement} */ (document.querySelector('p'));
    const label = /** @type {HTMLElement} */ (document.querySelector('span'));

    expect(shouldAllowContextMenu(paragraph, { touch: true })).toBe(true);
    expect(shouldAllowContextMenu(paragraph)).toBe(false);
    expect(shouldAllowContextMenu(label, { touch: true })).toBe(false);
  });

  it('should block the menu on media within selectable text', () => {
    document.body.innerHTML =
      '<p style="user-select: text">Saved <img alt=""> <svg><rect></rect></svg></p>';

    const paragraph = /** @type {HTMLElement} */ (document.querySelector('p'));

    expect(shouldAllowContextMenu(document.querySelector('img'), { touch: true })).toBe(false);
    expect(shouldAllowContextMenu(document.querySelector('rect'), { touch: true })).toBe(false);
    globalThis.getSelection()?.selectAllChildren(paragraph);
    expect(shouldAllowContextMenu(document.querySelector('img'))).toBe(false);
    expect(shouldAllowContextMenu(paragraph)).toBe(true);
  });

  it('should allow the menu on selected text outside an app shell', () => {
    document.body.innerHTML = '<p>Saved</p>';

    const paragraph = /** @type {HTMLElement} */ (document.querySelector('p'));

    globalThis.getSelection()?.selectAllChildren(paragraph);
    expect(shouldAllowContextMenu(paragraph)).toBe(true);
  });

  it('should block the menu within a read-only textbox', () => {
    document.body.innerHTML = '<div role="textbox"><p><strong>text</strong></p></div>';

    expect(shouldAllowContextMenu(document.querySelector('strong'))).toBe(false);
  });

  it('should allow the menu anywhere in developer mode', () => {
    document.documentElement.dataset.env = 'dev';

    expect(shouldAllowContextMenu(document.createElement('div'))).toBe(true);
  });
});
