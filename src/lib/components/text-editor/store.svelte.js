import { generateElementId } from '@sveltia/utils/element';
import { untrack } from 'svelte';
import { loadParsers } from './conversion/active-content/check.js';
import { createChangeHold } from './conversion/active-content/hold.svelte.js';
import { convertHtmlToLexical, convertMarkdownToLexical } from './conversion/import.js';
import { normalizeConfig } from './config.js';

/**
 * @import { LexicalEditor } from 'lexical';
 * @import { Transformer } from '@lexical/markdown';
 * @import { TextEditorConfig, TextEditorSelectionState, TextEditorStore } from '#lib/typedefs.js';
 * @import { TrustedValue } from './conversion/active-content/check.js';
 */

/**
 * Function to call with the new input value whenever it changes, for each editor store; see
 * {@link syncEditorProps}.
 * @type {WeakMap<TextEditorStore, (inputValue: string) => void>}
 */
const inputValueListeners = new WeakMap();

/**
 * Create an editor editor store that contains all the states and configuration.
 * @returns {TextEditorStore} Store.
 */
export const createEditorStore = () => {
  /** @type {string} */
  const editorId = generateElementId('editor');
  /** @type {boolean} */
  let initialized = $state(false);
  /** @type {LexicalEditor | undefined} */
  let editor = $state();
  /** @type {Transformer[]} */
  let enabledTransformers = $state([]);
  /** @type {TextEditorConfig} */
  let config = $state(normalizeConfig({ useMarkdownShortcuts: true }));
  /** @type {string} */
  let inputValue = $state('');
  /** @type {TextEditorSelectionState} */
  let selection = $state({ blockNodeKey: null, blockType: 'paragraph', inlineTypes: [] });
  /** @type {boolean} */
  let useRichText = $state(true);
  /** @type {HTMLTextAreaElement | undefined} */
  let textArea = $state();
  /** @type {number} */
  let toolbarHeight = $state(0);
  /** @type {number} */
  let messageHeight = $state(0);
  /** @type {boolean} */
  let componentHasFocus = $state(false);
  /** @type {boolean} */
  let fullscreen = $state(false);
  /** @type {boolean} */
  let hasConverterError = $state(false);
  /** @type {boolean} */
  let showConverterError = $state(false);
  /** @type {boolean} */
  let pending = $state(false);
  /**
   * Number of editor operations started by the user that have yet to update the editor.
   * @type {number}
   */
  let runningOperations = $state(0);
  /**
   * Value last imported to the Lexical editor, and the Markdown or HTML the editor exports for it.
   * @type {{ source: string, exported: string } | undefined}
   */
  let lastImport = undefined;
  /**
   * Number of imports started, to tell the latest one.
   * @type {number}
   */
  let importCount = 0;
  /**
   * Whether the latest import is still in progress.
   * @type {boolean}
   */
  let importing = false;

  /** Gate that holds back a change that would make something active by mistake. */
  const changeHold = createChangeHold({
    /* eslint-disable jsdoc/require-jsdoc */
    getConfig: () => config,
    accept: (value) => {
      // eslint-disable-next-line no-use-before-define -- only called once the store is there
      store.setExportedValue(value);
    },
    /* eslint-enable jsdoc/require-jsdoc */
  });

  /**
   * Flag a conversion error, which takes the editor out of the rich text mode, and shows the error
   * to the user.
   * @param {boolean} newValue Whether there is an error.
   */
  const setConverterError = (newValue) => {
    hasConverterError = newValue;

    if (newValue) {
      useRichText = false;
      showConverterError = true;
    }
  };

  /**
   * Load the parsers the changes are checked with. The user can already type in the meantime, and
   * what they type is checked once the parsers are there. If they can’t be loaded, the rich text
   * mode is disabled, as no change could be checked, and the user goes on with the source.
   */
  const prepareCheck = async () => {
    try {
      await loadParsers();
    } catch (ex) {
      // The editor can be gone by now
      if (editor) {
        // Pass on what was just typed, so it’s in the source
        // eslint-disable-next-line no-use-before-define -- only called once the store is there
        store.flushExport?.({ force: true });
        setConverterError(true);
        // eslint-disable-next-line no-console
        console.error(ex);
      }
    }
  };

  /**
   * Get the value with a change that is held back or yet to be checked, if any.
   * @returns {string | undefined} Value.
   */
  const getUnsavedValue = () => changeHold.waitingValue ?? changeHold.change?.value;

  /**
   * Convert the Markdown or HTML {@link inputValue} to Lexical nodes, or the value held back, if
   * any. Disable the rich text mode and restore the original value when there is an error while
   * conversion.
   */
  const convertToLexical = async () => {
    if (!editor || !initialized) {
      return;
    }

    const heldValue = getUnsavedValue();
    const originalValue = inputValue;
    const value = heldValue ?? originalValue;

    importCount += 1;

    const importId = importCount;

    importing = true;

    // What’s held back is still compared with the last good value
    if (heldValue === undefined) {
      changeHold.setBaseline(originalValue ?? '');
    }

    // The value of a code editor is only code
    if (!config.isCodeEditor) {
      prepareCheck();
    }

    try {
      // We should avoid an empty editor; there should be at least one `<p>`, so give it an empty
      // string if the `value` is `undefined`
      // @see https://github.com/facebook/lexical/issues/2308
      const exported =
        config.format === 'html'
          ? await convertHtmlToLexical(editor, value || '')
          : await convertMarkdownToLexical(editor, value || '', enabledTransformers);

      // Skip an import superseded by a newer one, which sets its own value
      if (exported !== undefined) {
        lastImport = { source: value, exported };
      }
    } catch (ex) {
      // Go through the setter, so the editor actually falls back to the plain text mode
      setConverterError(true);
      inputValue = originalValue;
      // eslint-disable-next-line no-console
      console.error(ex);
    } finally {
      // An earlier import finishing last doesn’t end the latest one
      if (importId === importCount) {
        importing = false;
      }
    }
  };

  /**
   * Set the {@link inputValue}, and import it in the rich text mode.
   * @param {string} newValue New value.
   */
  const updateInputValue = (newValue) => {
    const hasChange = inputValue !== newValue;

    if (hasChange) {
      changeHold.reset();
    }

    // eslint-disable-next-line no-use-before-define -- only called once the store is there
    store.setExportedValue(newValue);

    if (useRichText && (hasChange || editor?.getEditorState().isEmpty())) {
      convertToLexical();
    }
  };

  /** @type {TextEditorStore} */
  const store = {
    /* eslint-disable jsdoc/require-jsdoc */
    get editor() {
      return editor;
    },
    set editor(newValue) {
      editor = newValue;
    },
    set enabledTransformers(newValue) {
      enabledTransformers = newValue;
    },
    get enabledTransformers() {
      return enabledTransformers;
    },
    get initialized() {
      return initialized;
    },
    set initialized(newValue) {
      initialized = newValue;
    },
    get config() {
      return config;
    },
    set config(newValue) {
      config = normalizeConfig(newValue);
      useRichText = config.modes[0] === 'rich-text' || config.isCodeEditor;
    },
    get inputValue() {
      return inputValue;
    },
    set inputValue(newValue) {
      // An editor without the plain text mode only shows the source to have it fixed. That’s over
      // with another value, unlike one the user is typing there
      if (inputValue !== newValue && !config.modes.includes('plain-text')) {
        useRichText = true;
      }

      updateInputValue(newValue);
    },
    get heldChange() {
      return changeHold.change;
    },
    get sourceValue() {
      return getUnsavedValue() ?? inputValue;
    },
    set sourceValue(newValue) {
      if (getUnsavedValue() === undefined) {
        updateInputValue(newValue);
      } else if (newValue === inputValue) {
        changeHold.reset();
      } else {
        changeHold.edit(newValue);
      }
    },
    get selection() {
      return selection;
    },
    set selection(newValue) {
      selection = newValue;
    },
    get controlId() {
      return useRichText ? `${editorId}-lexical-root` : `${editorId}-plain-text`;
    },
    get textArea() {
      return textArea;
    },
    set textArea(newValue) {
      textArea = newValue;
    },
    get toolbarHeight() {
      return toolbarHeight;
    },
    set toolbarHeight(newValue) {
      toolbarHeight = newValue;
    },
    get messageHeight() {
      return messageHeight;
    },
    set messageHeight(newValue) {
      messageHeight = newValue;
    },
    get componentHasFocus() {
      return componentHasFocus;
    },
    set componentHasFocus(newValue) {
      componentHasFocus = newValue;
    },
    get fullscreen() {
      return fullscreen;
    },
    set fullscreen(newValue) {
      fullscreen = newValue;
    },
    get useRichText() {
      return useRichText;
    },
    set useRichText(newValue) {
      useRichText = newValue;
    },
    get hasConverterError() {
      return hasConverterError;
    },
    set hasConverterError(newValue) {
      setConverterError(newValue);
    },
    get showConverterError() {
      return showConverterError;
    },
    set showConverterError(newValue) {
      showConverterError = newValue;
    },
    get pending() {
      return pending || runningOperations > 0 || changeHold.waitingValue !== undefined;
    },
    set pending(newValue) {
      pending = newValue;
    },
    get importing() {
      return importing;
    },
    editorId,
    convertToLexical,
    /**
     * Mark an operation the user started as running, which makes the content count as
     * {@link TextEditorStore.pending} until it’s done. Use it for an operation that only reaches
     * the editor after an `await`, such as a language change waiting for the highlighter to load:
     * the flag the editor sets for itself is cleared by every update it makes in the meantime,
     * including the one the focus move fires, so it can’t cover the wait.
     * @returns {() => void} Function to call once the operation has updated the editor. Calling it
     * more than once has no further effect.
     */
    startOperation: () => {
      runningOperations += 1;

      let done = false;

      return () => {
        if (!done) {
          done = true;
          runningOperations -= 1;
        }
      };
    },
    /**
     * Take a value exported from the Lexical editor after a change, which is held back if it would
     * make something active by mistake.
     * @param {string} value Exported value.
     * @param {TrustedValue[]} [trustedValues] Values of what has been added to it on purpose.
     */
    submitChange: (value, trustedValues) => {
      if (value === inputValue) {
        changeHold.reset();
      } else if (config.isCodeEditor) {
        store.setExportedValue(value);
      } else {
        changeHold.submit(value, trustedValues);
      }
    },
    addPastedValue: changeHold.addPastedValue,
    flushCheck: changeHold.flush,
    keepHeldChange: changeHold.keep,
    /**
     * Show a change held back earlier, compared with the current value.
     * @param {string} value Value with the change.
     */
    restoreHeldChange: (value) => {
      changeHold.setBaseline(inputValue ?? '');
      changeHold.hold(value);

      if (useRichText) {
        convertToLexical();
      }
    },
    /**
     * Check a change held back earlier, if it hasn’t been since the editor has it: as the source,
     * or once it’s exported from the Lexical editor.
     */
    recheckHeldChange: () => {
      if (!changeHold.change || changeHold.isChecked()) {
        return;
      }

      if (!useRichText) {
        changeHold.recheck();
      } else if (!importing) {
        convertToLexical();
      }
    },
    /**
     * Go back to the last good value.
     */
    discardHeldChange: () => {
      changeHold.reset();

      if (useRichText) {
        convertToLexical();
      }
    },
    /**
     * Get the value last imported if the given value, exported by the editor, is only that value
     * written in the editor’s own Markdown or HTML style.
     * @param {string} value Exported value.
     * @returns {string | undefined} Imported value, or `undefined` if the content has changed.
     */
    getImportedValue: (value) => (lastImport?.exported === value ? lastImport.source : undefined),
    /**
     * Set the input value to the one exported from the Lexical editor, without importing it back
     * into the editor, which would reset its nodes and selection.
     * @param {string} value Exported value.
     */
    setExportedValue: (value) => {
      if (inputValue !== value) {
        inputValue = value;
        // Another value may well be converted, so let the user try
        hasConverterError = false;
        inputValueListeners.get(store)?.(value);
      }
    },
    /**
     * Export the content of the Lexical editor right away, if it’s scheduled to be exported. The
     * editor root sets this while the editor is there.
     */
    flushExport: () => {},
    lastSelection: null,
    /* eslint-enable jsdoc/require-jsdoc */
  };

  return store;
};

