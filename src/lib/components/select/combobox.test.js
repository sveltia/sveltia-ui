import { describe, expect, it } from 'vitest';
import { canCompleteInline, findCompletion, getEditableKeyAction } from './combobox.js';

/**
 * Get what a key does, from the defaults below overridden by the given arguments.
 * @param {Partial<Parameters<typeof getEditableKeyAction>[0]>} args Arguments.
 * @returns {ReturnType<typeof getEditableKeyAction>} Result.
 */
const press = (args) =>
  getEditableKeyAction({
    key: 'a',
    altKey: false,
    expanded: true,
    hasVisualFocus: false,
    hasOptions: true,
    ...args,
  });

describe('getEditableKeyAction', () => {
  it('should expand and collapse with Alt and the vertical arrows', () => {
    expect(press({ key: 'ArrowDown', altKey: true, expanded: false })).toEqual({
      action: 'expand',
      consume: true,
    });
    expect(press({ key: 'ArrowUp', altKey: true })).toEqual({ action: 'collapse', consume: true });
  });

  it('should move the visual focus with the vertical arrows', () => {
    expect(press({ key: 'ArrowDown' })).toEqual({ action: 'move', consume: true });
    expect(press({ key: 'ArrowUp', expanded: false })).toEqual({
      action: 'expand-and-move',
      consume: true,
    });
  });

  it('should keep the vertical arrows with nothing to show', () => {
    expect(press({ key: 'ArrowDown', expanded: false, hasOptions: false })).toEqual({
      action: undefined,
      consume: true,
    });
    expect(press({ key: 'ArrowDown', altKey: true, expanded: false, hasOptions: false })).toEqual({
      action: undefined,
      consume: true,
    });
  });

  it('should leave the other keys alone while collapsed or with Alt', () => {
    expect(press({ key: 'Escape', expanded: false })).toEqual({ consume: false });
    expect(press({ key: 'Enter', altKey: true })).toEqual({ consume: false });
  });

  it('should handle Tab, Escape and Enter while expanded', () => {
    expect(press({ key: 'Tab' })).toEqual({ action: 'leave', consume: false });
    expect(press({ key: 'Escape' })).toEqual({ action: 'dismiss', consume: true });
    expect(press({ key: 'Enter', hasVisualFocus: true })).toEqual({
      action: 'pick',
      consume: true,
    });
    expect(press({ key: 'Enter' })).toEqual({ action: 'close', consume: false });
  });

  it('should take the visual focus back with the keys moving the caret', () => {
    ['ArrowLeft', 'ArrowRight', 'Home', 'End'].forEach((key) => {
      expect(press({ key })).toEqual({ action: 'caret', consume: false });
    });
  });

  it('should leave a printable key to the text field', () => {
    expect(press({ key: 'a' })).toEqual({ consume: false });
  });
});

describe('canCompleteInline', () => {
  it('should complete a character typed at the end', () => {
    expect(canCompleteInline({ inputType: 'insertText', text: 'ab', caret: 2 })).toBe(true);
  });

  it('should not complete anything else', () => {
    expect(canCompleteInline({ inputType: 'insertText', text: 'ab', caret: 1 })).toBe(false);
    expect(canCompleteInline({ inputType: 'insertText', text: '', caret: 0 })).toBe(false);
    expect(canCompleteInline({ inputType: 'deleteContentBackward', text: 'a', caret: 1 })).toBe(
      false,
    );
    expect(canCompleteInline({ inputType: 'insertFromPaste', text: 'ab', caret: 2 })).toBe(false);
    expect(canCompleteInline({ inputType: 'insertCompositionText', text: 'ab', caret: 2 })).toBe(
      false,
    );
  });
});

describe('findCompletion', () => {
  const labels = ['Apple', 'Apricot', 'Banana'];

  it('should find the first label starting with the text, ignoring case', () => {
    expect(findCompletion(labels, 'ap')).toBe('Apple');
    expect(findCompletion(labels, 'APR')).toBe('Apricot');
    expect(findCompletion(labels, 'banana')).toBe('Banana');
  });

  it('should find nothing for a text no label starts with', () => {
    expect(findCompletion(labels, 'nan')).toBeUndefined();
  });
});
