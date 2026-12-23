import { describe, expect, it, vi } from 'vitest';

/**
 * Import a fresh copy of the loader, which keeps the active loader in module state.
 * @returns {Promise<any>} Freshly imported loader module.
 */
const importLoader = async () => {
  vi.resetModules();

  return import('./loader.js');
};

describe('emoji data loader', () => {
  it('provides a loader by default', async () => {
    const { getEmojiDataLoader } = await importLoader();

    expect(getEmojiDataLoader()).toBeTypeOf('function');
  });

  it('replaces the loader', async () => {
    const { getEmojiDataLoader, setEmojiDataLoader } = await importLoader();
    const loader = vi.fn();

    setEmojiDataLoader(loader);

    expect(getEmojiDataLoader()).toBe(loader);
  });

  it('pins the data to this package’s version', async () => {
    const { getEmojiDataURL } = await importLoader();
    const { UI_VERSION } = await import('../../services/version.js');

    expect(getEmojiDataURL()).toBe(
      `https://unpkg.com/@sveltia/ui@${UI_VERSION}/dist/src/components/emoji/generated.js`,
    );
  });
});
