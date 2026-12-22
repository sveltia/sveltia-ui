import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import SecretInput from './secret-input.svelte';

// CSS support is detected once, when the component is first imported, so it’s stubbed before that,
// in a test file of its own
vi.hoisted(() => {
  vi.spyOn(CSS, 'supports').mockReturnValue(false);
});

describe('SecretInput without CSS masking', () => {
  it('falls back to a password field', async () => {
    const screen = await render(SecretInput, { value: 'secret', type: 'text' });
    const input = /** @type {HTMLInputElement} */ (screen.container.querySelector('input'));

    expect(input.type).toBe('password');
    await screen.getByRole('button', { name: 'Show Secret' }).click();
    expect(input.type).toBe('text');
    await screen.getByRole('button', { name: 'Hide Secret' }).click();
    expect(input.type).toBe('password');
  });
});