/**
 * Keep the bindable props of a `<TextEditor>` or `<CodeEditor>` in sync with its editor store: the
 * `pending` flag, and the value and the held change going into and coming out of the editor. This
 * must be called during the component initialization, after the store is created.
 * @param {TextEditorStore} editorStore Editor store.
 * @param {object} args Arguments.
 * @param {() => string} args.getInputValue Read the props and return them as the editor input
 * value. The props read here are tracked, so the editor is updated whenever they change.
 * @param {(inputValue: string) => void} args.setValue Update the props with the editor input value
 * when it changes.
 * @param {(pending: boolean) => void} args.setPending Update the `pending` prop.
 * @param {() => string | undefined} [args.getHeldValue] Read the `heldValue` prop, which is tracked
 * as well.
 * @param {(heldValue: string | undefined) => void} [args.setHeldValue] Update the `heldValue` prop.
 */
export const syncEditorProps = (
  editorStore,
  { getInputValue, setValue, setPending, getHeldValue = () => undefined, setHeldValue = () => {} },
) => {
  /**
   * Input value last passed on to the props.
   * @type {string | undefined}
   */
  let appliedValue = undefined;
  /**
   * Latest input value, which may not have been passed on to the props yet.
   * @type {string | undefined}
   */
  let latestValue = undefined;
  /**
   * Held value last passed on to the props, or taken from them.
   * @type {string | undefined}
   */
  let appliedHeldValue = undefined;

  $effect(() => {
    setPending(editorStore.pending);
  });

  // An editor removed right after a change never converts it, so don’t leave a bound `pending` set
  // for good, which would hold up anything waiting for the change
  $effect(() => () => {
    setPending(false);
  });

  $effect(() => {
    // The root initializes the editor before these effects first run, and stays initialized
    /* v8 ignore next */
    if (!editorStore.initialized) {
      return;
    }

    const newValue = getInputValue();
    const newHeldValue = getHeldValue();
    const hasNewHeldValue = newHeldValue !== appliedHeldValue;

    appliedHeldValue = newHeldValue;

    untrack(() => {
      // This drops a change held back from another value, unless the app has given a new one along
      // with the value, like when it reuses the editor for another field
      editorStore.inputValue = newValue;

      if (!hasNewHeldValue || newHeldValue === editorStore.heldChange?.value) {
        return;
      }

      if (newHeldValue && newHeldValue !== newValue) {
        editorStore.restoreHeldChange(newHeldValue);
      } else if (editorStore.heldChange) {
        editorStore.discardHeldChange();
      }
    });
  });

  $effect(() => {
    // The root initializes the editor before these effects first run, and stays initialized
    /* v8 ignore next */
    if (!editorStore.initialized) {
      return;
    }

    const newValue = editorStore.inputValue;
    const newHeldValue = editorStore.heldChange?.value;

    appliedValue = newValue;
    appliedHeldValue = newHeldValue;

    // Both at once, as the effect above would otherwise take a value just replaced for a new one
    untrack(() => {
      setValue(newValue);
      setHeldValue(newHeldValue);
    });
  });

  // An editor being removed passes on what was just typed as it goes, either as the focus leaves it
  // or as `<LexicalRoot>` is destroyed, but the effect above is gone by then. Remember the change,
  // and pass it on once the removal is done: a teardown function only sees the state as it was
  // before, so it can’t tell whether the props have been changed from outside in the meantime,
  // e.g. in the same tick as the removal, in which case they win
  inputValueListeners.set(editorStore, (newValue) => {
    latestValue = newValue;
  });

  $effect(() => () => {
    queueMicrotask(() => {
      if (
        untrack(getInputValue) !== appliedValue ||
        // An app can give no held value in other ways, like an empty string
        (untrack(getHeldValue) || undefined) !== (appliedHeldValue || undefined)
      ) {
        return;
      }

      if (latestValue !== undefined && latestValue !== appliedValue) {
        setValue(latestValue);
      }

      // Unlike `pending`, a held change is left to the app, which can give it to a new editor
      const heldValue = untrack(() => editorStore.heldChange?.value);

      if (heldValue !== (appliedHeldValue || undefined)) {
        setHeldValue(heldValue);
      }
    });
  });
};
