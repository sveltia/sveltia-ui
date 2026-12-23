import { describe, expect, it } from 'vitest';

import { getUiAssetURL, UI_CDN_BASE_URL } from './cdn.js';
import { UI_VERSION } from './version.js';

describe('getUiAssetURL', () => {
  it('pins a file of this package to its version', () => {
    expect(UI_CDN_BASE_URL).toBe('https://unpkg.com/@sveltia/ui');
    expect(getUiAssetURL('dist/src/shiki-engine.js')).toBe(
      `https://unpkg.com/@sveltia/ui@${UI_VERSION}/dist/src/shiki-engine.js`,
    );
  });
});
