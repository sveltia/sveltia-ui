// @vitest-environment node
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import TextEditor from '../text-editor.svelte';

describe('BlockHandle', () => {
  it('leaves the browser alone while the editor is rendered on the server', () => {
    expect(() => render(TextEditor, { props: { value: 'Alpha' } }).body).not.toThrow();
  });
});
