/**
 * Keeping Liquid code, as used by Jekyll, the way it was in HTML: code written with a character
 * reference, like `&#123;{ a }}`, is only text, but the reference is gone once the HTML is parsed.
 */

import { $isCodeNode as isCodeNode } from '@lexical/code-core';
import { $isLinkNode as isLinkNode } from '@lexical/link';
import {
  $getState as getState,
  $isTextNode as isTextNode,
  $setState as setState,
  createState,
} from 'lexical';

import { INERT_BRACE_PLACEHOLDER } from '../placeholder-chars.js';
import { getAllNodes } from '../nodes.js';
import { getElementComponent } from './components.js';

/**
 * @import { LexicalEditor, LexicalNode } from 'lexical';
 */

/**
 * Regular expression source to match a `{`, which can be a character reference.
 */
const BRACE = String.raw`(?:\{|&#0*123(?:;|(?!\d))|&#x0*7b(?:;|(?![\da-f]))|&lcub;|&lbrace;)`;
/**
 * Regular expression source to match a `%`, which can be a character reference.
 */
const PERCENT = String.raw`(?:%|&#0*37(?:;|(?!\d))|&#x0*25(?:;|(?![\da-f]))|&percnt;)`;
/**
 * Regular expression to match a `{` followed by another or a `%`, capturing the latter and the tags
 * between them. The import drops an element without content and joins those with the same format.
 */
const OPENING_REGEX = new RegExp(`${BRACE}(?=((?:<[^<>]*>)*)(${BRACE}|${PERCENT}))`, 'gi');
/**
 * Regular expression to match Liquid code.
 */
const LIQUID_REGEX = /\{\{[^{}]*\}\}|\{%(?:[^{}%]|%(?!\}))*%\}/g;
/**
 * Regular expression to match the start of Liquid code. A `{` at the end can become one with the
 * text of the next node.
 */
