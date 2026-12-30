/**
 * Holding back a change that would make something active that was inert in the imported value, like
 * a tag in code. That’s either a mistake in the conversion, or something the user has to agree to,
 * so the last good value stays until the user has fixed the source or kept the code on purpose. The
 * text is never repaired here, as whatever has gone wrong could go wrong again.
 */

import { mdxSyntax } from '../../syntaxes/mdx/index.js';
import {
  createActiveContentCheck,
  hasParsers,
  loadParsers,
  mayHaveActiveContent,
} from './check.js';

/**
 * @import { TextEditorConfig } from '#lib/typedefs.js';
 * @import { TrustedValue } from './check.js';
 */

/**
 * Change that is held back.
 * @typedef {object} HeldChange
 * @property {string} value Value with the change.
 * @property {TrustedValue[]} trustedValues Values of what has been added to it on purpose.
 * @property {boolean} isPasted Whether everything new in it comes from text the user has pasted.
 */

/**
 * Length of a value that takes a while to read, so it isn’t while the user is typing.
 */
const LONG_VALUE_LENGTH = 20000;
/**
 * Time to wait after the last change to such a value, in milliseconds.
 */
const LONG_VALUE_DELAY = 1000;
/**
 * Time a check can take for the next one to be made while the user is typing, in milliseconds. A
 * short value can take long as well if it’s meant to.
 */
const MAX_CHECK_TIME = 300;

/**
 * Create the gate the changes to a value go through before they’re handed over.
 * @param {object} args Arguments.
 * @param {() => TextEditorConfig} args.getConfig Function to get the editor configuration.
 * @param {(value: string) => void} args.accept Function to call with a value that can be handed
 * over.
 * @returns {{
 * readonly change: HeldChange | undefined,
 * readonly waitingValue: string | undefined,
 * setBaseline: (source: string) => void,
 * addPastedValue: (value: string) => void,
 * submit: (value: string, trustedValues?: TrustedValue[]) => void,
 * hold: (value: string) => void,
 * edit: (value: string) => void,
 * keep: () => void,
 * recheck: () => void,
 * isChecked: () => boolean,
 * flush: (options?: { force?: boolean }) => void,
 * reset: () => void,
 * }} Gate. `change` is what is held back, if anything, and `waitingValue` is a value that has yet
 * to be checked.
 */
