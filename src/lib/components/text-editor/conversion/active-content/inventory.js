/**
 * Finding what can run a script, or load something that does, in content once it’s rendered. The
 * HTML is read the way a browser does, so there’s no need to know how a tag can be written. This
 * has nothing to do with how the editor reads the content, so it can tell if that went wrong.
 */

import { LIST_MARKER } from '../markdown/syntax.js';
import { findActiveTokens } from './template.js';

/**
 * @import { TextEditorSyntax } from '#lib/typedefs.js';
 */

/**
 * Position in the source.
 * @typedef {{ offset: number, line: number }} TreePoint
 */

/**
 * Node of a syntax tree. The nodes of all the parsers have the properties in common.
 * @typedef {object} TreeNode
 * @property {string} type Type.
 * @property {TreeNode[]} [children] Child nodes.
 * @property {string} [value] Source of HTML or an expression, or text.
 * @property {string} [url] URL of a link, an image or a definition.
 * @property {string} [identifier] Name of a definition, or the one a reference refers to.
 * @property {string | null} [name] Name of a JSX element.
 * @property {{ start: TreePoint, end: TreePoint }} [position]
 * Position. A text the GFM parser has split around a web address has none.
 */

/**
 * How a site escapes text in HTML. Some only do what’s needed there, while others escape `>` and
 * `"` as well. That matters after an unclosed comment or tag, which a `-->` or `">` in text, like
 * in a code block, can only close if it isn’t escaped.
 * @typedef {'minimal' | 'full'} Escaping
 */

/**
 * Something active.
 * @typedef {object} ActiveContent
 * @property {string} kind What it is, without anything from the content itself.
 * @property {string} description Its source, which is the same for the same content. The whitespace
 * is left out of account, as the editor can change how code is indented, or join its lines.
 * @property {Escaping} [onlyIf] How text has to be escaped for it to be active, if that matters.
 * @property {boolean} [isUnused] Whether it’s in a footnote without any reference, which isn’t on
 * the page.
 * @property {boolean} [isUncertain] Whether it may have no effect after all. It’s taken for active
 * in a new value, but not in the source, as that would hide it once it does become active.
 */

/**
 * Elements that run or load something on their own, or change how the page does.
 */
const ACTIVE_ELEMENTS = new Set([
  'base',
  'embed',
  'form',
  'frame',
  'iframe',
  'link',
  'meta',
  'object',
  'script',
  'style',
]);

/**
 * Regular expression to match a URL that runs a script or has the content in it.
 */
const ACTIVE_URL_REGEX = /^(?:javascript|vbscript|data):/i;

/**
 * Regular expression to match the attributes that have a URL, including those of an SVG animation
 * that can set one.
 */
const URL_ATTRIBUTE_REGEX =
  /^(?:(?:xlink:)?href|src|action|formaction|data|poster|background|from|to|by|values)$/i;

/**
 * HTML elements the blocks and the inline content are rendered as, by the type of the node. Any
 * other node with children is rendered as a `<div>`.
 * @type {Record<string, string>}
 */
const TAG_NAMES = {
  paragraph: 'p',
  emphasis: 'em',
  strong: 'strong',
  delete: 'del',
  linkReference: 'span',
};

/**
 * Regular expression to match the start of a `<noscript>` tag, up to the name.
 */
const NOSCRIPT_TAG_REGEX = /(<\/?)noscript(?=[\s/>]|$)/gi;
/**
 * Name of the element a `<noscript>` is read as. A browser that runs scripts takes everything in it
 * for text, up to the closing tag, but `DOMParser` doesn’t, as it runs none. It does so with this
 * obsolete element, which is otherwise the same.
 */
const NOSCRIPT_NAME = 'noembed';

/**
 * Check if a URL is active. A browser ignores the control characters and the whitespace in the
 * scheme.
 * @param {string} url URL.
 * @returns {boolean} Result.
 */
const isActiveUrl = (url) =>
  // eslint-disable-next-line no-control-regex
  ACTIVE_URL_REGEX.test(url.replace(/[\u0000-\u0020]/g, ''));

/**
 * Escape text for HTML.
 * @param {string} text Text.
 * @param {Escaping} [escaping] How to escape it. An attribute needs the default.
 * @returns {string} HTML.
 */
