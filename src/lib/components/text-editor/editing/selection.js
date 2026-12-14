/**
 * The state of the editor selection, for the toolbar.
 */

import {
  $isCodeHighlightNode as isCodeHighlightNode,
  $isCodeNode as isCodeNode,
} from '@lexical/code-core';
import { $isLinkNode as isLinkNode } from '@lexical/link';
import {
  $isListItemNode as isListItemNode,
  $isListNode as isListNode,
  ListNode,
} from '@lexical/list';
import { $isHeadingNode as isHeadingNode, $isQuoteNode as isQuoteNode } from '@lexical/rich-text';
import { $getNearestNodeOfType as getNearestNodeOfType } from '@lexical/utils';
import {
  ElementNode,
  $getNodeByKey as getNodeByKey,
  $getSelection as getSelection,
  $isElementNode as isElementNode,
  $isRangeSelection as isRangeSelection,
  $isTextNode as isTextNode,
  $setSelection as setSelection,
} from 'lexical';
import { BLOCK_BUTTON_TYPES, LIST_TYPES, TEXT_FORMAT_BUTTON_TYPES } from '../constants.js';
import { $getSelectedAlignment } from './alignment.js';
import { $findSelectedLink } from './link.js';
import { $getSelectedTableCellKey } from './table.js';

/**
 * @import { LexicalEditor, LexicalNode, PointType, RangeSelection } from 'lexical';
 * @import {
 * TextEditorBlockType,
 * TextEditorInlineType,
 * TextEditorSelectionState,
 * TextEditorStore,
 * } from '#lib/typedefs.js';
 */

/**
 * Get the given node itself if it’s an element node, or its nearest element node ancestor.
 * @param {LexicalNode} node Node.
 * @returns {ElementNode | null} Element node.
 */
export const getNearestElementNode = (node) =>
  node instanceof ElementNode ? node : getNearestNodeOfType(node, ElementNode);

/**
 * Get the block type of the given node, for the toolbar.
 * @param {ElementNode | null} node Block node, or its nearest element node.
 * @returns {TextEditorBlockType} Block type.
 */
const getBlockType = (node) => {
  if (!node) {
    return 'paragraph';
  }

  if (isHeadingNode(node)) {
    return /** @type {TextEditorBlockType} */ (`heading-${node.getTag().match(/\d/)?.[0]}`);
  }

  if (isListNode(node)) {
    const listType = node.getListType();

    return /** @type {TextEditorBlockType} */ (
      LIST_TYPES.find((list) => list.listType === listType)?.type
    );
  }

  if (isQuoteNode(node)) {
    return 'blockquote';
  }

  if (isCodeNode(node) || isCodeHighlightNode(node)) {
    return 'code-block';
  }

  const type = node.getType();

  if (BLOCK_BUTTON_TYPES.includes(/** @type {any} */ (type))) {
    return /** @type {TextEditorBlockType} */ (type);
  }

  return 'paragraph';
};

/**
 * Get the current selection’s block node key as well as block and inline level types.
 * @internal
 * @returns {TextEditorSelectionState} Current selection state.
 */
export const getSelectionTypes = () => {
  const selection = getSelection();

  if (!isRangeSelection(selection)) {
    return {
      blockNodeKey: null,
      blockType: 'paragraph',
      inlineTypes: [],
      // Several cells can be selected at once
      tableCellKey: $getSelectedTableCellKey(),
      alignment: '',
    };
  }

  const anchor = selection.anchor.getNode();
  /** @type {ElementNode | null} */
  let parent = null;
  /** @type {TextEditorInlineType[]} */
  const inlineTypes = TEXT_FORMAT_BUTTON_TYPES.filter((type) => selection.hasFormat(type));

  // Same rule as the link editor: the whole selection has to be in the same link
  if ($findSelectedLink()) {
    inlineTypes.push('link');
  }

  if (anchor.getType() !== 'root') {
    parent = getNearestElementNode(anchor);

    // `getNearestNodeOfType()` would return the link itself, so start from its parent to find the
    // block the link is in
    if (isLinkNode(parent)) {
      parent = parent.getParent();
    }

    if (isListItemNode(parent)) {
      parent = getNearestNodeOfType(parent, ListNode);
    }
  }

  const blockType = getBlockType(parent);

  return {
    blockNodeKey: parent?.getKey() ?? null,
    blockType,
    inlineTypes,
    tableCellKey: $getSelectedTableCellKey(),
    alignment: $getSelectedAlignment(),
  };
};

/**
 * Get a copy of the selection of the rich text editor, to restore it once the focus has left the
 * editor, for example to a dialog, which may clear the selection.
 * @param {TextEditorStore} editorStore Editor store.
 * @returns {RangeSelection | null} Selection, or `null` in the plain text mode or if there is no
 * text selection.
 */
export const saveSelection = ({ editor, useRichText }) => {
  if (!useRichText || !editor) {
    return null;
  }

  return editor.getEditorState().read(() => {
    const selection = getSelection();

    return isRangeSelection(selection) ? selection.clone() : null;
  });
};

/**
 * Check whether the given selection point still points to a node in the editor, within its text
 * or children.
 * @param {PointType} point Selection point.
 * @returns {boolean} Result.
 */
const $isValidPoint = ({ key, offset }) => {
  const node = getNodeByKey(key);

  // A node removed in the same update can still be found by its key
  if (!node?.isAttached()) {
    return false;
  }

  if (isTextNode(node)) {
    return offset <= node.getTextContentSize();
  }

  return isElementNode(node) && offset <= node.getChildrenSize();
};

/**
 * Restore the given selection within an editor update, as long as the nodes it points to are still
 * there, and its offsets still fit. Otherwise, the current selection is kept.
 * @param {RangeSelection | null} selection Saved selection.
 */
export const $restoreSelection = (selection) => {
  if (selection && $isValidPoint(selection.anchor) && $isValidPoint(selection.focus)) {
    // A selection is frozen once set, so set a copy, and keep the saved one for another restore
    setSelection(selection.clone());
  }
};

/**
 * Within an editor update, move the selection back to where it was when the focus last left the
 * editor, if it has been cleared since, like by a dialog taking the focus, so content inserted
 * meanwhile goes where the caret was. A selection made since, like where files are dropped, is
 * kept, and so is the selection while the editor has the focus. See
 * {@link TextEditorStore.lastSelection}.
 * @param {TextEditorStore} editorStore Editor store.
 * @param {LexicalEditor} editor Editor instance.
 */
export const $restoreLastSelection = ({ lastSelection }, editor) => {
  if (!getSelection() && !editor.getRootElement()?.contains(document.activeElement)) {
    $restoreSelection(lastSelection);
  }
};
