<script>
  import Example from '../../_components/example.svelte';
</script>

<svelte:head>
  <title>Colours – Sveltia UI</title>
</svelte:head>

<h2>Colours</h2>

<section>
  <h3>Background</h3>
  <Example>
    <div role="none" class="color-samples">
      <span role="none" class="sample" style:background-color="var(--sui-color-background)">
        Primary
      </span>
      <span
        role="none"
        class="sample"
        style:background-color="var(--sui-color-background-secondary)"
      >
        Secondary
      </span>
      <span
        role="none"
        class="sample"
        style:background-color="var(--sui-color-background-tertiary)"
      >
        tertiary
      </span>
      <span
        role="none"
        class="sample"
        style:background-color="var(--sui-color-background-disabled)"
      >
        Disabled
      </span>
    </div>
  </Example>
</section>
<section>
  <h3>Foreground</h3>
  <Example>
    <div role="none" class="color-samples">
      <span role="none" class="sample" style:color="var(--sui-color-text)"> Primary </span>
      <span role="none" class="sample" style:color="var(--sui-color-text-secondary)">
        Secondary
      </span>
      <span role="none" class="sample" style:color="var(--sui-color-text-tertiary)">
        Tertiary
      </span>
      <span role="none" class="sample" style:color="var(--sui-color-text-disabled)">
        Disabled
      </span>
    </div>
  </Example>
</section>
<section>
  <h3>Accent</h3>
  <Example>
    <div role="none" class="color-samples">
      <span
        role="none"
        class="sample"
        style:color="var(--sui-color-on-accent)"
        style:background-color="var(--sui-color-accent)"
      >
        Accent
      </span>
      <span role="none" class="sample" style:color="var(--sui-color-accent-text)">Text</span>
      <span role="none" class="sample" style:border-color="var(--sui-color-accent-border)">
        Border
      </span>
    </div>
  </Example>
</section>
<section>
  <h3>Alerts</h3>
  <Example>
    <div role="none" class="color-samples">
      <span
        role="none"
        class="sample"
        style:border-color="var(--sui-color-error-border)"
        style:color="var(--sui-color-error-text)"
        style:background-color="var(--sui-color-error-background)"
      >
        Error / Danger
      </span>
      <span
        role="none"
        class="sample"
        style:border-color="var(--sui-color-warning-border)"
        style:color="var(--sui-color-warning-text)"
        style:background-color="var(--sui-color-warning-background)"
      >
        Warning
      </span>
      <span
        role="none"
        class="sample"
        style:border-color="var(--sui-color-info-border)"
        style:color="var(--sui-color-info-text)"
        style:background-color="var(--sui-color-info-background)"
      >
        Info
      </span>
      <span
        role="none"
        class="sample"
        style:border-color="var(--sui-color-success-border)"
        style:color="var(--sui-color-success-text)"
        style:background-color="var(--sui-color-success-background)"
      >
        Success
      </span>
    </div>
  </Example>
</section>

<section>
  <h3>Customization</h3>
  <p>
    Override <code>--sui-color-accent</code> and <code>--sui-color-neutral</code> on the
    <code>:root</code> element to change the accent colour and the shade of grey. The other colours
    are derived from them, with enough contrast kept for text and boundaries. Use
    <code>light-dark()</code> to have a different colour for each theme.
  </p>
</section>

<section>
  <h3>Themes and contrast</h3>
  <p>
    The palette follows the system appearance by default. Set <code>data-theme="light"</code> or
    <code>data-theme="dark"</code> on the root element to pin it.
  </p>
  <p>
    A high-contrast variant of each theme is applied when the system asks for it (<code>
      prefers-contrast: more
    </code>). It raises every text colour to at least 7:1 and every control boundary to at least
    3:1, and replaces the translucent hover, selection and placeholder treatments with solid ones.
    Set
    <code>data-contrast="more"</code>
    on the root element to turn it on regardless of the system setting, or any other value, such as
    <code>data-contrast="no-preference"</code>, to keep the standard palette.
  </p>
</section>

<style lang="scss">
  .color-samples {
    display: flex;
    gap: 8px;
    background-color: var(--sui-color-background-content);
    padding: 8px;

    .sample {
      display: inline-flex;
      justify-content: center;
      align-items: center;
      border-width: 1px;
      border-color: var(--sui-color-border-secondary);
      border-radius: 8px;
      min-width: 160px;
      min-height: 48px;
    }
  }
</style>