const escape = (text, escaping = 'full') => {
  const html = text.replaceAll('&', '&amp;').replaceAll('<', '&lt;');

  return escaping === 'full' ? html.replaceAll('>', '&gt;').replaceAll('"', '&quot;') : html;
};

/**
 * Regular expression to match the name of an attribute that runs a script. The attributes can be
 * written in ways that take kramdown to tell apart, like `a.b=" onclick="c"`, so it’s found
 * anywhere, even in quotes.
 */
const ACTIVE_ATTRIBUTE_REGEX = /(?:^|[^\w-])(?:on[a-z]+|srcdoc)\s*=/i;
/**
 * Regular expression to match the name in the definition of an attribute list, like
 * `{:name: onclick="a"}`, capturing the parts before and after another colon, which not every
 * version of kramdown has in a name. No space is needed after the colon.
 */
const ATTRIBUTE_LIST_NAME_REGEX = /^(\w[\w-]*):(?:([\w:-]*):)?/;
/**
 * Regular expression to match an extension of kramdown, like `{::comment}` or `{:/comment}`, which
 * would otherwise be an attribute list.
 */
const EXTENSION_REGEX = /^\{:(?::\w+(?:\s[^]*)?|\/(?:\w[\w-]*)?)\}$/;
/**
 * Regular expression source to match text without any syntax, other than a comment.
 */
const PLAIN_TEXT = String.raw`(?:[^\n\x60\\<{$|[\]*_~^]|<!--[ \w]*-->)*`;

/**
 * Regular expression to match what comes before an attribute list on the same line if the list is
 * text for sure: other text.
 */
const TEXT_BEFORE_LIST_REGEX = new RegExp(
  `^(?:[ \\t>]|(?:${LIST_MARKER}|:)(?=[ \\t]))*\\p{L}${PLAIN_TEXT}$`,
  'u',
);

/**
 * Regular expression to match the lines of a paragraph before an attribute list on the last one,
 * which belongs to the paragraph for sure.
 */
const PARAGRAPH_BEFORE_LIST_REGEX = new RegExp(`^(?:\\p{L}${PLAIN_TEXT}\\n)+$`, 'u');

/**
 * Regular expression to match what comes before an attribute list in a paragraph if the list
 * belongs to an element for sure: a link, an image or text in bold or italic.
 */
const ELEMENT_BEFORE_LIST_REGEX = new RegExp(
  [
    `^(?:\\p{L}${PLAIN_TEXT} )?`,
    String.raw`(?:!?\[[\p{L}\d ]+\]\([\w:/.#?=&%-]+\)|(\*\*?)[\p{L}\d]+\1)$`,
  ].join(''),
  'u',
);

/**
 * Regular expression to match what can come after such a list.
 */
const TEXT_AFTER_LIST_REGEX = new RegExp(`^${PLAIN_TEXT}$`);
/**
 * Regular expression to match a heading.
 */
const HEADING_REGEX = new RegExp(`^#{1,6} \\p{L}${PLAIN_TEXT}$`, 'u');
/**
 * Regular expression to match what can go on over blank lines, and that kramdown can take for code
 * or HTML with anything below in it, unlike other parsers. A comment on a line does no harm.
 */
