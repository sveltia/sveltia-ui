import { afterEach, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import FontLinks from './font-links.svelte';
import {
  FONTS,
  getCDNFontURL,
  getFontFaceDescriptors,
  getFontFileName,
  setFontURLs,
} from './fonts.js';

/**
 * A Fontsource file served by the test server, standing in for a self-hosted font.
 */
const LOCAL_FONT_URL =
  '/node_modules/@fontsource/noto-sans-mono/files/noto-sans-mono-latin-400-normal.woff2';

/**
 * Get the font faces declared for the given family, by `@font-face` rules or registered with
 * `setFontURLs()`.
 * @param {string} family Font family.
 * @param {string} [style] Font style. All the styles by default.
 * @param {FontFace[]} [faces] Font faces to look in. All the document’s faces by default.
 * @returns {FontFace[]} Font faces.
 */
const getFontFaces = (family, style, faces = [...document.fonts]) =>
  faces.filter(
    (face) =>
      // Chrome quotes the family name of a face created with the `FontFace` constructor
      face.family.replace(/^"(.*)"$/, '$1') === family && (!style || face.style === style),
  );

/**
 * Register self-hosted fonts with `setFontURLs()`. Unlike the `@font-face` rule faces, which
 * persist between tests, the faces registered can’t have been loaded by the page on its own, so
 * their statuses only reflect the test.
 * @param {Record<string, string>} urls URLs keyed with the Fontsource file name.
 * @returns {FontFace[]} Font faces registered.
 */
const registerFontURLs = (urls) => {
  const facesBefore = new Set(document.fonts);

  setFontURLs(urls);

  return [...document.fonts].filter((face) => !facesBefore.has(face));
};

afterEach(() => {
  setFontURLs({});
});

it('declares the fonts as defined in `fonts.js`', async () => {
  const screen = await render(FontLinks);

  const cssText = [...document.styleSheets]
    .flatMap((sheet) => [...sheet.cssRules])
    .map((rule) => rule.cssText)
    .join('\n');

  FONTS.forEach((font) => {
    const [cssFace] = getFontFaces(font.family, font.style ?? 'normal');
    // Let the browser normalize the descriptors, e.g. the Unicode range, for comparison
    const expected = new FontFace(font.family, 'url(x)', getFontFaceDescriptors(font));

    expect(cssText).toContain(getCDNFontURL(font));
    expect(cssFace.weight).toBe(expected.weight);
    expect(cssFace.display).toBe(expected.display);
    // WebKit serializes the range of a face created with the `FontFace` constructor in lowercase
    expect(cssFace.unicodeRange.toUpperCase()).toBe(expected.unicodeRange.toUpperCase());
    // `sizeAdjust` isn’t in the TypeScript DOM types yet. Firefox serializes the initial value of
    // a face declared by a `@font-face` rule as `normal` rather than `100%`
    expect(/** @type {any} */ (cssFace).sizeAdjust.replace('normal', '100%')).toBe(
      /** @type {any} */ (expected).sizeAdjust,
    );
  });

  screen.unmount();
});

it('renders with a self-hosted font instead of the CDN one', async () => {
  // Give each font its own URL, because WebKit shares a loaded file between the faces using it
  const registeredFaces = registerFontURLs(
    Object.fromEntries(
      FONTS.map((font) => [getFontFileName(font), `${LOCAL_FONT_URL}?${font.cdnId}`]),
    ),
  );

  const screen = await render(FontLinks);
  const span = Object.assign(document.createElement('span'), { textContent: 'abc' });

  span.style.fontFamily = "'Noto Sans Mono'";
  document.body.append(span);

  const faces = getFontFaces('Noto Sans Mono');

  // The page may have loaded the other fonts from the CDN on its own, e.g. for other tests, and
  // their files can show up in the resource timeline at any time
  const otherCDNFontURLs = FONTS.filter((font) => font.family !== 'Noto Sans Mono').map(
    (font) => new URL(getCDNFontURL(font)).href,
  );

  /**
   * Get the URLs of the font files fetched so far, except the other fonts’ CDN files.
   * @returns {string[]} URLs.
   */
  const getFetchedFonts = () =>
    performance
      .getEntriesByType('resource')
      .map(({ name }) => name)
      .filter(
        (name) => new URL(name).pathname.endsWith('.woff2') && !otherCDNFontURLs.includes(name),
      );

  // Both the `@font-face` rule and the registered face match, but the browser only loads the
  // latter, which was defined last, to render the text
  expect(faces).toHaveLength(2);
  await expect.poll(() => faces.filter(({ status }) => status === 'loaded')).toHaveLength(1);
  expect(faces.filter(({ status }) => status === 'unloaded')).toHaveLength(1);
  // The resource entry may be recorded a little after the face is loaded
  await expect
    .poll(getFetchedFonts)
    .toEqual([new URL(`${LOCAL_FONT_URL}?noto-sans-mono`, window.location.href).href]);
  // A self-hosted font that isn’t used isn’t loaded either. The `@font-face` rule faces are left
  // out, because the page may have loaded them from the CDN on its own
  expect(
    getFontFaces('Source Sans 3', undefined, registeredFaces).map(({ status }) => status),
  ).toEqual(['unloaded', 'unloaded']);

  span.remove();
  screen.unmount();
});

it('renders italic text with the italic face rather than a synthesized one', async () => {
  const url = '/node_modules/@fontsource-variable/source-sans-3/files';

  const registeredFaces = registerFontURLs({
    'source-sans-3-latin-wght-normal.woff2': `${url}/source-sans-3-latin-wght-normal.woff2`,
    'source-sans-3-latin-wght-italic.woff2': `${url}/source-sans-3-latin-wght-italic.woff2`,
  });

  const screen = await render(FontLinks);
  const em = Object.assign(document.createElement('em'), { textContent: 'abc' });

  em.style.fontFamily = "'Source Sans 3'";
  document.body.append(em);

  // Only the registered faces are checked, because the page may have loaded the `@font-face` rule
  // faces from the CDN on its own
  await expect
    .poll(() =>
      getFontFaces('Source Sans 3', 'italic', registeredFaces).map(({ status }) => status),
    )
    .toEqual(['loaded']);
  expect(
    getFontFaces('Source Sans 3', 'normal', registeredFaces).map(({ status }) => status),
  ).toEqual(['unloaded']);

  em.remove();
  screen.unmount();
});

it('warns when a self-hosted font fails to load', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  // A file that isn’t a font; a missing one would be handed over to SvelteKit, which fails to
  // render a 404 page in the test server
  const url = '/node_modules/@fontsource/noto-sans-mono/package.json';

  setFontURLs({ 'noto-sans-mono-latin-400-normal.woff2': url });

  const screen = await render(FontLinks);
  const span = Object.assign(document.createElement('span'), { textContent: 'abc' });

  span.style.fontFamily = "'Noto Sans Mono'";
  document.body.append(span);

  await expect
    .poll(() => warn.mock.calls)
    .toEqual([
      [`Failed to load the Noto Sans Mono font from ${url}. A fallback font is used instead.`],
    ]);

  span.remove();
  screen.unmount();
  warn.mockRestore();
});
