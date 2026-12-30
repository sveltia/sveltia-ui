import { untrack } from 'svelte';

/**
 * Keep what the user has entered into a bindable prop that the consumer neither passes nor binds.
 * Such a prop has no fallback, as one would change the value consumers see, and couldn’t be bound
 * to `undefined`. Without it, Svelte reads the prop again, and so drops the local value, whenever
 * the props spread onto the component are replaced.
 *
 * Call it during the component initialization, then use `current` in place of the prop.
 * @template T
 * @param {object} prop Accessors onto the prop.
 * @param {() => T} prop.passed Get what the consumer passes, read from the prop under a second name
 * that is never written to, so it’s not affected by the writes of the component.
 * @param {() => T} prop.get Get the bindable prop.
 * @param {(value: T) => void} prop.set Set the bindable prop.
 * @returns {{ current: T }} Live value of the prop.
 */
export const keepValue = ({ passed, get, set }) => {
  // Only a change to what’s passed overrides the local value, not reading the same thing again
  const incoming = $derived.by(passed);
  let current = $derived(incoming);

  return {
    /* eslint-disable jsdoc/require-jsdoc */
    get current() {
      return current;
    },
    set current(value) {
      set(value);

      // An effect writing the value must not depend on it, or it would run again and overwrite a
      // value the consumer sets
      untrack(() => {
        // A bound prop may give back something else than what’s written, when the consumer rejects
        // or adjusts it
        const result = get();

        // Take in what the consumer now passes first, so that setting it back later is a change
        void current;
        current = result;
      });
    },
    /* eslint-enable jsdoc/require-jsdoc */
  };
};