export const createChangeHold = ({ getConfig, accept }) => {
  /**
   * Get the options of the check. MDX can also be given as a syntax for the `markdown` format, but
   * it isn’t checked like the code of a template language.
   * @returns {TextEditorConfig} Options.
   */
  const getCheckConfig = () => {
    const config = getConfig();

    return config.format !== 'html' && config.syntax?.readToken === mdxSyntax.readToken
      ? { ...config, format: 'mdx' }
      : config;
  };

  /** @type {HeldChange | undefined} */
  let change = $state.raw();
  /**
   * Value that has yet to be checked, along with those of the editor components in it.
   * @type {{ value: string, trustedValues: TrustedValue[] } | undefined}
   */
  let waiting = $state.raw();
  /** Value the changes are compared with. */
  let baseline = '';
  /**
   * Values with something the user has agreed to.
   * @type {string[]}
   */
  let approvedValues = [];
  /** @type {string[]} */
  let pastedValues = [];
  /** @type {ReturnType<typeof createActiveContentCheck> | undefined} */
  let activeContentCheck;
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;
  /**
   * Function to make the check that is waiting for a pause, if any.
   * @type {(() => void) | undefined}
   */
  let runCheck;
  /** Values the held change was found in, to tell if there’s anything to check again. */
  let checkedValues = '';
  /** How long the last check has taken, in milliseconds. */
  let checkTime = 0;

  /**
   * Call off the check that is waiting for a pause.
   */
  const cancel = () => {
    clearTimeout(timer);
    runCheck = undefined;
    waiting = undefined;
  };

  /**
   * Drop the change, if any is held back or yet to be checked.
   */
  const reset = () => {
    cancel();
    change = undefined;
  };

  /**
   * Hand over a value.
   * @param {string} value Value.
   */
  const release = (value) => {
    reset();
    accept(value);
  };

  /**
   * Check a value, and either hand it over or hold it back.
   * @param {string} value Value.
   * @param {TrustedValue[]} trustedValues Values of what has been added to it on purpose.
   */
  const check = (value, trustedValues) => {
    activeContentCheck ??= createActiveContentCheck(getCheckConfig());

    const target = { source: baseline, value, trustedValues, approvedValues };
    const startTime = performance.now();
    const isSafe = activeContentCheck.isSafe(target);

    checkTime = performance.now() - startTime;
    cancel();

    if (isSafe) {
      release(value);

      return;
    }

    checkedValues = JSON.stringify([value, trustedValues]);
    change = {
      value,
      trustedValues,
      isPasted:
        !!pastedValues.length &&
        activeContentCheck.isSafe(
          { ...target, approvedValues: [...approvedValues, ...pastedValues] },
          { silent: true },
        ),
    };
  };

  /**
   * Make a check once the parsers are loaded, unless it has been called off or made by then. If
   * they can’t be loaded, nothing passes the check.
   * @param {() => void} run Function to make the check.
   */
  const waitForParsers = async (run) => {
    try {
      await loadParsers();
    } catch {
      // The check fails on its own
    }

    if (runCheck === run) {
      run();
    }
  };

  /**
   * Take a changed value.
   * @param {string} value Value.
   * @param {TrustedValue[]} [trustedValues] Values of the editor components in it, which can have
   * something active on purpose, like an embedded video.
   */
  const submit = (value, trustedValues = []) => {
    if (change && !runCheck && checkedValues === JSON.stringify([value, trustedValues])) {
      return;
    }

    cancel();

    if (!mayHaveActiveContent(value, getCheckConfig())) {
      release(value);
    } else if (value.length < LONG_VALUE_LENGTH && checkTime < MAX_CHECK_TIME && hasParsers()) {
      check(value, trustedValues);
    } else {
      /**
       * Check the value.
       */
      const run = () => {
        check(value, trustedValues);
      };

      runCheck = run;
      waiting = { value, trustedValues };

      if (hasParsers()) {
        timer = setTimeout(run, LONG_VALUE_DELAY);
      } else {
        // The user can type before they’re there
        waitForParsers(run);
      }
    }
  };

  return {
    /* eslint-disable jsdoc/require-jsdoc */
    get change() {
      return change;
    },
    get waitingValue() {
      return waiting?.value;
    },
    /* eslint-enable jsdoc/require-jsdoc */
    /**
     * Set the value the changes are compared with, like one that has just been imported.
     * @param {string} source Value.
     */
    setBaseline: (source) => {
      baseline = source;
      approvedValues = [];
      pastedValues = [];
    },
    /**
     * Remember a text the user has pasted, which they can be asked about.
     * @param {string} value Text.
     */
    addPastedValue: (value) => {
      if (mayHaveActiveContent(value, getCheckConfig())) {
        pastedValues.push(value);
      }
    },
    submit,
    /**
     * Hold back a change found earlier, like in an editor that has been removed since. It’s checked
     * again with the next change.
     * @param {string} value Value with the change.
     */
    hold: (value) => {
      cancel();
      checkedValues = '';
      change = { value, trustedValues: [], isPasted: false };
    },
    /**
     * Change the source of what is held back or yet to be checked.
     * @param {string} value New source.
     */
    edit: (value) => {
      const { trustedValues = [] } = waiting ?? change ?? {};

      if (change) {
        change = { ...change, value };
      }

      submit(value, trustedValues);
    },
    /**
     * Hand over what is held back, as the user has agreed to it.
     */
    keep: () => {
      if (change) {
        approvedValues.push(change.value);
        release(change.value);
      }
    },
    /**
     * Check a change found earlier, if it hasn’t been since.
     */
    recheck: () => {
      if (change && !waiting && !checkedValues) {
        submit(change.value, change.trustedValues);
      }
    },
    /**
     * Tell whether what is held back has been checked, unlike a change found earlier.
     * @returns {boolean} Result.
     */
    isChecked: () => !!checkedValues,
    /**
     * Make the check right away if it’s waiting for a pause. One waiting for the parsers goes on
     * doing so, as it could only fail without them.
     * @param {object} [options] Options.
     * @param {boolean} [options.force] Whether to make it even without the parsers, which holds
     * back the change. That’s for an editor that is going away.
     */
    flush: ({ force = false } = {}) => {
      if (force || hasParsers()) {
        runCheck?.();
      }
    },
    reset,
  };
};
