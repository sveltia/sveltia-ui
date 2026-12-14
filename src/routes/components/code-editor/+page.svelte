<script>
  import { CodeEditor } from '#lib';
  import Example from '../../_components/example.svelte';

  const longCode = [
    '<p>This paragraph is long enough to wrap in most windows, so it shows how a long line of code wraps, and how the line numbers stay in line with the lines they belong to.</p>',
    '',
    '<p><a href="https://example.com/a/very/long/url/that/has/no/spaces/so/it/has/to/be/broken/somewhere/in/the/middle">Link</a></p>',
  ].join('\n');
</script>

<svelte:head>
  <title>Code Editor – Sveltia UI</title>
</svelte:head>

<h2>Code Editor</h2>

<section>
  <h3>Default</h3>
  <Example>
    <div role="none">
      <CodeEditor />
    </div>
  </Example>
</section>

<section>
  <h3>Language Switcher + Default Language</h3>
  <Example>
    <div role="none">
      <CodeEditor showLanguageSwitcher={true} lang="javascript" />
    </div>
  </Example>
</section>

<section>
  <h3>Long Lines</h3>
  <Example>
    <div role="none">
      <CodeEditor code={longCode} lang="html" showLanguageSwitcher={true} wrap={true} />
    </div>
  </Example>
  <Example>
    <div role="none">
      <CodeEditor code={longCode} lang="html" />
    </div>
  </Example>
</section>

<section>
  <h3>Invalid</h3>
  <Example>
    <div role="none">
      <CodeEditor invalid />
    </div>
  </Example>
  <Example>
    <div role="none">
      <CodeEditor invalid showLanguageSwitcher={true} lang="javascript" />
    </div>
  </Example>
</section>

<section>
  <h3>Disabled</h3>
  <Example>
    <div role="none">
      <CodeEditor disabled />
    </div>
  </Example>
  <Example>
    <div role="none">
      <CodeEditor disabled showLanguageSwitcher={true} lang="javascript" />
    </div>
  </Example>
</section>

<section>
  <h3>Read-only</h3>
  <Example>
    <div role="none">
      <CodeEditor readonly />
    </div>
  </Example>
  <Example>
    <div role="none">
      <CodeEditor readonly showLanguageSwitcher={true} lang="javascript" />
    </div>
  </Example>
</section>
