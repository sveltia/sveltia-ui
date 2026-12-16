<script>
  import { TextEditor } from '#lib';
  import Example from '../../_components/example.svelte';
  import {
    calloutComponent,
    figureComponent,
    imageComponent,
    youtubeComponent,
  } from './demo-components.js';

  const components = [imageComponent, figureComponent, calloutComponent, youtubeComponent];

  const componentMarkdown = [
    'Some text with an image: ![Sveltia](https://github.com/sveltia.png)',
    '',
    '{{< image src="https://github.com/sveltia.png" caption="An image with a caption" >}}',
    '',
    ':::tip',
    'Try the Insert menu in both modes.',
    ':::',
  ].join('\n');

  const markdown = [
    '# Heading',
    '',
    'Some **bold**, _italic_ and `code` text with a [link](https://example.com).',
    '',
    '- List item',
    '- Another item',
    '',
    '> Quote',
    '',
    '```js',
    'const answer = 42;',
    '```',
  ].join('\n');

  const html = [
    '<h1>Heading</h1>',
    '<p>Some <strong>bold</strong>, <em>italic</em> and <code>code</code> text with a',
    '<a href="https://example.com">link</a>.</p>',
    '<ul><li>List item</li><li>Another item</li></ul>',
    '<blockquote>Quote</blockquote>',
    '<pre><code class="language-js">const answer = 42;</code></pre>',
  ].join('\n');

  let htmlValue = $state(html);

  const htmlButtons = /** @type {const} */ ([
    'bold',
    'italic',
    'strikethrough',
    'code',
    'link',
    'heading-1',
    'heading-2',
    'bulleted-list',
    'numbered-list',
    'blockquote',
    'code-block',
    'align',
  ]);

  const tableButtons = /** @type {const} */ ([
    'bold',
    'italic',
    'link',
    'heading-2',
    'bulleted-list',
    'table',
    'horizontal-rule',
  ]);

  const pages = [
    { label: 'About Us', url: '/about-us' },
    { label: 'Our Community', url: '/about-us/our-community' },
    { label: 'Our History', url: '/about-us/our-history' },
    { label: 'Staff & Board Members', url: '/about-us/staff-and-board-members' },
    { label: 'Contact', url: '/contact' },
  ];

  /**
   * Get the pages whose title or URL contains the given text.
   * @param {string} query Text.
   * @returns {typeof pages} Pages.
   */
  const getLinkSuggestions = (query) =>
    pages.filter(({ label, url }) => `${label} ${url}`.toLowerCase().includes(query.toLowerCase()));

  let singleLineMarkdown = $state('A **bold** title with a [link](https://example.com)');

  let tableMarkdown = $state(
    ['| Name | Role |', '| --- | --- |', '| Alice | Editor |', '| Bob | Author |'].join('\n'),
  );
</script>

<svelte:head>
  <title>Text Editor – Sveltia UI</title>
</svelte:head>

<h2>Text Editor</h2>

<section>
  <h3>Default</h3>
  <Example>
    <div role="none">
      <TextEditor />
    </div>
  </Example>
</section>

<section>
  <h3>Tables and Horizontal Rules</h3>
  <Example>
    <div role="none">
      <TextEditor buttons={[...tableButtons]} bind:value={tableMarkdown} />
      <pre class="output">{tableMarkdown}</pre>
    </div>
  </Example>
</section>

<section>
  <h3>HTML Output</h3>
  <Example>
    <div role="none">
      <TextEditor format="html" buttons={[...htmlButtons]} bind:value={htmlValue} />
      <pre class="output">{htmlValue}</pre>
    </div>
  </Example>
</section>

<section>
  <h3>Limited Buttons</h3>
  <Example>
    <div role="none">
      <TextEditor buttons={['bold', 'italic', 'strikethrough', 'code']} />
    </div>
  </Example>
</section>

<section>
  <h3>Single Line</h3>
  <Example>
    <div role="none">
      <TextEditor multiline={false} {components} bind:value={singleLineMarkdown} />
      <pre class="output">{singleLineMarkdown}</pre>
    </div>
  </Example>
</section>

<section>
  <h3>Minimal</h3>
  <Example>
    <div role="none">
      <TextEditor minimal value={markdown} />
    </div>
  </Example>
</section>

<section>
  <h3>Without Emoji Autocomplete</h3>
  <Example>
    <div role="none">
      <TextEditor useEmojiAutocomplete={false} />
    </div>
  </Example>
</section>

<section>
  <h3>With Link Suggestions</h3>
  <Example>
    <div role="none">
      <TextEditor {getLinkSuggestions} value={markdown} />
    </div>
  </Example>
</section>

<section>
  <h3>With Components</h3>
  <Example>
    <div role="none">
      <TextEditor {components} value={componentMarkdown} />
    </div>
  </Example>
</section>

<section>
  <h3>Plain Text Mode by Default</h3>
  <Example>
    <div role="none">
      <TextEditor modes={['plain-text', 'rich-text']} value={markdown} {components} />
    </div>
  </Example>
</section>

<section>
  <h3>Invalid</h3>
  <Example>
    <div role="none">
      <TextEditor invalid />
    </div>
  </Example>
</section>

<section>
  <h3>Disabled</h3>
  <Example>
    <div role="none">
      <TextEditor disabled />
    </div>
  </Example>
</section>

<section>
  <h3>Read-only</h3>
  <Example>
    <div role="none">
      <TextEditor readonly />
    </div>
  </Example>
</section>

<style lang="scss">
  .output {
    margin: 16px 0 0;
    font-size: var(--sui-font-size-small);
    white-space: pre-wrap;
    word-break: break-all;
  }

  :global(.demo-component) {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin: 4px 0;
    border: 1px solid var(--sui-secondary-border-color);
    border-radius: 4px;
    padding: 4px 8px;
    background-color: var(--sui-secondary-background-color);

    &:global(.block) {
      display: flex;
    }

    :global(.title) {
      font-weight: var(--sui-font-weight-bold, bold);
    }

    :global(label) {
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }

    :global(:is(input, select, textarea)) {
      border: 1px solid var(--sui-textbox-border-color);
      border-radius: 4px;
      padding: 2px 4px;
      color: inherit;
      background-color: var(--sui-textbox-background-color);
      font: inherit;
    }
  }
</style>
