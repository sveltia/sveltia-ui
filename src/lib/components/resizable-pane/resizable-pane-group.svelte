<!--
  @component
  Container for resizable panes. Panes must be separated by `<ResizableHandle>` components.
  @see https://w3c.github.io/aria/#separator
  @see https://www.w3.org/WAI/ARIA/apg/patterns/windowsplitter/
-->
<script>
  import { setContext } from 'svelte';
  import {
    clampResizeDelta,
    getInitialSizes,
    getNewPaneSize,
    resolveDefaultSize,
    resolvePaneConstraints,
    shareSpaceAmongPanes,
    sortByDomOrder,
  } from './sizing.js';

  /**
   * @import { ContainerProps, PaneGroupContext, ResizablePaneSize } from '#lib/typedefs.js';
   */

  /**
   * @typedef {object} Props
   * @property {'horizontal' | 'vertical'} [direction] Layout direction of the panes.
   * @property {(detail: { sizes: number[] }) => void} [onResize] `resize` event handler, called
   * whenever the pane sizes change.
   */

  /**
   * @typedef {{
   * id: string,
   * defaultSize: ResizablePaneSize | undefined,
   * minSize: ResizablePaneSize,
   * maxSize: ResizablePaneSize,
   * }} PaneDef
   */

  /**
   * @type {ContainerProps & Props & Record<string, any>}
   */
  let {
    /* eslint-disable prefer-const */
    direction = 'horizontal',
    class: className,
    children,
    onResize,
    ...restProps
    /* eslint-enable prefer-const */
  } = $props();

  // The group’s own copies of the panes and handles are kept in plain variables, and published to
  // the reactive ones below. A pane or handle leaves the group from `onDestroy()`, which Svelte
  // runs while removing its branch, and reading state there returns the value from before the
  // update. Unregistering based on that would drop the pane or handle that has just taken its
  // place
  /** @type {PaneDef[]} */
  let paneDefs = [];
  /** @type {number[]} */
  let paneSizes = [];
  /** @type {(() => HTMLElement | undefined)[]} */
  let handles = [];

  /**
   * `ResizablePane` definitions in the order of the panes in the group. Child `<ResizablePane>`
   * components register in the order they’re mounted, which is only the order in the group the
   * first time; one shown later with `{#if}` comes last until {@link syncOrder} puts it in place.
   * @type {PaneDef[]}
   */
  let _paneDefs = $state.raw([]);

  /**
   * Functions to get the `<ResizableHandle>` elements, in the order of the handles in the group.
   * @type {(() => HTMLElement | undefined)[]}
   */
  let _handles = $state.raw([]);

  /** @type {HTMLDivElement | undefined} */
  let element = $state();

  /**
   * Current pane sizes as percentages.
   * @type {number[]}
   */
  let _sizes = $state.raw([]);

  /**
   * Per-handle saved sizes before collapse, for Enter key restore, along with the size the collapse
   * left the pane at. That isn’t always `minSize`, as the pane after the handle may reach its
   * `maxSize` first.
   * @type {({ size: number, collapsedSize: number } | undefined)[]}
   */
  const _savedSizes = [];

  /**
   * Publish the current pane sizes.
   */
  const publishSizes = () => {
    _sizes = [...paneSizes];
  };

  /**
   * Publish the current panes, their sizes and the handles.
   */
  const publish = () => {
    _paneDefs = [...paneDefs];
    _handles = [...handles];
    publishSizes();
  };

  /**
   * Measure the space the panes share: the group’s size along its direction, less the handles
   * between them. Every pane size is a percentage of this, so the panes and handles together fill
   * the group exactly. Were the percentages of the whole group, the handles would push the last
   * pane past the edge; the overflow is hidden, but the group could still be scrolled by that much
   * whenever something inside is scrolled into view, and everything would shift out of place.
   * @returns {number} Space in pixels, or `0` if the group isn’t laid out.
   */
  const measurePaneSpace = () => {
    if (!element) {
      return 0;
    }

    const isHorizontal = direction === 'horizontal';
    const groupSize = isHorizontal ? element.clientWidth : element.clientHeight;

    const handleSize = [...element.querySelectorAll(':scope > .resizable-handle')].reduce(
      (total, handle) =>
        total +
        (isHorizontal
          ? /** @type {HTMLElement} */ (handle).offsetWidth
          : /** @type {HTMLElement} */ (handle).offsetHeight),
      0,
    );

    return Math.max(groupSize - handleSize, 0);
  };

  /**
   * Get the sizes the pane lengths are relative to.
   * @returns {import('./sizing.js').SizeEnvironment} Environment.
   */
  const getSizeEnvironment = () => ({
    containerSize: measurePaneSpace(),
    viewportWidth: window.innerWidth,
    viewportHeight: window.innerHeight,
  });

  /**
   * Get pane constraints converted to percentages for the current container size.
   * @param {number} paneIndex Pane index.
   * @returns {{ minSize: number, maxSize: number }} Min/max in percentages.
   */
  const getPaneConstraints = (paneIndex) =>
    resolvePaneConstraints(_paneDefs[paneIndex], getSizeEnvironment());

  /**
   * Get the constraints of a pane for the group’s own calculations. Unlike
   * {@link getPaneConstraints}, this is up to date while a pane is being removed.
   * @param {number} paneIndex Pane index.
   * @returns {{ minSize: number, maxSize: number }} Min/max in percentages.
   */
  const getCurrentConstraints = (paneIndex) =>
    resolvePaneConstraints(paneDefs[paneIndex], getSizeEnvironment());

  /**
   * The sizes last reported with `onResize`, to report a change only once.
   */
  let reportedSizes = '';

  /**
   * Get the current sizes rounded to one decimal place, as they are reported.
   * @returns {number[]} Rounded sizes.
   */
  const roundSizes = () => paneSizes.map((size) => Number(size.toFixed(1)));

  /**
   * Size all the panes from their `defaultSize` props. Panes without `defaultSize` share the
   * remaining space equally, and every size is kept within its pane’s `minSize` and `maxSize`.
   */
  const applyDefaultSizes = () => {
    const env = getSizeEnvironment();
    // Resolve each pane’s defaultSize to a percentage (NaN if unspecified or unresolvable)
    const resolvedDefaults = paneDefs.map((p) => resolveDefaultSize(p, env));
    const constraints = paneDefs.map((p) => resolvePaneConstraints(p, env));

    paneSizes = getInitialSizes(resolvedDefaults, constraints);
    publishSizes();
  };

  /**
   * Initialize pane sizes. Called once all panes have registered.
   */
  const initSizes = () => {
    // Only called once panes have registered; see the effect below
    /* v8 ignore next */
    if (!paneDefs.length) return;

    applyDefaultSizes();
    // The initial sizes aren’t reported, only the changes from them
    reportedSizes = roundSizes().join();
  };

  /**
   * Call `onResize` with the current sizes, if they’ve changed since the last call.
   */
  const reportSizes = () => {
    const rounded = roundSizes();
    const key = rounded.join();

    if (key !== reportedSizes) {
      reportedSizes = key;
      onResize?.({ sizes: rounded });
    }
  };

  /**
   * Resize panes around a handle by the given delta (percentage points).
   * @param {number} handleIndex Index of the resize handle.
   * @param {number} deltaPercent Size delta in percentage points.
   */
  const resize = (handleIndex, deltaPercent) => {
    const beforeIdx = handleIndex;
    const afterIdx = handleIndex + 1;

    if (beforeIdx < 0 || afterIdx >= paneSizes.length) return;

    const prevBefore = paneSizes[beforeIdx];
    const prevAfter = paneSizes[afterIdx];

    // Clamp delta so neither pane exceeds its min/max constraints
    const delta = clampResizeDelta(deltaPercent, {
      sizeBefore: prevBefore,
      sizeAfter: prevAfter,
      constraintsBefore: getPaneConstraints(beforeIdx),
      constraintsAfter: getPaneConstraints(afterIdx),
    });

    paneSizes[beforeIdx] = prevBefore + delta;
    paneSizes[afterIdx] = prevAfter - delta;
    publishSizes();

    reportSizes();
  };

  /**
   * Toggle collapse of the primary pane (before the given handle). If the pane hasn’t been
   * collapsed, it’s shrunk to `minSize`, or as far as the pane after the handle allows; if it’s
   * still at the size the collapse left it, the previous size is restored.
   * @param {number} handleIndex Index of the resize handle.
   */
  const toggleCollapse = (handleIndex) => {
    const { minSize: minBefore } = getPaneConstraints(handleIndex);
    const saved = _savedSizes[handleIndex];

    // The saved size is only restored while the pane is still collapsed; once it has been resized
    // since, it’s collapsed again from where it is
    if (saved && Math.abs(paneSizes[handleIndex] - saved.collapsedSize) < 0.1) {
      _savedSizes[handleIndex] = undefined;
      resize(handleIndex, saved.size - paneSizes[handleIndex]);
    } else {
      const size = paneSizes[handleIndex];

      resize(handleIndex, -(size - minBefore));
      _savedSizes[handleIndex] = { size, collapsedSize: paneSizes[handleIndex] };
    }
  };

  /**
   * Give the given space to the given panes, then to the others, or take it from them with a
   * negative amount; see {@link shareSpaceAmongPanes}.
   * @param {number[]} neighbors Indexes of the panes to give the space to first.
   * @param {number} amount Space in percentage points.
   * @returns {number} Space that couldn’t be given or taken.
   */
  const shareSpace = (neighbors, amount) =>
    shareSpaceAmongPanes(paneSizes, { neighbors, amount, getConstraints: getCurrentConstraints });

  /**
   * Put the panes and handles in the order they are in the group, and size a pane shown after the
   * initial layout, taking its space from the panes next to it.
   */
  const syncOrder = () => {
    // Only called once the group is mounted
    /* v8 ignore next */
    if (!element || !paneSizes.length) return;

    const paneIds = [...element.querySelectorAll(':scope > .resizable-pane')].map(({ id }) => id);
    const defs = sortByDomOrder(paneDefs, paneIds, (def) => def.id);

    if (defs.some((def, index) => def !== paneDefs[index])) {
      paneSizes = defs.map((def) => paneSizes[paneDefs.indexOf(def)]);
      paneDefs = defs;
      _savedSizes.length = 0;
    }

    // With every pane replaced at once, there’s none to take space from, so start over
    if (paneSizes.every((size) => Number.isNaN(size))) {
      applyDefaultSizes();
    }

    /**
     * Sizes the lengths are relative to, measured once for all the new panes, and only if there
     * are any, as measuring makes the browser lay out the page.
     * @type {import('./sizing.js').SizeEnvironment | undefined}
     */
    let env;
    /**
     * Sizes of the new panes, by index. They’re only put in place once all are known, so that one
     * added along with others doesn’t take its space from them.
     * @type {[number, number][]}
     */
    const newSizes = [];

    paneSizes.forEach((size, index) => {
      if (!Number.isNaN(size)) {
        return;
      }

      env ??= getSizeEnvironment();

      const def = paneDefs[index];

      const wanted = getNewPaneSize({
        defaultSize: resolveDefaultSize(def, env),
        constraints: resolvePaneConstraints(def, env),
        paneCount: paneSizes.length,
      });

      newSizes.push([index, wanted + shareSpace([index - 1, index + 1], -wanted)]);
    });

    newSizes.forEach(([index, size]) => {
      paneSizes[index] = size;
    });

    const handleElements = [...element.querySelectorAll(':scope > .resizable-handle')];
    const sorted = sortByDomOrder(handles, handleElements, (getElement) => getElement());

    if (sorted.some((handle, index) => handle !== handles[index])) {
      handles = sorted;
      _savedSizes.length = 0;
    }

    publish();

    // Reported here rather than as a pane leaves, which also happens when the whole group is
    // removed: this observer callback doesn’t run then, as the observer is disconnected first
    if (!paneSizes.some((size) => Number.isNaN(size))) {
      reportSizes();
    }
  };

  setContext(
    'paneGroup',
    /* eslint-disable jsdoc/require-jsdoc */
    /** @type {PaneGroupContext} */ ({
      get direction() {
        return direction;
      },
      get sizes() {
        return _sizes;
      },
      registerPane: (def) => {
        paneDefs.push(def);

        // A pane shown after the initial layout is sized once it’s in place; see `syncOrder()`
        if (paneSizes.length) {
          paneSizes.push(NaN);
        }

        publish();

        return {
          get index() {
            return _paneDefs.indexOf(def);
          },
          unregister: () => {
            const index = paneDefs.indexOf(def);

            if (index === -1) {
              return;
            }

            paneDefs.splice(index, 1);

            // Its space goes to the panes next to it
            if (paneSizes.length) {
              const [size] = paneSizes.splice(index, 1);

              _savedSizes.length = 0;

              if (paneSizes.length && !Number.isNaN(size)) {
                shareSpace([index - 1, index], size);
              }
            }

            publish();
          },
        };
      },
      registerHandle: (getElement) => {
        handles.push(getElement);
        publish();

        return {
          get index() {
            return _handles.indexOf(getElement);
          },
          unregister: () => {
            handles = handles.filter((handle) => handle !== getElement);
            _savedSizes.length = 0;
            publish();
          },
        };
      },
      resize,
      toggleCollapse,
      getPaneConstraints,
      measurePaneSpace,
      get paneDefs() {
        return _paneDefs;
      },
    }),
    /* eslint-enable jsdoc/require-jsdoc */
  );

  $effect(() => {
    if (_paneDefs.length && !_sizes.length) {
      initSizes();
    }
  });

  // Panes and handles can be shown and hidden after the initial layout, with `{#if}` for example
  $effect(() => {
    if (!element) {
      return undefined;
    }

    const observer = new MutationObserver(() => syncOrder());

    observer.observe(element, { childList: true });

    return () => {
      observer.disconnect();
    };
  });
</script>

<div
  bind:this={element}
  {...restProps}
  role="none"
  class={['sui', 'resizable-pane-group', direction, className]}
  data-direction={direction}
>
  {@render children?.()}
</div>

<style lang="scss">
  .resizable-pane-group {
    display: flex;
    overflow: hidden;

    &.horizontal {
      flex-direction: row;
      width: 100%;
      height: 100%;
    }

    &.vertical {
      flex-direction: column;
      width: 100%;
      height: 100%;
    }
  }
</style>