const LIQUID_START_REGEX = /\{(?=[{%]|$)/g;

/**
 * State of a text node, a code block or a link with Liquid code that was only text, holding the
 * imported text or title, with a placeholder before each `{` of such code. It stays with the node
 * as it’s edited, so changing the code can’t make it run.
 */
const inertLiquidState = createState('suiInertLiquid', {
  /**
   * Parse the state value.
   * @param {unknown} value Value.
   * @returns {string} Marked text, or an empty string for any other node.
   */
  parse: (value) => (typeof value === 'string' ? value : ''),
});

/**
 * Remove the placeholders from the given text.
 * @param {string} text Text.
 * @returns {string} Text without the placeholders.
 */
const removeMarks = (text) => text.replaceAll(INERT_BRACE_PLACEHOLDER, '');

/**
 * Put a placeholder before each `{` in HTML that would start Liquid code without the character
 * references.
 * @param {string} html HTML.
 * @returns {string} HTML with the placeholders.
 */
export const markInertLiquid = (html) =>
  /&(?:#|lcub|lbrace|percnt)|\{</i.test(html)
    ? html.replace(OPENING_REGEX, (brace, elements, next) =>
        brace === '{' && !elements && next.length === 1
          ? brace
          : `${INERT_BRACE_PLACEHOLDER}${brace}`,
      )
    : html;

/**
 * Remove the placeholders added with {@link markInertLiquid} where they can’t be kept: from an
 * element an editor component imports, which reads it on its own, and from the URL of a link, where
 * the `{` can be encoded instead.
 * @param {LexicalEditor} editor Editor instance.
 * @param {Document} dom Parsed document.
 */
export const tidyInertLiquid = (editor, dom) => {
  /**
   * Remove the placeholders from an element and its content.
   * @param {Element} element Element.
   */
  const removeAll = (element) => {
    const walker = dom.createTreeWalker(element, NodeFilter.SHOW_ALL);

    for (let node = /** @type {Node | null} */ (element); node; node = walker.nextNode()) {
      if (node.nodeType === Node.ELEMENT_NODE) {
        [.../** @type {Element} */ (node).attributes].forEach((attribute) => {
          attribute.value = removeMarks(attribute.value);
        });
      } else {
        node.nodeValue = removeMarks(node.nodeValue ?? '');
      }
    }
  };

  /**
   * Go through the elements in the given one.
   * @param {Element} parent Element.
   */
  const visit = (parent) => {
    [...parent.children].forEach((element) => {
      if (getElementComponent(editor, element)) {
        removeAll(element);

        return;
      }

      const url = element.getAttribute('href');

      if (url?.includes(INERT_BRACE_PLACEHOLDER)) {
        element.setAttribute('href', url.replaceAll(`${INERT_BRACE_PLACEHOLDER}{`, '%7B'));
      }

      visit(element);
    });
  };

  visit(dom.body);
};

/**
 * Remember which Liquid code in the imported nodes was only text, and remove the placeholders added
 * with {@link markInertLiquid} from them. Called within an editor update.
 * @param {LexicalNode[]} nodes Imported nodes.
 */
export const $rememberInertLiquid = (nodes) => {
  getAllNodes(nodes).forEach((node) => {
    if (isLinkNode(node)) {
      const title = node.getTitle();

      if (title?.includes(INERT_BRACE_PLACEHOLDER)) {
        setState(node, inertLiquidState, title);
        node.setTitle(removeMarks(title));
      }
    } else if (isTextNode(node)) {
      const text = node.getTextContent();
      const parent = node.getParent();

      if (text.includes(INERT_BRACE_PLACEHOLDER)) {
        // The text of a code block is replaced as it’s highlighted
        setState(isCodeNode(parent) ? parent : node, inertLiquidState, text);
        node.setTextContent(removeMarks(text));
      }
    }
  });
};

/**
 * Find the Liquid code in text.
 * @param {string} text Text.
 * @returns {Map<string, number[]>} Index of each occurrence by the code.
 */
const findLiquid = (text) => {
  /** @type {Map<string, number[]>} */
  const found = new Map();

  [...text.matchAll(LIQUID_REGEX)].forEach(({ 0: code, index }) => {
    const indexes = found.get(code);

    if (indexes) {
      indexes.push(index);
    } else {
      found.set(code, [index]);
    }
  });

  return found;
};

/**
 * Put a placeholder before each `{` in edited text that would start Liquid code, other than the
 * code that wasn’t only text when it was imported.
 * @param {string} text Edited text.
 * @param {string} source Imported text with the placeholders.
 * @returns {string} Text with the placeholders.
 */
const markEditedText = (text, source) => {
  const sourceCode = findLiquid(source);
  /** @type {Set<number>} */
  const liveStarts = new Set();

  findLiquid(text).forEach((starts, code) => {
    const isLive = (sourceCode.get(code) ?? []).map(
      (index) => source[index - 1] !== INERT_BRACE_PLACEHOLDER,
    );

    // If the same code was there both as text and to be run, and one is gone, it’s not known which
    if (isLive.length && (isLive.length === starts.length || !isLive.includes(false))) {
      starts
        .filter((_start, index) => isLive[index] ?? true)
        .forEach((start) => liveStarts.add(start));
    }
  });

  return text.replace(LIQUID_START_REGEX, (brace, index) =>
    liveStarts.has(index) ? brace : `${INERT_BRACE_PLACEHOLDER}${brace}`,
  );
};

/**
 * Regular expression to match a `{` at the end, along with its placeholder, if any.
 */
const TRAILING_BRACE_REGEX = new RegExp(`${INERT_BRACE_PLACEHOLDER}?\\{$`);
/** Whether {@link withInertLiquid} is running. */
let isExporting = false;

/**
 * Put a placeholder before each `{` in the text of a node that would start Liquid code that was
 * only text. Copied text has no placeholders.
 * @param {LexicalNode} node Text node, code block or link.
 * @param {string} text Text or title to be exported.
 * @returns {string} Text with the placeholders.
 */
export const hideInertLiquid = (node, text) => {
  const source = isExporting ? getState(node, inertLiquidState) : '';

  if (!source) {
    return text;
  }

  const markedText = removeMarks(source) === text ? source : markEditedText(text, source);

  // A `{` at the end is only followed by another if there’s text right after it
  return isTextNode(node.getNextSibling())
    ? markedText.replace(TRAILING_BRACE_REGEX, `${INERT_BRACE_PLACEHOLDER}{`)
    : markedText.replace(TRAILING_BRACE_REGEX, '{');
};

/**
 * Restore the characters in Liquid code that are escaped in HTML but don’t have to be, as Liquid
 * can’t read `{% if a &gt; b %}`. What could be read as a tag or a character reference stays
 * escaped, so the HTML is the same.
 * @param {string} html HTML.
 * @returns {string} HTML.
 */
const unescapeLiquid = (html) =>
  html.replace(LIQUID_REGEX, (code) =>
    code
      .replaceAll('&gt;', '>')
      .replace(/&lt;(?=[\s=\d"'])/g, '<')
      .replace(/&amp;(?=[\s"']|&amp;[\s"'])/g, '&'),
  );

/**
 * Export HTML with the Liquid code the way it was.
 * @param {() => string} exportNodes Function to export the nodes as HTML.
 * @returns {string} HTML.
 */
export const withInertLiquid = (exportNodes) => {
  isExporting = true;

  try {
    return unescapeLiquid(exportNodes().replaceAll(`${INERT_BRACE_PLACEHOLDER}{`, '&#123;'));
  } finally {
    isExporting = false;
  }
};
