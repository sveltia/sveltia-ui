<!--
  @component
  Inline alert message.
  @see https://w3c.github.io/aria/#alert
  @see https://www.w3.org/WAI/ARIA/apg/patterns/alert/
-->
<script>
  import AlertContent from './alert-content.svelte';
  import { getAlertAriaLive, getAlertRole } from './alert.js';

  /**
   * @import { Snippet } from 'svelte';
   */

  /**
   * @typedef {object} Props
   * @property {'error' | 'warning' | 'info' | 'success'} status Alert status. Errors and warnings
   * are `role="alert"` and interrupt; information and success are `role="status"` and wait.
   * @property {'off' | 'polite' | 'assertive'} [ariaLive] ARIA live region politeness. Defaults to
   * `assertive` for an alert and `polite` for a status.
   * @property {Snippet} [children] Primary slot content.
   * @property {Snippet} [icon] Icon slot content.
   */

  /**
   * @type {Props & Record<string, any>}
   */
  let {
    /* eslint-disable prefer-const */
    status,
    ariaLive = undefined,
    children,
    icon,
    ...restProps
    /* eslint-enable prefer-const */
  } = $props();

  const role = $derived(getAlertRole(status));
</script>

<div
  {...restProps}
  {role}
  class="sui alert {status} selectable-text"
  aria-live={getAlertAriaLive(role, ariaLive)}
>
  <AlertContent {status} {children} {icon} />
</div>

<style lang="scss">
  .alert {
    display: flex;
    align-items: center;
    gap: var(--gap, 8px);
    padding: var(--padding, 8px);
    border-width: var(--border-width, var(--sui-control-medium-border-width));
    border-style: var(--border-style, solid);
    border-radius: var(--border-radius, var(--sui-control-medium-border-radius));
    font-size: var(--font-size, var(--sui-font-size-default));

    &.error {
      border-color: var(--sui-error-border-color);
      color: var(--sui-error-foreground-color);
      background-color: var(--sui-error-background-color);
    }

    &.warning {
      border-color: var(--sui-warning-border-color);
      color: var(--sui-warning-foreground-color);
      background-color: var(--sui-warning-background-color);
    }

    &.info {
      border-color: var(--sui-info-border-color);
      color: var(--sui-info-foreground-color);
      background-color: var(--sui-info-background-color);
    }

    &.success {
      border-color: var(--sui-success-border-color);
      color: var(--sui-success-foreground-color);
      background-color: var(--sui-success-background-color);
    }
  }
</style>
