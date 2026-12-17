<!--
  @component
  A progressbar widget.
  @see https://w3c.github.io/aria/#progressbar
-->
<script>
  import { getAccessibleName } from '../../services/label.js';

  /**
   * @typedef {object} Props
   * @property {string} [class] The `class` attribute on the wrapper element.
   * @property {number} now The `aria-valuenow` attribute on the wrapper element.
   * @property {number} [min] The `aria-valuemin` attribute on the wrapper element.
   * @property {number} [max] The `aria-valuemax` attribute on the wrapper element.
   * @property {string} [text] The `aria-valuetext` attribute on the wrapper element.
   * @property {string} [ariaLabel] The `aria-label` attribute on the wrapper element.
   */

  /**
   * @type {Props & Record<string, any>}
   */
  let {
    /* eslint-disable prefer-const */
    class: className,
    now = 0,
    min = 0,
    max = 100,
    text,
    ariaLabel = undefined,
    ...restProps
    /* eslint-enable prefer-const */
  } = $props();

  /** Position of `now` within the range, as a percentage, clamped to the range. */
  const percentage = $derived(
    max > min ? Math.min(Math.max(((now - min) / (max - min)) * 100, 0), 100) : 0,
  );
</script>

<div
  {...restProps}
  role="progressbar"
  class="sui progressbar {className}"
  aria-valuenow={now}
  aria-valuemin={min}
  aria-valuemax={max}
  aria-valuetext={text}
  aria-label={getAccessibleName({ ariaLabel, props: restProps })}
>
  <div role="none" style:width={`${percentage}%`}></div>
</div>

<style lang="scss">
  .progressbar {
    overflow: hidden;
    border-width: 1px;
    border-style: solid;
    border-color: var(--sui-control-border-color);
    border-radius: 16px;
    width: var(--sui-progressbar-width, 240px);
    height: 10px;
    background-color: var(--sui-color-background-secondary);

    div {
      height: 100%;
      background-color: var(--sui-color-accent-border);
      transition: width 250ms;
    }
  }
</style>
