<!--
  @component
  A generic button widget based on the HTML `<button>` element.
  @see https://w3c.github.io/aria/#button
  @see https://www.w3.org/WAI/ARIA/apg/patterns/button/
-->
<script>
  import { activateKeyShortcuts } from '@sveltia/utils/events';
  import { getValueType } from '../../services/value.js';
  import TruncatedText from '../typography/truncated-text.svelte';
  import Popup from '../util/popup.svelte';
  import Tooltip from '../util/tooltip.svelte';

  /**
   * @import { ButtonProps, CommonEventHandlers } from '#lib/typedefs.js';
   */

  /**
   * @type {ButtonProps & CommonEventHandlers & Record<string, any>}
   */
  let {
    /* eslint-disable prefer-const */
    element: boundElement = $bindable(),
    class: className = '',
    type = 'button',
    role = 'button',
    name = undefined,
    value = undefined,
    // svelte-ignore state_referenced_locally
    valueType = getValueType(value),
    hidden = false,
    disabled = false,
    readonly = false,
    pressed = undefined,
    keyShortcuts = undefined,
    label = '',
    labelDir = undefined,
    lines = 1,
    variant = undefined,
    size = 'medium',
    iconic = false,
    pill = false,
    flex = false,
    popupPosition = 'bottom-left',
    showPopupBackdrop = false,
    tooltip = undefined,
    tooltipPosition = 'auto',
    children,
    startIcon,
    endIcon,
    popup,
    ...restProps
    /* eslint-enable prefer-const */
  } = $props();

  /**
   * A reference to the `<button>` element. It’s kept apart from the bindable `element` prop, which
   * Svelte resets whenever the props spread onto this component change, unless the consumer binds
   * it.
   * @type {HTMLButtonElement | undefined}
   */
  let element = $state.raw();
</script>