const OPENING_REGEX = /<(?!!--[ \w]*-->)[a-z!?/]|\{:[:/]|\$\$|^[ \t>]*(?:`{3}|~{3})/im;
/**
 * Regular expression to match the start of a module in MDX, which can only be in a JSX element, and
 * has no indentation.
 */
const MODULE_REGEX = /^(?:import|export) /;

/**
 * Get all the nodes in a syntax tree.
 * @param {TreeNode} root Root of the tree.
 * @param {(node: TreeNode) => boolean} [hasNodes] Function to tell whether to go into a node.
 * @returns {TreeNode[]} Nodes in no particular order.
 */
const getNodes = (root, hasNodes = () => true) => {
  const nodes = [root];

  // The nodes added are visited as well
  for (let index = 0; index < nodes.length; index += 1) {
    if (hasNodes(nodes[index])) {
      nodes[index].children?.forEach((child) => {
        nodes.push(child);
      });
    }
  }

  return nodes;
};

/**
 * Render a syntax tree as HTML, as far as it matters to what’s active, with the HTML in it as is.
 * @param {TreeNode} node Node.
 * @param {Map<string, string>} urls URLs of the definitions by name.
 * @param {Escaping} escaping How to escape text.
 * @returns {string} HTML.
 */
const render = (node, urls, escaping) => {
  const { type, value = '', children = [] } = node;
  const url = escape(node.url ?? urls.get(node.identifier ?? '') ?? '');
  const tagName = TAG_NAMES[type] ?? 'div';
  /**
   * Render the child nodes.
   * @returns {string} HTML.
   */
  const renderChildren = () => children.map((child) => render(child, urls, escaping)).join('');

  switch (type) {
    case 'html':
      return value;
    case 'image':
    case 'imageReference':
      return `<img src="${url}">`;
    case 'link':
    case 'linkReference':
      return `<a href="${url}">${renderChildren()}</a>`;
    default:
      return node.children
        ? `<${tagName}>${renderChildren()}</${tagName}>`
        : escape(value, escaping);
  }
};

/**
 * Find what’s active in an element.
 * @param {Element} element Element.
 * @returns {ActiveContent[]} Active content.
 */
const findInElement = ({ localName, attributes, textContent, innerHTML }) => {
  const attributeList = [...attributes].map(({ name, value }) => ({ name, value }));

  // What’s in it is shown to those who have scripts turned off
  if (localName === NOSCRIPT_NAME && innerHTML.includes('<')) {
    return [{ kind: '<noscript> element', description: `<noscript>${innerHTML}` }];
  }

  // Unlike in any other template, what’s in it is on the page, but only once the browser has read
  // the page itself
  if (localName === 'template' && attributes.getNamedItem('shadowrootmode')) {
    return [{ kind: 'shadow root', description: `<template shadowrootmode>${innerHTML}` }];
  }

  if (ACTIVE_ELEMENTS.has(localName)) {
    const source = attributeList.map(({ name, value }) => ` ${name}="${value}"`).join('');
    const hasSource = localName === 'script' || localName === 'style';

    return [
      {
        kind: `<${localName}> element`,
        description: `<${localName}${source}>${hasSource ? textContent : ''}`,
      },
    ];
  }

  return attributeList.flatMap(({ name, value }) => {
    const description = `<${localName} ${name}="${value}">`;

    if (/^on/i.test(name)) {
      return [{ kind: 'event handler', description }];
    }

    if (/^srcdoc$/i.test(name)) {
      return [{ kind: 'srcdoc attribute', description }];
    }

    // An animation has several values
    const urls = /^values$/i.test(name) ? value.split(';') : [value];

    return URL_ATTRIBUTE_REGEX.test(name) &&
      urls.some(isActiveUrl) &&
      !(localName === 'img' && /^\s*data:image\//i.test(value))
      ? [{ kind: 'script or data URL', description }]
      : [];
  });
};

/**
 * Decode the character references in an attribute value.
 * @param {string} value Value.
 * @returns {string} Decoded value.
 */
const decodeReferences = (value) =>
  value.includes('&')
    ? (new DOMParser()
        .parseFromString(`<p title="${value.replaceAll('"', '&quot;')}">`, 'text/html')
        .querySelector('p')
        ?.getAttribute('title') ?? '')
    : value;

/**
 * Check if an attribute list of kramdown has an active attribute.
 * @param {string} content What’s in the list.
 * @returns {boolean} Result.
 */
const hasActiveAttribute = (content) =>
  ACTIVE_ATTRIBUTE_REGEX.test(content) ||
  decodeReferences(content)
    .split('=')
    .slice(1)
    .some((value) => isActiveUrl(value.replace(/^[\s"']+/, '')));

/**
 * Find the attribute lists of kramdown in a text, like `{: onclick="a"}`, and the definitions of
 * one, like `{:name: onclick="a"}`. A list ends at the first `}` that isn’t escaped, even in quotes
 * or on another line, or else at the last one.
 * @param {string} text Text.
 * @returns {{ start: number, end: number }[]} Positions in order.
 * @see https://kramdown.gettalong.org/syntax.html#attribute-list-definitions
 */
const findAttributeLists = (text) => {
  /** @type {{ start: number, end: number }[]} */
  const lists = [];
  const closingRegex = /(?<!\\)\}/g;
  const lastBrace = text.lastIndexOf('}');
  let start = text.indexOf('{:');

  // There’s nothing to close the ones after the last brace
  while (start !== -1 && start < lastBrace) {
    const [backslashes] = /** @type {RegExpMatchArray} */ (
      text.slice(Math.max(start - 100, 0), start).match(/\\*$/)
    );

    let next = start + 2;

    if (backslashes.length % 2 === 0 && text[start + 2] !== '}') {
      closingRegex.lastIndex = start + 3;

      next = (closingRegex.exec(text)?.index ?? lastBrace) + 1;

      if (!EXTENSION_REGEX.test(text.slice(start, next))) {
        lists.push({ start, end: next });
      }
    }

    start = text.indexOf('{:', next);
  }

  return lists;
};

/**
 * Find the active attribute lists of kramdown in Markdown: those with an active attribute, and
 * those that refer to one by its name. Any other parser has them as text. It takes kramdown itself
 * to tell what a list belongs to, if anything, so only the plain cases are told apart: a list in
 * the middle of text is left out, as it’s text as well, and one that may or may not have an effect
 * is marked as such.
 * @param {TreeNode[]} nodes Nodes of the Markdown.
 * @param {string} markdown Markdown.
 * @returns {ActiveContent[]} Active content.
 * @see https://kramdown.gettalong.org/syntax.html#block-ials
 */
const findActiveAttributeLists = (nodes, markdown) => {
  if (!markdown.includes('{:')) {
    return [];
  }

  const lines = markdown.split('\n');
  const topLevelNodes = new Set(nodes[0].children);
  const openingIndex = markdown.search(OPENING_REGEX);
  /**
   * Check if a line is blank or not there.
   * @param {number} index Index of the line.
   * @returns {boolean} Result.
   */
  const isBlank = (index) => /^[ \t]*$/.test(lines[index] ?? '');

  /**
   * Check if the first attribute list in a node has an effect for sure.
   * @param {TreeNode} node Node the list is in.
   * @param {{ start: number, end: number }} list Position of the list.
   * @param {boolean} isDefinition Whether the list is a definition, which only has to be there.
   * @returns {boolean} Result.
   */
  const isCertainList = (node, list, isDefinition) => {
    const { start, end } = /** @type {NonNullable<TreeNode['position']>} */ (node.position);

    if (
      node.type !== 'paragraph' ||
      !topLevelNodes.has(node) ||
      (start.offset && markdown[start.offset - 1] !== '\n') ||
      (openingIndex !== -1 && openingIndex < start.offset) ||
      !isBlank(end.line) ||
      /[\n|]/.test(markdown.slice(list.start, list.end))
    ) {
      return false;
    }

    const before = markdown.slice(start.offset, list.start);
    const after = markdown.slice(list.end, end.offset);
    const lineAbove = start.line - 2;
    // Kramdown doesn’t always read one with whitespace after it
    const isLineEnd = list.end === markdown.length || markdown[list.end] === '\n';

    if (!before && !isDefinition && HEADING_REGEX.test(lines[lineAbove] ?? '')) {
      return isLineEnd && isBlank(lineAbove - 1);
    }

    if (!isBlank(lineAbove)) {
      return false;
    }

    if (isDefinition || PARAGRAPH_BEFORE_LIST_REGEX.test(before)) {
      return isLineEnd && isDefinition === !before;
    }

    return ELEMENT_BEFORE_LIST_REGEX.test(before) && TEXT_AFTER_LIST_REGEX.test(after);
  };

  /** Starts of the lines with a list so far. */
  const listLines = new Set();

  const lists = nodes
    .filter(({ type }) => ['paragraph', 'heading', 'tableCell', 'html'].includes(type))
    .flatMap((node) => {
      const { start, end } = /** @type {NonNullable<TreeNode['position']>} */ (node.position);

      const codeSpans = getNodes(node)
        .flatMap(({ type, position }) => (type === 'inlineCode' && position ? [position] : []))
        .sort((a, b) => a.start.offset - b.start.offset);

      let spanIndex = 0;
      let lineStart = start.offset && markdown.lastIndexOf('\n', start.offset - 1) + 1;
      let lastPosition = start.offset;

      return findAttributeLists(markdown.slice(start.offset, end.offset))
        .map((list) => ({ start: list.start + start.offset, end: list.end + start.offset }))
        .map((list, index) => {
          while (codeSpans[spanIndex]?.end.offset <= list.start) {
            spanIndex += 1;
          }

          const lineBreak = markdown.slice(lastPosition, list.start).lastIndexOf('\n');

          if (lineBreak !== -1) {
            lineStart = lastPosition + lineBreak + 1;
          }

          lastPosition = list.start;

          const isFirstOnLine = !listLines.has(lineStart);

          listLines.add(lineStart);

          const isText =
            codeSpans[spanIndex]?.start.offset < list.start ||
            (isFirstOnLine &&
              node.type !== 'html' &&
              TEXT_BEFORE_LIST_REGEX.test(markdown.slice(lineStart, list.start)));

          const description = markdown.slice(list.start, list.end);
          const content = description.slice(2, -1);
          const [, name, nameEnd] = content.match(ATTRIBUTE_LIST_NAME_REGEX) ?? [];

          return {
            isText,
            description,
            names: name ? [name, ...(nameEnd ? [`${name}:${nameEnd}`] : [])] : [],
            isCertain: !isText && !index && isCertainList(node, list, !!name),
            isActive: hasActiveAttribute(content),
            // Anything that’s not an attribute can be the name of another list
            references: new Set(content.slice(name ? name.length + 1 : 0).match(/[\w:-]+/g)),
          };
        });
    })
    .filter(({ isText }) => !isText);

  /**
   * Get the names of the active definitions, including those that refer to another one.
   * @param {typeof lists} definitions Definitions.
   * @returns {Set<string>} Names.
   */
  const getActiveNames = (definitions) => {
    const activeNames = new Set(definitions.flatMap((list) => (list.isActive ? list.names : [])));
    /**
     * Names of the definitions that refer to another one, by the name of that one.
     * @type {Map<string, string[]>}
     */
    const referrers = new Map();

    definitions.forEach((list) => {
      list.references.forEach((reference) => {
        const names = referrers.get(reference) ?? [];

        names.push(...list.names);
        referrers.set(reference, names);
      });
    });

    // The names added are visited as well
    activeNames.forEach((activeName) => {
      referrers.get(activeName)?.forEach((name) => {
        activeNames.add(name);
      });
    });

    return activeNames;
  };

  const allDefinitions = lists.filter(({ names }) => names.length);
  const activeNames = getActiveNames(allDefinitions);
  const certainNames = getActiveNames(allDefinitions.filter(({ isCertain }) => isCertain));

  return lists
    .filter(
      ({ isActive, references }) =>
        isActive || [...references].some((name) => activeNames.has(name)),
    )
    .map(({ description, isCertain, isActive, references }) => ({
      kind: 'attribute list',
      description,
      ...(isCertain && (isActive || [...references].some((name) => certainNames.has(name)))
        ? {}
        : { isUncertain: true }),
    }));
};

/**
 * Find what’s active in a node of its own: an expression, a JSX element or a module of MDX.
 * @param {TreeNode} node Node.
 * @param {string} markdown Markdown the node is in.
 * @param {object} context Context.
 * @param {boolean} context.isMdx Whether the Markdown is MDX.
 * @param {Set<number | undefined>} context.moduleStarts Offsets where a paragraph can be a module.
 * @returns {ActiveContent[]} Active content.
 */
const findInNode = (
  { type, value, name, position, children = [] },
  markdown,
  { isMdx, moduleStarts },
) => {
  if (!isMdx || !position) {
    return [];
  }

  const source = markdown.slice(position.start.offset, position.end.offset);

  if (type === 'mdxFlowExpression' || type === 'mdxTextExpression') {
    return [{ kind: 'MDX expression', description: `{${value}}` }];
  }

  // A parser that doesn’t know JavaScript has a module as a paragraph
  // cspell:ignore mdxjs
  if (
    type === 'mdxjsEsm' ||
    (type === 'paragraph' && moduleStarts.has(position.start.offset) && MODULE_REGEX.test(source))
  ) {
    return [{ kind: 'MDX module', description: source }];
  }

  if (!name || !type.startsWith('mdxJsx')) {
    return [];
  }

  // Only the opening tag, as the content is described on its own
  const childStart = children[0]?.position?.start.offset;

  const tag = (
    childStart === undefined
      ? source.replace(/<\/[^<>]*>$/, '')
      : markdown.slice(position.start.offset, childStart)
  )
    // Along with the markers of a blockquote before the content
    .replace(/(?:\n[ \t>]*)+$/, '')
    .trim();

  // An HTML element does nothing without an attribute, like `<br />`
  return /^<[a-z][a-z\d]*\s*\/?>$/.test(tag) && !ACTIVE_ELEMENTS.has(name)
    ? []
    : [{ kind: 'JSX element', description: tag }];
};

/**
 * Tidy up the whitespace in descriptions, and remove duplicates.
 * @param {ActiveContent[]} items Active content.
 * @returns {ActiveContent[]} Active content.
 */
const normalize = (items) => [
  ...new Map(
    items.map((item) => {
      const description = item.description.replace(/\s+/g, ' ').trim();

      return [
        `${item.onlyIf ?? ''}:${!!item.isUnused}:${!!item.isUncertain}:${description}`,
        { ...item, description },
      ];
    }),
  ).values(),
];

/**
 * Find what’s active in HTML. This needs a DOM, which doesn’t run anything in it.
 * @param {string} html HTML.
 * @returns {ActiveContent[]} Active content.
 */
export const findActiveHtml = (html) => {
  const { documentElement } = new DOMParser().parseFromString(
    `<!DOCTYPE html><body>${html.replace(NOSCRIPT_TAG_REGEX, `$1${NOSCRIPT_NAME}`)}</body>`,
    'text/html',
  );

  // The attributes of a stray `<html>` or `<body>` tag are added to the element of the page
  return normalize(
    [documentElement, ...documentElement.querySelectorAll('*')].flatMap(findInElement),
  );
};

/**
 * Find what’s active in Markdown rendered as HTML, whichever way text is escaped.
 * @param {TreeNode} tree Syntax tree.
 * @param {Map<string, string>} urls URLs of the definitions by name.
 * @returns {ActiveContent[]} Active content.
 */
const findInRenderedHtml = (tree, urls) => {
  const html = render(tree, urls, 'full');
  const minimalHtml = render(tree, urls, 'minimal');
  const items = findActiveHtml(html);

  if (minimalHtml === html) {
    return items;
  }

  const minimalItems = findActiveHtml(minimalHtml);

  /**
   * Get what’s in a list but not in the other one.
   * @param {ActiveContent[]} list List.
   * @param {ActiveContent[]} otherList Other list.
   * @param {Escaping} onlyIf How text is escaped in the first one.
   * @returns {ActiveContent[]} Active content.
   */
  const getDifference = (list, otherList, onlyIf) => {
    const descriptions = new Set(otherList.map(({ description }) => description));

    return list
      .filter(({ description }) => !descriptions.has(description))
      .map((item) => ({ ...item, onlyIf }));
  };

  const fullOnly = getDifference(items, minimalItems, 'full');
  const fullOnlyDescriptions = new Set(fullOnly.map(({ description }) => description));

  return [
    ...items.filter(({ description }) => !fullOnlyDescriptions.has(description)),
    ...fullOnly,
    ...getDifference(minimalItems, items, 'minimal'),
  ];
};

/**
 * Move the footnotes in a syntax tree to where they are on the page: below the rest, if there’s a
 * reference to them.
 * @param {TreeNode} tree Syntax tree.
 * @returns {{ page: TreeNode, unusedNotes: TreeNode[] }} Tree of what’s on the page, and the
 * footnotes that aren’t.
 */
const moveFootnotes = (tree) => {
  /** @type {TreeNode[]} */
  const notes = [];

  /**
   * Take the footnotes out of a node.
   * @param {TreeNode} node Node.
   * @returns {TreeNode} Node without them.
   */
  const removeNotes = (node) => {
    if (!node.children) {
      return node;
    }

    const children = node.children.map(removeNotes);

    notes.push(...children.filter(({ type }) => type === 'footnoteDefinition'));

    return { ...node, children: children.filter(({ type }) => type !== 'footnoteDefinition') };
  };

  const body = removeNotes(tree);

  if (!notes.length) {
    return { page: tree, unusedNotes: [] };
  }

  /** @type {Set<TreeNode>} */
  const usedNotes = new Set();
  const nodes = getNodes(body);

  // The nodes added are visited as well
  for (let index = 0; index < nodes.length; index += 1) {
    const { type, identifier } = nodes[index];

    if (type === 'footnoteReference') {
      // The first footnote of a name is the one used
      const note = notes
        .filter((item) => item.identifier === identifier)
        .sort((a, b) => (a.position?.start.offset ?? 0) - (b.position?.start.offset ?? 0))[0];

      if (note && !usedNotes.has(note)) {
        usedNotes.add(note);
        nodes.push(...getNodes(note));
      }
    }
  }

  return {
    page: { ...body, children: [...(body.children ?? []), ...usedNotes] },
    unusedNotes: notes.filter((note) => !usedNotes.has(note)),
  };
};

/**
 * Find what’s active in Markdown read by a parser. A definition isn’t until there’s a reference to
 * it. Neither is a footnote, but what’s in one is found as well, as another parser may not take it
 * for one.
 * @param {TreeNode} tree Syntax tree.
 * @param {string} markdown Markdown.
 * @param {object} [options] Options.
 * @param {boolean} [options.isMdx] Whether the Markdown is MDX.
 * @param {TextEditorSyntax} [options.syntax] Syntax of a template language in the Markdown, which
 * isn’t read in code.
 * @param {boolean} [options.skipsErrors] Whether to go past what can’t be read of the syntax.
 * @returns {ActiveContent[]} Active content.
 */
export const findActiveMarkdown = (
  tree,
  markdown,
  { isMdx = false, syntax, skipsErrors = false } = {},
) => {
  const nodes = getNodes(tree);
  const topLevelNodes = new Set(tree.children);

  // The first definition of a name is the one used
  const urls = new Map(
    nodes
      .filter(({ type }) => type === 'definition')
      .map(({ identifier = '', url = '' }) => /** @type {const} */ ([identifier, url]))
      .reverse(),
  );

  /**
   * Get the positions of nodes.
   * @param {TreeNode[]} items Nodes.
   * @returns {{ start: number, end: number }[]} Positions in order.
   */
  const getRanges = (items) =>
    items
      .flatMap(({ position }) =>
        position ? [{ start: position.start.offset, end: position.end.offset }] : [],
      )
      .sort((a, b) => a.start - b.start);

  const tokens = syntax
    ? findActiveTokens(markdown, syntax, {
        codeRanges: getRanges(nodes.filter(({ type }) => type === 'code' || type === 'inlineCode')),
        blockStarts: new Set(getRanges([...topLevelNodes]).map(({ start }) => start)),
        skipsErrors,
      })
    : [];

  // The nodes are copied below, so remember their positions
  const moduleStarts = new Set(
    (isMdx ? getNodes(tree, ({ type }) => type === 'root' || type === 'mdxJsxFlowElement') : [])
      .map(({ position }) => position?.start.offset)
      .filter((offset) => !offset || markdown[offset - 1] === '\n'),
  );

  const { page, unusedNotes } = moveFootnotes(tree);

  /**
   * Find what’s active in a part of the tree.
   * @param {TreeNode} part Part.
   * @returns {ActiveContent[]} Active content.
   */
  const findInPart = (part) => [
    ...findInRenderedHtml(part, urls),
    ...getNodes(part).flatMap((node) => findInNode(node, markdown, { isMdx, moduleStarts })),
  ];

  return normalize([
    ...tokens,
    ...findInPart(page),
    ...unusedNotes.flatMap(findInPart).map((item) => ({ ...item, isUnused: true })),
    ...(isMdx ? [] : findActiveAttributeLists(nodes, markdown)),
  ]);
};
