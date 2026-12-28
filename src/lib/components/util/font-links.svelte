<!--
  @component
  Load the web fonts used by the components from the Fontsource CDN. The `@font-face` rules are
  static, so they end up in the app’s stylesheet; fonts set with `setFontURLs()`, e.g. by
  `@sveltia/ui/self-hosted`, take precedence over them. See `fonts.js` for the definitions, which a
  test keeps in sync with the rules. There’s no `preconnect` hint: the rules and the text using the
  fonts are rendered at the same time, so it wouldn’t start the connection any earlier.
-->
<style>
  /* https://fontsource.org/fonts/source-sans-3/cdn */
  @font-face {
    font-family: 'Source Sans 3';
    font-style: normal;
    font-display: swap;
    font-weight: 200 900;
    src: url(https://cdn.jsdelivr.net/fontsource/fonts/source-sans-3:vf@6.0.1/latin-wght-normal.woff2)
      format('woff2-variations');
    unicode-range:
      U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329,
      U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD;
    size-adjust: 110%;
  }

  @font-face {
    font-family: 'Source Sans 3';
    font-style: italic;
    font-display: swap;
    font-weight: 200 900;
    src: url(https://cdn.jsdelivr.net/fontsource/fonts/source-sans-3:vf@6.0.1/latin-wght-italic.woff2)
      format('woff2-variations');
    unicode-range:
      U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329,
      U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD;
    size-adjust: 110%;
  }

  /* https://fontsource.org/fonts/noto-sans-mono/cdn */
  @font-face {
    font-family: 'Noto Sans Mono';
    font-style: normal;
    font-display: swap;
    font-weight: 400;
    src: url(https://cdn.jsdelivr.net/fontsource/fonts/noto-sans-mono@6.0.1/latin-400-normal.woff2)
      format('woff2');
  }

  /* https://fontsource.org/fonts/material-symbols-outlined/cdn */
  @font-face {
    font-family: 'Material Symbols Outlined';
    font-style: normal;
    font-display: block;
    font-weight: 400;
    src: url(https://cdn.jsdelivr.net/fontsource/fonts/material-symbols-outlined:vf@5.3.13/latin-wght-normal.woff2)
      format('woff2-variations');
    unicode-range:
      U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329,
      U+2000-206F, U+2074, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD;
  }

  :global(.material-symbols-outlined) {
    /* stylelint-disable-next-line font-family-no-missing-generic-family-keyword */
    font-family: 'Material Symbols Outlined';
    font-weight: normal;
    font-style: normal;
    font-size: 24px;
    line-height: 1;
    letter-spacing: normal;
    text-transform: none;
    display: inline-block;
    white-space: nowrap;
    overflow-wrap: normal;
    direction: ltr;
    -moz-font-feature-settings: 'liga';
    font-feature-settings: 'liga';
  }
</style>
