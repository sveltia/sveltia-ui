import { afterEach, beforeEach, describe, expect, it } from 'vitest';

/**
 * Tokens an app can rely on and override. Renaming or removing any of these is a breaking change.
 */
const PUBLIC_COLOR_TOKENS = [
  'accent',
  'accent-active',
  'accent-border',
  'accent-hover',
  'accent-text',
  'background',
  'background-active',
  'background-content',
  'background-hover',
  'background-secondary',
  'background-selected',
  'background-tertiary',
  'border',
  'border-secondary',
  'border-strong',
  'error-background',
  'error-border',
  'error-text',
  'info-background',
  'info-border',
  'info-text',
  'neutral',
  'on-accent',
  'success-background',
  'success-border',
  'success-text',
  'text',
  'text-secondary',
  'text-strong',
  'text-tertiary',
  'warning-background',
  'warning-border',
  'warning-text',
].map((name) => `--sui-color-${name}`);

const PUBLIC_OTHER_TOKENS = [
  '--sui-border-radius-lg',
  '--sui-border-radius-md',
  '--sui-border-radius-sm',
  '--sui-font-family-body',
  '--sui-font-family-heading',
  '--sui-font-family-monospace',
  '--sui-font-size-2xl',
  '--sui-font-size-3xl',
  '--sui-font-size-lg',
  '--sui-font-size-md',
  '--sui-font-size-sm',
  '--sui-font-size-xl',
  '--sui-font-size-xs',
];

const root = document.documentElement;

const context = /** @type {OffscreenCanvasRenderingContext2D} */ (
  new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })
);

/** @type {HTMLElement} */
let probe;
/** @type {HTMLStyleElement} */
let styleElement;

/**
 * Resolve a token to the 8-bit RGB channels painted on the screen.
 * @param {string} name Token name.
 * @returns {number[]} Red, green and blue channels.
 */
const getColor = (name) => {
  probe.style.color = `var(${name})`;
  context.fillStyle = getComputedStyle(probe).color;
  context.fillRect(0, 0, 1, 1);

  return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);
};

/**
 * Get the relative luminance of a colour.
 * @param {number[]} channels Red, green and blue channels.
 * @returns {number} Luminance.
 * @see https://www.w3.org/TR/WCAG22/#dfn-relative-luminance
 */