{#snippet labelText()}
  <span role="none" class="label" dir={labelDir}>
    <TruncatedText {lines}>
      {label}
    </TruncatedText>
  </span>
{/snippet}

<!--
  `aria-readonly` is only rendered when it applies: the attribute isn’t supported on the `button`
  role (or `option`, `tab` and `menuitem`, which also wrap this component), and Svelte would
  otherwise serialize `false` as the literal string "false".

  The key shortcut handler is attached only when there are shortcuts to bind. A falsy value counts
  as no attachment at all, which saves an effect per button — and both `<Option>` and `<MenuItem>`
  wrap one, so a long list would otherwise pay for an effect per item that has nothing to do.
-->
<button
  bind:this={
    () => element,
    (el) => {
      element = el;
      boundElement = el;
    }
  }
  {...restProps}
  class={['sui', 'button', variant, size, className]}
  class:iconic
  class:pill
  class:flex
  {type}
  {name}
  {value}
  {hidden}
  {disabled}
  {role}
  aria-hidden={hidden}
  aria-disabled={disabled}
  aria-readonly={readonly || undefined}
  aria-pressed={pressed}
  data-type={valueType}
  data-name={name}
  data-label={label}
  data-value={value}
  {@attach keyShortcuts && activateKeyShortcuts(keyShortcuts)}
>
  {@render startIcon?.()}
  {#if variant === 'link'}
    {#if label}
      {@render labelText()}
    {:else}
      <span role="none" class="label">
        {@render children?.()}
      </span>
    {/if}
  {:else}
    {#if label}
      {@render labelText()}
    {/if}
    {@render children?.()}
  {/if}
  {@render endIcon?.()}
</button>

{#if tooltip}
  <Tooltip anchor={element} text={tooltip} position={tooltipPosition} />
{/if}

{#if popup}
  <Popup
    anchor={element}
    position={popupPosition}
    showBackdrop={showPopupBackdrop}
    touchOptimized={true}
  >
    {@render popup()}
  </Popup>
{/if}

<style lang="scss">
  @use '../../styles/mixins';

  // Colours of the filled variants
  $variants: (
    'primary': (
      'border-color': var(--sui-color-accent),
      'color': var(--sui-color-on-accent),
      'background-color': var(--sui-color-accent),
      'hover-color': var(--sui-color-accent-hover),
      'active-color': var(--sui-color-accent-active),
    ),
    'secondary': (
      'border-color': var(--sui-color-accent-border),
      'color': var(--sui-color-accent-text),
      'background-color': var(--sui-button-background-color),
      'hover-color': var(--sui-color-background-hover),
      'active-color': var(--sui-color-background-active),
    ),
    'tertiary': (
      'border-color': var(--sui-button-border-color),
      'color': var(--sui-color-text-strong),
      'background-color': var(--sui-button-background-color),
      'hover-color': var(--sui-color-background-hover),
      'active-color': var(--sui-color-background-active),
    ),
  );

  // The hover and active states of the given variant, whose text and background colours can be
  // customized with CSS variables. `$hover-color` and `$active-color` are background colours.
  @mixin variant-states($variant, $color, $hover-color, $active-color) {
    $name: --sui-button-#{$variant};

    &:is(:hover, :focus-visible, [aria-expanded='true']) {
      color: var(#{$name}-color-hover, $color);
      background-color: var(#{$name}-background-color-hover, $hover-color);
    }

    &:active {
      color: var(#{$name}-color-active, $color);
      background-color: var(#{$name}-background-color-active, $active-color);
    }
  }

  // The given filled variant, which can be customized with CSS variables.
  @mixin variant($variant, $border-color, $color, $background-color, $hover-color, $active-color) {
    $name: --sui-button-#{$variant};
    $color: var(#{$name}-color, #{$color});

    border-width: var(#{$name}-border-width, 1px);
    border-color: var(#{$name}-border-color, $border-color);
    color: $color;
    background-color: var(#{$name}-background-color, $background-color);
    font-weight: var(#{$name}-font-weight, var(--sui-font-weight-normal));
    @include variant-states($variant, $color, $hover-color, $active-color);
  }

  button {
    flex: none;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    @include mixins.button-reset(var(--sui-control-color));
    transition: all 200ms;

    &[hidden] {
      display: none !important;
    }

    &:not(:disabled):focus-visible {
      z-index: 1;
    }

    &:is(.primary, .secondary, .tertiary, .ghost) {
      justify-content: center;
      border-width: 1px;

      .label:only-child {
        padding: 0 4px;
      }
    }

    @each $variant, $values in $variants {
      &.#{$variant} {
        @include variant($variant, $values...);
      }
    }

    &.ghost {
      font-weight: var(--sui-button-ghost-font-weight, var(--sui-font-weight-normal));
      @include variant-states(
        ghost,
        inherit,
        var(--sui-color-background-hover),
        var(--sui-color-background-active)
      );
    }

    &[aria-pressed='true'] {
      &.secondary {
        color: var(--sui-color-on-accent);
        background-color: var(--sui-color-accent);
      }

      &:is(.tertiary, .ghost) {
        color: inherit;
        background-color: var(--sui-color-background-selected);
      }
    }

    &.link {
      margin: 0;
      padding: 0 !important;
      height: auto !important;
      color: var(--sui-color-accent-text);

      &:hover .label {
        outline: none !important;
        text-decoration: underline;
      }

      .label {
        padding: 0;
        line-height: var(--sui-line-height-normal);
        text-decoration: none;
        text-underline-offset: 2px;
        white-space: normal;

        :global(:is(:root, :host)[data-underline-links='true']) & {
          text-decoration: underline;
        }
      }
    }

    &.small {
      border-radius: var(--sui-button-sm-border-radius);
      padding: var(--sui-button-sm-padding);
      height: var(--sui-button-sm-height);
      font-size: var(--sui-font-size-sm);

      :global {
        .icon {
          font-size: var(--sui-font-size-lg);
        }
      }
    }

    &.medium {
      border-radius: var(--sui-button-md-border-radius);
      padding: var(--sui-button-md-padding);
      height: var(--sui-button-md-height);
      font-size: var(--sui-font-size-md);
    }

    &.large {
      border-radius: var(--sui-button-lg-border-radius);
      padding: var(--sui-button-lg-padding);
      height: var(--sui-button-lg-height);
      font-size: var(--sui-button-lg-font-size, var(--sui-font-size-lg));
    }

    &.pill {
      border-radius: 80px;
      padding: 0 12px;
    }

    &.flex:not([hidden]) {
      display: inline-flex; // Avoid Tailwind .flex class collisions
      flex: auto;
      width: -moz-available;
      width: -webkit-fill-available;
      width: stretch;
    }

    &.iconic {
      justify-content: center;
      padding: 0;
      aspect-ratio: 1 / 1;
    }

    &.danger {
      background-color: var(--sui-color-error-background);
    }

    .label {
      padding: 0 4px;
    }

    :global {
      & > * {
        pointer-events: none;
      }
    }
  }
</style>