const getLuminance = (channels) => {
  const [r, g, b] = channels.map((channel) => {
    const value = channel / 255;

    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });

  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/**
 * Get the contrast ratio between two tokens.
 * @param {string} foreground Token name.
 * @param {string} background Token name.
 * @returns {number} Contrast ratio.
 */
const getContrast = (foreground, background) => {
  const [light, dark] = [foreground, background]
    .map((name) => getLuminance(getColor(name)))
    .sort((a, b) => b - a);

  return (light + 0.05) / (dark + 0.05);
};

// Colours covering the RGB cube, including black and white, and greys around the point where the
// label turns from white to black
const LEVELS = [0, 85, 170, 255];

const SEEDS = [
  ...LEVELS.flatMap((r) => LEVELS.flatMap((g) => LEVELS.map((b) => `rgb(${r} ${g} ${b})`))),
  ...[105, 112, 117, 118, 124, 131].map((level) => `rgb(${level} ${level} ${level})`),
];

describe('design tokens', () => {
  beforeEach(() => {
    styleElement = document.createElement('style');
    probe = document.createElement('i');
    // The global transition duration would otherwise make the color a step behind
    probe.style.setProperty('transition', 'none', 'important');
    document.head.append(styleElement);
    document.body.append(probe);
    root.dataset.contrast = 'no-preference';
  });

  afterEach(() => {
    styleElement.remove();
    delete root.dataset.theme;
    delete root.dataset.contrast;
    root.removeAttribute('style');
  });

  it('should define the public tokens', () => {
    const styles = getComputedStyle(root);

    const missing = [...PUBLIC_COLOR_TOKENS, ...PUBLIC_OTHER_TOKENS].filter(
      (name) => !styles.getPropertyValue(name),
    );

    expect(missing).toEqual([]);
  });

  it.each(['light', 'dark'])('should define valid colors in the %s theme', (theme) => {
    root.dataset.theme = theme;

    const invalid = PUBLIC_COLOR_TOKENS.filter((name) => {
      // An invalid color falls back to the inherited one
      probe.style.color = `var(${name})`;
      document.body.style.color = 'rgb(1, 2, 3)';

      return getComputedStyle(probe).color === 'rgb(1, 2, 3)';
    });

    document.body.removeAttribute('style');
    expect(invalid).toEqual([]);
  });

  it('should keep the default accent as it is where it has enough contrast', () => {
    root.dataset.theme = 'light';
    expect(getColor('--sui-color-accent')).toEqual([20, 102, 184]);
    expect(getColor('--sui-color-accent-text')).toEqual([20, 102, 184]);
    expect(getColor('--sui-color-accent-border')).toEqual([20, 102, 184]);
    expect(getColor('--sui-color-on-accent')).toEqual([255, 255, 255]);
    root.dataset.theme = 'dark';
    expect(getColor('--sui-color-accent')).toEqual([0, 102, 204]);
    expect(getColor('--sui-color-accent-text')).toEqual([51, 153, 255]);
    // Slightly lighter, as the accent is just under 3:1 against the secondary background
    expect(getColor('--sui-color-accent-border')).not.toEqual([0, 102, 204]);
    expect(getContrast('--sui-color-accent-border', '--sui-color-accent')).toBeLessThan(1.1);
    expect(getColor('--sui-color-on-accent')).toEqual([255, 255, 255]);
  });

  // A little tolerance is for rounding to 8-bit channels
  it.each([
    { theme: 'light', contrast: 'no-preference', text: 4.45, border: 2.95 },
    { theme: 'dark', contrast: 'no-preference', text: 4.45, border: 2.95 },
    { theme: 'light', contrast: 'more', text: 6.95, border: 2.95 },
    { theme: 'dark', contrast: 'more', text: 6.95, border: 2.95 },
  ])(
    'should keep any accent color legible in the $theme theme with the contrast: $contrast',
    ({ theme, contrast, text, border }) => {
      root.dataset.theme = theme;
      root.dataset.contrast = contrast;

      const failures = SEEDS.filter((seed) => {
        root.style.setProperty('--sui-color-accent', seed);

        return (
          getContrast('--sui-color-on-accent', '--sui-color-accent') < 4.5 ||
          getContrast('--sui-color-on-accent', '--sui-color-accent-hover') < 4.45 ||
          getContrast('--sui-color-on-accent', '--sui-color-accent-active') < 4.45 ||
          getContrast('--sui-color-accent-text', '--sui-color-background-secondary') < text ||
          getContrast('--sui-color-accent-border', '--sui-color-background-secondary') < border
        );
      });

      expect(failures).toEqual([]);
    },
  );

  it.each(['light', 'dark'])(
    'should keep the text legible with any neutral color in the %s theme',
    (theme) => {
      root.dataset.theme = theme;

      const failures = SEEDS.filter((seed) => {
        root.style.setProperty('--sui-color-neutral', seed);

        return (
          getContrast('--sui-color-text', '--sui-color-background-secondary') < 7 ||
          getContrast('--sui-color-text-secondary', '--sui-color-background-secondary') < 4.5 ||
          getContrast('--sui-color-accent-text', '--sui-color-background-secondary') < 4.45
        );
      });

      expect(failures).toEqual([]);
    },
  );

  it('should be overridden by a plain `:root` rule in any theme', () => {
    styleElement.textContent = ':root { --sui-color-accent: rgb(255 204 0) }';

    ['light', 'dark'].forEach((theme) => {
      root.dataset.theme = theme;
      expect(getColor('--sui-color-accent')).toEqual([255, 204, 0]);
      // The derived tokens follow
      expect(getColor('--sui-color-on-accent')).toEqual([0, 0, 0]);
    });
  });

  it('should be overridden by the `sui.theme` layer, with a color for each theme', () => {
    styleElement.textContent = `
      @layer sui.theme { :root { --sui-color-accent: light-dark(rgb(1 2 3), rgb(4 5 6)) } }
    `;

    root.dataset.theme = 'light';
    expect(getColor('--sui-color-accent')).toEqual([1, 2, 3]);
    root.dataset.theme = 'dark';
    expect(getColor('--sui-color-accent')).toEqual([4, 5, 6]);
  });

  it('should keep the selected theme even if the page has a color scheme', () => {
    styleElement.textContent = 'html { color-scheme: light dark }';
    root.dataset.theme = 'dark';
    expect(getComputedStyle(root).colorScheme).toBe('dark');
    root.dataset.theme = 'light';
    expect(getComputedStyle(root).colorScheme).toBe('light');
  });

  it('should derive the other corner radii from the medium one', () => {
    root.style.setProperty('--sui-border-radius-md', '8px');
    probe.style.borderRadius = 'var(--sui-control-sm-border-radius)';
    expect(getComputedStyle(probe).borderTopLeftRadius).toBe('6px');
    probe.style.borderRadius = 'var(--sui-button-lg-border-radius)';
    expect(getComputedStyle(probe).borderTopLeftRadius).toBe('10px');
    // A checkbox stays a rounded square
    root.style.setProperty('--sui-border-radius-md', '20px');
    probe.style.borderRadius = 'var(--sui-checkbox-border-radius)';
    expect(getComputedStyle(probe).borderTopLeftRadius).toBe('5px');
  });
});
