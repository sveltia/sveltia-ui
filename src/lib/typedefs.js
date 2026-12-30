/**
 * @import { Snippet } from 'svelte';
 * @import { Transformer } from '@lexical/markdown';
 * @import { LexicalEditor, LexicalNode, RangeSelection, TextNode } from 'lexical';
 */

/**
 * @typedef {object} ContainerProps
 * @property {string} [class] The `class` attribute on the wrapper element.
 * @property {Snippet} [children] Primary slot content.
 */

/**
 * @typedef {object} WidgetStateProps
 * @property {boolean} [hidden] Whether to hide the widget.
 * @property {boolean} [disabled] Whether to disable the widget. An alias of the `aria-disabled`
 * attribute.
 */

/**
 * @typedef {object} FormFieldStateProps
 * @property {boolean} [readonly] Whether to make the widget read-only. An alias of the
 * `aria-readonly` attribute.
 * @property {boolean} [required] Whether to mark the widget required. An alias of the
 * `aria-required` attribute.
 * @property {boolean} [invalid] Whether to mark the widget invalid. An alias of the `aria-invalid`
 * attribute.
 */

/**
 * @typedef {object} ButtonProps
 * @property {HTMLButtonElement} [element] Reference to the `<button>` element.
 * @property {string} [class] The `class` attribute on the `<button>` element.
 * @property {'button' | 'submit' | 'reset'} [type] The `type` attribute on the `<button>` element.
 * @property {string} [role] The `role` attribute on the `<button>` element.
 * @property {string} [name] The `data-name` attribute on the `<button>` element.
 * @property {any} [value] The `data-value` attribute on the `<button>` element.
 * @property {string} [valueType] Data type of the `value`. Typically `string`, `number`, `boolean`
 * or `null`. Default: auto detect.
 * @property {boolean} [hidden] Whether to hide the widget. An alias of the `aria-hidden` attribute.
 * @property {boolean} [disabled] Whether to disable the widget. An alias of the `aria-disabled`
 * attribute.
 * @property {boolean} [readonly] Whether to make the widget read-only. An alias of the
 * `aria-readonly` attribute used in certain roles, including `checkbox`, `listbox`, `slider` and
 * `textbox`.
 * @property {boolean | 'mixed'} [pressed] Whether to mark the widget pressed. An alias of the
 * `aria-pressed` attribute.
 * @property {string} [keyShortcuts] Keyboard shortcuts. An alias of the `aria-keyshortcuts`
 * attribute. Accepts the special `Accel` key, which will be replaced with `Control` or `Meta`
 * depending on the user’s operating system.
 * @property {string} [label] Text label displayed on the button.
 * @property {'ltr' | 'rtl' | 'auto'} [labelDir] The `dir` attribute on the label element.
 * Use `auto` to isolate a user-authored label whose text direction is unknown, so it cannot
 * be reordered by the surrounding UI direction.
 * @property {number} [lines] Number of lines to show the label. Overflowing text will be truncated.
 * @property {'primary' | 'secondary' | 'tertiary' | 'ghost' | 'link'} [variant] The style variant
 * of the button.
 * @property {'small' | 'medium' | 'large'} [size] The size of the button.
 * @property {boolean} [iconic] Whether to only show an icon on the button and trim the padding.
 * @property {boolean} [pill] Whether to make the button rounded.
 * @property {boolean} [flex] Make the button width flexible.
 * @property {PopupPosition} [popupPosition] Where to show the dropdown menu.
 * @property {boolean} [showPopupBackdrop] Whether to show the backdrop for the popup.
 * @property {string} [tooltip] Text of a tooltip shown while the pointer rests on the button or the
 * keyboard focus is on it, such as the label of an `iconic` button, which has no visible text. It
 * isn’t shown while the button is `disabled`, as the button then gets neither pointer events nor
 * the focus, so don’t use it to explain why the button is disabled.
 * @property {'auto' | 'top' | 'bottom' | 'left' | 'right'} [tooltipPosition] Side of the button
 * to show the tooltip on. Default: `auto`, which is below it. The tooltip moves to the opposite
 * side when there’s no room, and `left` and `right` are swapped in a right-to-left context.
 * @property {Snippet} [children] Primary slot content.
 * @property {Snippet} [startIcon] Start icon slot content.
 * @property {Snippet} [endIcon] End icon slot content.
 * @property {Snippet} [popup] Popup slot content.
 * @property {(event: CustomEvent) => void} [onChange] Custom `Change` event handler.
 * @property {(event: CustomEvent) => void} [onSelect] Custom `Select` event handler.
 * @property {(event: CustomEvent) => void} [onToggle] Custom `Toggle` event handler.
 */

/**
 * @typedef {object} ModalProps
 * @property {string} [class] The `class` attribute on the content element.
 * @property {'dialog' | 'alertdialog' | 'none'} [role] The `role` attribute on the `<dialog>`
 * element.
 * @property {boolean} [open] Whether to show the modal.
 * @property {boolean} [modal] Whether to show the `<dialog>` element as a modal, which makes the
 * rest of the page `inert` until it’s closed. Default: `true`. If `false`, the page can still be
 * scrolled and used while the dialog is open, and the Escape key only dismisses the dialog while
 * the focus is within it. `lightDismiss` has no effect then, as clicks outside the content go to
 * the page.
 * @property {boolean} [showBackdrop] Whether to show the backdrop. Default: `false` on a bare
 * modal; components built on it, like `<Dialog>`, may choose another.
 * @property {boolean} [lightDismiss] Whether to close the modal when the backdrop (outside of the
 * modal) is clicked.
 * @property {boolean} [escapeDismiss] Whether to close the modal when the Escape key is pressed.
 * @property {boolean} [keepContent] Whether to keep the `<dialog>` element and its content in the
 * DOM tree while the modal is not displayed. By default, these are mounted only while the modal is
 * open, and unmounted once the closing transition is complete.
 * @property {boolean} [restoreFocus] Whether to move the focus back to the element that had it
 * before the modal was opened. Default: `true`. Disable this if the consumer takes care of the
 * focus itself once the modal is closed, such as when the modal is opened from a rich text editor,
 * where refocusing the element would reset the caret and discard the user’s selection.
 * @property {boolean} [keepFocus] Whether to leave the focus where it is when the modal opens,
 * rather than moving it into the modal. Meant for a non-modal popup whose anchor keeps the focus,
 * such as the text field of an editable `<Combobox>`. Default: `false`.
 * @property {HTMLDialogElement} [dialog] A reference to the `<dialog>` element.
 * @property {Snippet} [children] Primary slot content.
 * @property {Snippet} [extraContent] Extra slot content.
 * @property {(event: CustomEvent) => void} [onOpening] Custom `Opening` event handler.
 * @property {(event: CustomEvent) => void} [onOpen] Custom `Open` event handler.
 * @property {(event: CustomEvent) => void} [onOk] Custom `Ok` event handler.
 * @property {(event: CustomEvent) => void} [onCancel] Custom `Cancel` event handler.
 * @property {(event: CustomEvent) => void} [onClosing] Custom `Closing` event handler.
 * @property {(event: CustomEvent) => void} [onClose] Custom `Close` event handler.
 */

/**
 * Props labelling a modal with a header, like `<Dialog>` and `<Drawer>`.
 * @typedef {object} ModalLabelProps
 * @property {string} [title] Text label displayed on the header. Either this or `ariaLabelledby` is
 * required for the modal to have an accessible name. With a custom `header` snippet, it’s used as
 * the modal’s `aria-label` instead.
 * @property {string} [ariaLabelledby] ID of the element that labels the modal, typically a heading
 * inside a custom `header` snippet. Takes precedence over `title` for the accessible name.
 */

/**
 * Props of `<Dialog>`, including those labelling it.
 * @typedef {ModalLabelProps & DialogOwnProps} DialogProps
 */

/**
 * Props of `<Dialog>` other than those labelling it; see {@link DialogProps}.
 * @typedef {object} DialogOwnProps
 * @property {'dialog' | 'alertdialog'} [role] The `role` attribute on the `<dialog>` element.
 * @property {'x-small' | 'small' | 'medium' | 'large' | 'x-large'} [size] Width of the dialog.
 * @property {string} [class] The `class` attribute on the `<dialog>` element.
 * @property {boolean} [open] Whether to open the dialog.
 * @property {boolean} [modal] Whether to open the dialog as a modal, which makes the rest of the
 * page `inert` and dims it with a backdrop. Default: `true`. If `false`, the page can still be
 * scrolled and used while the dialog is open, so the user can refer to it before answering.
 * @property {boolean} [showBackdrop] Whether to dim the page behind the dialog. Default: the value
 * of `modal`. A non-modal dialog can have one as well to make it stand out, while the page behind
 * it can still be scrolled and used.
 * @property {boolean} [movable] Whether the user can move the dialog around by dragging its header,
 * so as to see what’s behind it. The dialog is kept within the viewport, and goes back to the
 * center whenever it’s opened or the viewport is resized. Default: `false`.
 * @property {boolean} [showClose] Whether to show the Close button on the header.
 * @property {boolean} [showOk] Whether to show the OK button on the footer.
 * @property {boolean} [showCancel] Whether to show the Cancel button on the footer.
 * @property {string} [okLabel] Text label displayed on the OK button.
 * @property {string} [okShortcuts] Keyboard shortcuts for the OK button. An alias of the
 * `aria-keyshortcuts` attribute. Accepts the special `Accel` key, which will be replaced with
 * `Control` or `Meta` depending on the user’s operating system.
 * @property {boolean} [okDisabled] Whether to disable the OK button.
 * @property {string} [cancelLabel] Text label displayed on the Cancel button.
 * @property {string} [cancelShortcuts] Keyboard shortcuts for the Cancel button. An alias of the
 * `aria-keyshortcuts` attribute. Accepts the special `Accel` key, which will be replaced with
 * `Control` or `Meta` depending on the user’s operating system.
 * @property {boolean} [cancelDisabled] Whether to disable the Cancel button.
 * @property {boolean} [focusInput] Whether to automatically focus the first editable input field,
 * skipping read-only and disabled ones, or the primary action button. Default: `true`. If `false`,
 * or if the dialog has neither, the `<dialog>` element gets focused instead, so the focus is always
 * moved into the modal. The focus is left alone if it has already moved into the dialog content by
 * then, like when the user has clicked an input field.
 * @property {() => boolean | void | Promise<boolean | void>} [onBeforeOk] Function called when the
 * OK button is clicked, before the dialog closes, to save what the user has entered, for instance.
 * The OK button is disabled until it’s done. If it returns `false`, or throws, the dialog stays
 * open with what the user has entered, so they can correct it after a failed request, and `onOk`
 * isn’t called.
 * @property {boolean} [lightDismiss] Whether to close the modal when the backdrop (outside of the
 * modal) is clicked.
 * @property {string} [value] Value entered on the textbox.
 * @property {Snippet} [children] Primary slot content.
 * @property {Snippet} [header] Header slot content.
 * @property {Snippet} [headerExtra] Header extra slot content.
 * @property {Snippet} [footer] Footer slot content.
 * @property {Snippet} [footerExtra] Footer extra slot content.
 * @property {Snippet} [closeIcon] Close icon slot content.
 * @property {Snippet} [extraContent] Extra content slot content.
 */

/**
 * @typedef {object} MenuItemProps
 * @property {string} [class] The `class` attribute on the wrapper element.
 * @property {'menuitem' | 'menuitemcheckbox' | 'menuitemradio'} [role] The `role` attribute on the
 * `<button>` element.
 * @property {boolean} [hidden] Whether to hide the widget. An alias of the `aria-hidden`
 * attribute.
 * @property {boolean} [disabled] Whether to disable the widget. An alias of the `aria-disabled`
 * attribute.
 * @property {boolean} [checked] Whether to check the widget. An alias of the `aria-checked`
 * attribute.
 * @property {string} [label] Text label displayed on the item.
 * @property {'ltr' | 'rtl' | 'auto'} [labelDir] The `dir` attribute on the label element.
 * Use `auto` to isolate a user-authored label whose text direction is unknown, so it cannot
 * be reordered by the surrounding UI direction.
 * @property {Snippet} [children] Primary slot content.
 * @property {Snippet} [startIcon] Start icon slot content.
 * @property {Snippet} [endIcon] End icon slot content.
 * @property {Snippet} [chevronIcon] Chevron icon slot content.
 * @property {Snippet} [items] Items slot content.
 * @property {(event: CustomEvent) => void} [onChange] Custom `Change` event handler.
 * @property {(event: CustomEvent) => void} [onSelect] Custom `Select` event handler.
 */

/**
 * A live view of an `<Option>`’s props, registered with the ancestor `<Combobox>` so that it can
 * resolve labels and the initial value while the options are not rendered.
 * @typedef {object} OptionEntry
 * @property {any} value The option’s value.
 * @property {string} label The option’s text label.
 * @property {string} [searchValue] The value the option is searched by.
 * @property {string} [name] The option’s name.
 * @property {string} type Data type of the `value`.
 * @property {boolean} selected Whether the option is selected. Writable.
 * @property {boolean} disabled Whether the option is disabled.
 */

/**
 * @typedef {object} LabelAboveProps
 * @property {boolean} [showLabelAbove] Whether to display the field’s accessible label, its
 * `aria-label` or the equivalent prop, as a label above the field. Unlike the inline label of a
 * `<TextInput>`, it stays visible while the field has focus or a value, so it suits a form where
 * the user needs to know what each field is for. A click on it focuses the field.
 */

/**
 * @typedef {object} ComboboxProps
 * @property {string} [class] The `class` attribute on the wrapper element.
 * @property {boolean} [hidden] Whether to hide the widget.
 * @property {boolean} [disabled] Whether to disable the widget. An alias of the `aria-disabled`
 * attribute.
 * @property {boolean} [readonly] Whether to make the widget read-only. An alias of the
 * `aria-readonly` attribute.
 * @property {boolean} [required] Whether to mark the widget required. An alias of the
 * `aria-required` attribute.
 * @property {boolean} [invalid] Whether to mark the widget invalid. An alias of the `aria-invalid`
 * attribute.
 * @property {any} [value] Selected option’s value.
 * @property {boolean} [editable] Whether to make the `combobox` editable.
 * @property {'ghost'} [variant] The style variant of the non-editable combobox. `ghost` leaves out
 * the border and background, and makes the widget as wide as the selected option, which suits a
 * toolbar. Default: a box like a text field.
 * @property {'small' | 'medium'} [size] The size of the non-editable combobox, which matches that
 * of a button. Default: `medium`.
 * @property {PopupPosition} [position] Where to show the dropdown menu.
 * @property {number} [filterThreshold] Number of items to start showing the filter. Default: `5`.
 * Use `-1` to always hide the filter.
 * @property {'none' | 'list' | 'both'} [autocomplete] How the editable combobox suggests options
 * as the user types, following the APG’s examples. An alias of the `aria-autocomplete` attribute.
 * `none` shows the options as they are, which suits options that already match the text, such as
 * the results of a remote search. `list` filters them by the text. `both` also completes the text
 * inline with the first option whose label starts with it, selecting the completed part, which
 * suits options whose value is their label, the default. Default: `list`.
 * @property {boolean} [autoHighlight] Whether to give the visual focus to the first option as the
 * user types in the editable combobox, so Enter picks it rather than keeping the text. Moving the
 * caret takes it off again. Default: `false`.
 * @property {boolean} [pickOnLeave] Whether moving the focus out of the editable combobox picks the
 * option with the visual focus, like the automatic selection of the APG’s pattern, rather than
 * keeping the text. Default: `false`.
 * @property {boolean} [highlighted] Whether an option of the editable combobox has the visual
 * focus, so Enter picks it. Bind it to read the state. Read-only.
 * @property {boolean} [selectOnTypeAhead] Whether typing on the collapsed, non-editable combobox
 * selects the matching option. If `false`, it opens the dropdown and carries the typed characters
 * over to the filter instead. Default: `true`.
 * @property {string} [ariaLabel] The `aria-label` attribute on the wrapper element.
 * @property {Snippet} [children] Primary slot content.
 * @property {Snippet} [chevronIcon] Chevron icon slot content.
 * @property {(event: CustomEvent) => void} [onChange] Custom `change` event handler. The
 * editable combobox also fires it as the user types, with the text as the value.
 * @property {(event: CustomEvent) => void} [onSelect] Custom `Select` event handler, fired when an
 * option is picked from the dropdown, unlike `Change`, which the editable combobox also fires as
 * the user types. The `detail` is that of the `Change` event.
 */

/**
 * @typedef {object} TextInputProps
 * @property {HTMLInputElement} [element] Reference to the `<input>` element.
 * @property {'textbox' | 'searchbox' | 'combobox' | 'spinbutton' | 'gridcell'} [role] The `role`
 * attribute on the `<input>` element.
 * @property {string} [keyShortcuts] Keyboard shortcuts. An alias of the `aria-keyshortcuts`
 * attribute. Accepts the special `Accel` key, which will be replaced with `Control` or `Meta`
 * depending on the user’s operating system.
 * @property {'ltr' | 'rtl' | 'auto'} [dir] The `dir` attribute on the `<input>` element.
 * @property {string} [name] The `name` attribute on the `<input>` element.
 * @property {boolean} [showInlineLabel] Whether to display `aria-label` over the `<input>` element
 * if it’s empty, just like how the HTML `placeholder` attribute works.
 * @property {'text' | 'decimal' | 'numeric' | 'tel' | 'search' | 'email' | 'url'} [inputmode] The
 * `inputmode` attribute on the `<input>`.
 * @property {boolean} [flex] Make the text input container flexible.
 * @property {boolean} [monospace] Whether to use a monospace font for the input text.
 * @property {boolean | number} [debounce] Whether to debounce the `input` event. If `true`, the
 * `input` event will be debounced by 300ms. If a number is provided, it will be used as the
 * debounce delay in milliseconds. This is useful for performance optimization when the input event
 * triggers expensive operations like API calls. Default: `false`.
 * @property {string} [class] The `class` attribute on the wrapper element.
 * @property {boolean} [hidden] Whether to hide the widget.
 * @property {boolean} [disabled] Whether to disable the widget. An alias of the `aria-disabled`
 * attribute.
 * @property {boolean} [readonly] Whether to make the widget read-only. An alias of the
 * `aria-readonly` attribute.
 * @property {boolean} [required] Whether to mark the widget required. An alias of the
 * `aria-required` attribute.
 * @property {boolean} [invalid] Whether to mark the widget invalid. An alias of the `aria-invalid`
 * attribute.
 * @property {string} [ariaLabel] `aria-label` attribute.
 * @property {Snippet} [children] Primary slot content.
 */

/**
 * @typedef {object} KeyboardEventHandlers
 * @property {(event: KeyboardEvent) => void} [onkeydown] `keydown` event handler.
 * @property {(event: KeyboardEvent) => void} [onkeyup] `keyup` event handler.
 * @property {(event: KeyboardEvent) => void} [onkeypress] `keypress` event handler.
 */

/**
 * @typedef {object} MouseEventHandlers
 * @property {(event: MouseEvent) => void} [onmouseenter] `mouseenter` event handler.
 * @property {(event: MouseEvent) => void} [onmouseleave] `mouseleave` event handler.
 * @property {(event: MouseEvent) => void} [onmouseover] `mouseover` event handler.
 * @property {(event: MouseEvent) => void} [onmousedown] `mousedown` event handler.
 * @property {(event: MouseEvent) => void} [onmouseup] `mouseup` event handler.
 * @property {(event: MouseEvent) => void} [onmousemove] `mousemove` event handler.
 * @property {(event: MouseEvent) => void} [onmouseout] `mouseout` event handler.
 * @property {(event: MouseEvent) => void} [onclick] `click` event handler.
 * @property {(event: MouseEvent) => void} [ondblclick] `dblclick` event handler.
 */

/**
 * @typedef {object} PointerEventHandlers
 * @property {(event: PointerEvent) => void} [onpointerover] `pointerover` event handler.
 * @property {(event: PointerEvent) => void} [onpointerenter] `pointerenter` event handler.
 * @property {(event: PointerEvent) => void} [onpointerdown] `pointerdown` event handler.
 * @property {(event: PointerEvent) => void} [onpointermove] `pointermove` event handler.
 * @property {(event: PointerEvent) => void} [onpointerrawupdate] `pointerrawupdate` event handler.
 * @property {(event: PointerEvent) => void} [onpointerup] `pointerup` event handler.
 * @property {(event: PointerEvent) => void} [onpointercancel] `pointercancel` event handler.
 * @property {(event: PointerEvent) => void} [onpointerout] `pointerout` event handler.
 * @property {(event: PointerEvent) => void} [onpointerleave] `pointerleave` event handler.
 * @property {(event: PointerEvent) => void} [ongotpointercapture] `gotpointercapture` event
 * handler.
 * @property {(event: PointerEvent) => void} [onlostpointercapture] `lostpointercapture` event
 * handler.
 */

/**
 * @typedef {object} FocusEventHandlers
 * @property {(event: FocusEvent) => void} [onfocus] `focus` event handler.
 * @property {(event: FocusEvent) => void} [onblur] `blur` event handler.
 * @property {(event: FocusEvent) => void} [onfocusin] `focusin` event handler.
 * @property {(event: FocusEvent) => void} [onfocusout] `focusout` event handler.
 */

/**
 * @typedef {object} DragEventHandlers
 * @property {(event: DragEvent) => void} [ondragstart] `dragstart` event handler.
 * @property {(event: DragEvent) => void} [ondrag] `drag` event handler.
 * @property {(event: DragEvent) => void} [ondragenter] `dragenter` event handler.
 * @property {(event: DragEvent) => void} [ondragleave] `dragleave` event handler.
 * @property {(event: DragEvent) => void} [ondragover] `dragover` event handler.
 * @property {(event: DragEvent) => void} [ondrop] `drop` event handler.
 * @property {(event: DragEvent) => void} [ondragend] `dragend` event handler.
 */

/**
 * @typedef {KeyboardEventHandlers & MouseEventHandlers & PointerEventHandlers & FocusEventHandlers
 * & DragEventHandlers} CommonEventHandlers
 */

/**
 * @typedef {object} InputEventHandlers
 * @property {(event: Event) => void} [oninput] `input` event handler.
 * @property {(event: Event) => void} [onbeforeinput] `beforeinput` event handler.
 * @property {(event: Event) => void} [onchange] `change` event handler.
 */

/**
 * @typedef {('top-left' | 'top-right' | 'right-top' | 'right-bottom' | 'bottom-left' |
 * 'bottom-right'|'left-top'|'left-bottom')} PopupPosition
 */

/**
 * @typedef {'auto' | 'top-left' | 'top-center' | 'top-right' | 'bottom-left' | 'bottom-center' |
 * 'bottom-right'} ToastPosition
 */

/**
 * @typedef {'paragraph' | 'heading-1' | 'heading-2' | 'heading-3' | 'heading-4' | 'heading-5' |
 * 'heading-6' | 'bulleted-list' | 'numbered-list' | 'task-list' | 'blockquote' | 'code-block'}
 * TextEditorBlockType
 */

/**
 * Inline text format. `underline` is only available for HTML, as Markdown has no syntax for it.
 * @typedef {'bold' | 'italic' | 'underline' | 'strikethrough' | 'code'} TextEditorFormatType
 */

/**
 * @typedef {TextEditorFormatType | 'link'} TextEditorInlineType
 */

/**
 * @typedef {TextEditorBlockType | TextEditorInlineType | 'table' | 'horizontal-rule' | 'align'}
 * TextEditorNodeType
 */

/**
 * @typedef {'rich-text' | 'plain-text'} TextEditorMode
 */

/**
 * @typedef {'markdown' | 'mdx' | 'html'} TextEditorValueFormat
 */

/**
 * A piece of syntax of a template language, like MDX, in Markdown.
 * @typedef {object} TextEditorSyntaxToken
 * @property {'statement' | 'expression' | 'comment' | 'tag'} type Type: a block of statements, like
 * the `import` and `export` statements of MDX, an expression like `{a * b}`, a comment like
 * `{/* Note *\/}` or `<!-- Note -->`, or a tag like `<Callout type="info">`.
 * @property {number} start Start index.
 * @property {number} end End index, which is exclusive.
 * @property {string} [name] Name of a tag, which is empty for a fragment.
 * @property {'open' | 'close' | 'self-closing'} [kind] Kind of a tag.
 * @property {string} [variant] Form of a tag, if the syntax has more than one for the same tag,
 * like `<` and `%` of `{{< a >}}` and `{{% a %}}` in Hugo. It’s given to `formatTag`.
 */

/**
 * Result of `findSyntaxTokens()`.
 * @typedef {object} TextEditorSyntaxTokens
 * @property {TextEditorSyntaxToken[]} tokens Tokens in the order they appear, which don’t overlap.
 * @property {number} [errorIndex] Index of the syntax that can’t be read, like an expression that
 * isn’t closed, where the search has stopped. `undefined` if the whole string has been read.
 */

/**
 * Function to read the token at the given index of a text.
 * @callback TextEditorSyntaxTokenReader
 * @param {string} text Text.
 * @param {number} index Index.
 * @param {{ isBlockStart: boolean }} context Context. `isBlockStart` is `true` at the start of a
 * block at the top level, where a statement can be read.
 * @returns {TextEditorSyntaxToken | null | undefined} Token, `null` if there is none, or
 * `undefined` if there is one that can’t be read, in which case the rich text mode is unavailable.
 */

/**
 * Problem with the syntax that would make a site build fail.
 * @typedef {object} TextEditorSyntaxIssue
 * @property {'unclosed_tag' | 'unopened_tag' | 'split_tag' | 'unreadable'} type Type: an opening
 * tag without a closing one, a closing tag without an opening one, a pair of tags that aren’t in
 * the same paragraph, table cell, formatted text or link while either is in one, or any syntax that
 * can’t be read, like an expression that isn’t closed. The rich text mode isn’t available for the
 * last one.
 * @property {number} line Line number, starting with 1.
 * @property {string} [tag] Tag, like `<Callout>`.
 */

/**
 * Function to escape the prose that would be read as syntax.
 * @callback TextEditorSyntaxEscape
 * @param {string} markdown Markdown exported from a text node with its format, in which every
 * backslash starts an escape.
 * @returns {string} Escaped Markdown.
 */

/**
 * Value of an attribute of a tag: what a literal of the syntax stands for, like `"a"`, `{1}`,
 * `{true}`, `{["a"]}` or `{{ a: 1 }}` in MDX. An array or an object holds values of the same kinds,
 * typed `unknown`, as the type alias of a `@typedef` can’t refer to itself.
 * @typedef {string | number | boolean | null | unknown[] | { [key: string]: unknown }}
 * TextEditorSyntaxValue
 */

/**
 * A tag read from its source.
 * @typedef {object} TextEditorSyntaxTag
 * @property {string} name Name of the tag, which is empty for a fragment.
 * @property {'open' | 'self-closing'} kind Kind: `self-closing` for a tag without content, like
 * `<A />` or `{{< a />}}`, or `open` for a tag with a closing tag.
 * @property {Record<string, TextEditorSyntaxValue>} attributes Values of the attributes, in the
 * order they are written. An attribute without a name, like the `"Title"` of `{{< a "Title" >}}`,
 * is named by its position, starting with `0`. An attribute without a value, like `b` in `<A b>`,
 * is `true`.
 * @property {string} [variant] Form of the tag, if the syntax has more than one for the same tag,
 * like `<` and `%` of `{{< a >}}` and `{{% a %}}` in Hugo.
 * @property {string} [content] Source between the opening tag and the closing tag, as written.
 * Only for an `open` tag.
 */

/**
 * A tag to be written as source.
 * @typedef {object} TextEditorSyntaxTagParts
 * @property {string} name Name of the tag.
 * @property {Record<string, TextEditorSyntaxValue | undefined>} attributes Values of the
 * attributes, written in this order. One that is `undefined` is left out. A numeric name, like `0`,
 * is a position.
 * @property {string} [children] Source to put between the opening and the closing tag. A tag
 * without any is self-closing.
 * @property {boolean} [inline] Whether the tag is within a paragraph, so the children are on the
 * same line. Otherwise, the tags are on lines of their own.
 * @property {string} [variant] Form of the tag, as in {@link TextEditorSyntaxTag}. Default: the
 * first form of the syntax.
 */

/**
 * What a syntax can do with the tags that the editor components are written as: reading a tag from
 * the source of an instance, and writing it back, with the values as the attributes of the tag.
 * Which field can hold which value is up to the editor component.
 * @typedef {object} TextEditorSyntaxTags
 * @property {(source: string) => TextEditorSyntaxTag | undefined} read Function to read the source
 * of an element: a self-closing tag, or an opening tag and its closing tag with the content between
 * them. It returns `undefined` if the source is anything else, or has an attribute that can’t be
 * read as a value, like a reference to a variable, so that an editor component can’t change the tag
 * without losing something.
 * @property {(parts: TextEditorSyntaxTagParts) => string} write Function to write an element.
 * @property {(text: string, options: { inline: boolean }) => string} [escapeContent] Function to
 * escape plain text to be put between the tags, so it isn’t read as syntax.
 * @property {(text: string) => string} [unescapeContent] Function to restore the text escaped with
 * `escapeContent`.
 */

/**
 * Syntax of a template language, like MDX, that the text editor keeps intact.
 * @typedef {object} TextEditorSyntax
 * @property {string} name Name of the syntax, like `mdx`.
 * @property {string} [label] Name to show in messages, like `MDX`. Default: the `name`.
 * @property {string} startCharacters Characters a token can start with, like `<{`. Statements are
 * also read at the start of each block, whatever its first character.
 * @property {TextEditorSyntaxTokenReader} readToken Function to read the token at the given index.
 * @property {string} [escapeCharacters] Characters that start syntax, which are escaped with a
 * backslash where they are text, like `{`.
 * @property {TextEditorSyntaxEscape} [escape] Function to escape what `escapeCharacters` can’t, for
 * example with a character reference, after the characters have been escaped. It’s given the text
 * that has any of `escapeCharacters` or `startCharacters`.
 * @property {boolean} [hasHtml] Whether the Markdown has HTML blocks besides the syntax, so a `<`
 * may start one. Default: `true`.
 * @property {(name: string, kind: 'open' | 'close', variant?: string) => string} [formatTag]
 * Function to format a tag as shown in a problem, given the `variant` of its token if it has one.
 * Default: `<name>` and `</name>`.
 * @property {boolean} [readsLinkDestinations] Whether the destination of a link or an image, like
 * `{{< ref "a.md" >}}` in `[a]({{< ref "a.md" >}})`, can have tokens. They don’t have to be a valid
 * destination, with no whitespace, as they are kept as written. The link keeps its text, which is
 * edited as usual, and its destination is the source of the token. Default: `false`, which skips
 * the destination of a link, so syntax in it isn’t read; for MDX, `{` or `<` there are text.
 * @property {boolean} [allowSplitTags] Whether an opening tag and its closing tag can be in
 * different paragraphs or table cells, or cross formatted text or a link, which JSX tags can’t.
 * Default: `false`.
 * @property {TextEditorSyntaxTags} [tags] How to read and write a tag, for editor components that
 * are written as tags of the syntax.
 */

/**
 * Context of inserting an editor component into the rich text editor.
 * @typedef {object} TextEditorComponentInsertionContext
 * @property {() => string} getSelectedMarkdown Function to get the Markdown of the selected content
 * the component is about to replace, with the formatting. It returns an empty string if nothing is
 * selected. Call it right within `createNode`, before the component is inserted.
 */

/**
 * @typedef {object} TextEditorComponent
 * @property {string} id Component ID.
 * @property {string} label Component label.
 * @property {string} [icon] Material Symbols icon name.
 * @property {'menuitem' | 'button'} [trigger] Trigger UI of the component. Default: `menuitem`. A
 * menu item is placed under the Insert menu, while a button is placed directly on the toolbar.
 * @property {LexicalNode} node Lexical node class implementation. To support the HTML format, the
 * class implements `importDOM` and `exportDOM`. An element the class imports is taken as a whole,
 * and the editor doesn’t check its children for elements it cannot import. So the conversion should
 * drop the children with `after: () => []`, and take priority over the editor’s own conversions
 * for the same element type, like a link, with a `priority` of 4 or higher.
 * @property {(props?: Record<string, any>, context?: TextEditorComponentInsertionContext) =>
 * LexicalNode} createNode Function to create a new node instance. The context is only given when
 * the node is about to be inserted into the rich text editor.
 * @property {Transformer} transformer Node transformer. A component with a text match transformer
 * is inline, so it can also be inserted into, and read from, a Markdown table cell.
 * @property {(props?: Record<string, any>) => string} [createMarkdown] Function to create the
 * Markdown of an instance in the plain text mode, with the given properties, if any, like those
 * passed to `TextEditor`’s `insertComponent()`. By default, a node created with `createNode` is
 * exported with `transformer`, which may result in an empty string, for example if the output
 * depends on a field value that is not set yet.
 * @property {() => void} [onInsert] Function called when the component is chosen from the toolbar,
 * instead of inserting an empty instance. Use it to get the values first, for example by asking the
 * user with a dialog, then insert the instances with `TextEditor`’s `insertComponent()`, which
 * inserts them where the caret was when the editor lost the focus.
 */

/**
 * A custom menu on the text editor toolbar.
 * @typedef {object} TextEditorToolbarMenu
 * @property {string} label Menu button label.
 * @property {string} [icon] Material Symbols icon name, shown on the button in place of the label.
 * @property {string[]} items Items in the menu: inline button types like `strikethrough` and
 * `link`, `table`, `horizontal-rule` and editor component IDs.
 */

/**
 * A link destination suggested while the user enters the URL of a link in the text editor.
 * @typedef {object} LinkSuggestion
 * @property {string} label Name of the destination, such as a page title.
 * @property {string} url URL, which can be relative.
 */

/**
 * @typedef {object} TextEditorMathRequest
 * @property {string} source Source of the equation to change, delimiters included, or an empty
 * string to write a new one.
 * @property {string} selectedText Text selected where a new equation goes, which it replaces.
 */

/**
 * @typedef {object} TextEditorConfig
 * @property {TextEditorMode[]} modes Enabled modes.
 * @property {TextEditorNodeType[]} enabledButtons Enabled buttons for the
 * editor.
 * @property {TextEditorComponent[]} components Editor components.
 * @property {TextEditorToolbarMenu[]} [menus] Custom toolbar menus.
 * @property {boolean} useMarkdownShortcuts Whether to enable Markdown keyboard shortcuts in the
 * rich text editor.
 * @property {boolean} isCodeEditor Whether the editor is used as a code editor.
 * @property {boolean} [useEmojiAutocomplete] Whether to autocomplete emojis when the user types a
 * shortcode, like `:smi`. Default: `false`.
 * @property {(query: string) => LinkSuggestion[]} [getLinkSuggestions] Function to get the link
 * destinations to suggest for what the user has typed in the URL field of a link.
 * @property {string} [defaultLanguage] Default language for the code editor.
 * @property {TextEditorValueFormat} [format] Format of the value. Default: `markdown`.
 * @property {TextEditorSyntax} [syntax] Syntax to keep intact in the `markdown` format; see
 * `TextEditorSyntax`. Ignored with the other formats.
 * @property {boolean} [math] Whether to keep the TeX math in the `markdown` or `mdx` value intact:
 * `$…$` and `$$…$$`. Ignored with the `html` format. Default: `false`.
 * @property {(equation: TextEditorMathRequest) => Promise<string | undefined>} [editMath] Function
 * that lets the user write or change an equation.
 * @property {boolean} [multiline] Whether the content can span multiple paragraphs and lines. With
 * `false`, it’s kept in a single paragraph without line breaks. Default: `true`.
 */

/**
 * Props shared by `<TextEditor>` and `<CodeEditor>`.
 * @typedef {object} EditorCommonProps
 * @property {boolean} [flex] Make the text input container flexible.
 * @property {string} [class] The `class` attribute on the wrapper element.
 * @property {string} [ariaLabel] The `aria-label` attribute on the editable text box. Either this
 * or `ariaLabelledby` is required for the editor to have an accessible name.
 * @property {string} [ariaLabelledby] The `aria-labelledby` attribute on the editable text box.
 * @property {string} [ariaDescribedby] The `aria-describedby` attribute on the editable text box.
 * @property {Snippet} [children] Primary slot content. Not rendered, as the editor has no room for
 * it; kept for compatibility.
 */

/**
 * @typedef {object} EmojiEntry
 * @property {string} emoji Emoji character, e.g. `🎉`.
 * @property {string} name Canonical shortcode, e.g. `tada`.
 * @property {string[]} aliases Lower-cased alternative shortcodes and keywords, e.g. `party`,
 * `popper`.
 */

/**
 * A shortcode being typed, as handed to the emoji suggestions. Each host extends this with
 * whatever it needs to locate the shortcode again when the emoji is inserted.
 * @typedef {object} EmojiTrigger
 * @property {string} id Identifier of this shortcode occurrence. It must stay the same while the
 * query grows, so the list can tell a dismissed shortcode from a new one.
 * @property {string} query Shortcode being typed, without the leading colon.
 */

/**
 * Viewport-relative bounds of the text or element a floating panel is anchored to, such as the
 * shortcode being typed for the emoji suggestions.
 * @typedef {object} AnchorRect
 * @property {number} top Distance from the top of the viewport.
 * @property {number} bottom Distance from the top of the viewport to the bottom of the anchor.
 * @property {number} left Distance from the left of the viewport.
 * @property {number} right Distance from the left of the viewport to the right of the anchor.
 */

/**
 * Loaders used to obtain the Shiki syntax highlighting engine, grammars and themes. Each returns
 * the loaded ES module, or a falsy value when the requested language or theme is unavailable.
 * @typedef {object} CodeHighlighterLoaders
 * @property {() => Promise<any>} loadEngine Load the syntax highlighting engine.
 * @property {(id: string) => Promise<any>} loadLanguage Load a grammar by canonical language ID.
 * @property {(id: string) => Promise<any>} loadTheme Load a theme by ID.
 */

/**
 * Syntax-highlighted fragment of text, as painted behind a `<textarea>`.
 * @typedef {object} HighlightedToken
 * @property {string} content Text content.
 * @property {string} [color] CSS colour. The text’s default colour is used when omitted.
 * @property {boolean} [bold] Whether to embolden the text. It’s rendered with a stroke, so the text
 * width doesn’t change.
 * @property {boolean} [underline] Whether to underline the text.
 * @property {boolean} [strikethrough] Whether to strike through the text.
 */

/**
 * Web font used by the components, published on Fontsource.
 * @typedef {object} FontDefinition
 * @property {string} family Font family name.
 * @property {string} packageName Fontsource package name, e.g. `@fontsource/noto-sans-mono`.
 * @property {string} version Fontsource package version.
 * @property {string} cdnId Font ID on the Fontsource CDN, e.g. `noto-sans-mono`, with a `:vf`
 * suffix for a variable font.
 * @property {string} subset Subset, weight and style of the file, e.g. `latin-400-normal`.
 * @property {string} format `@font-face` format hint.
 * @property {'normal' | 'italic'} [style] `@font-face` style. Defaults to `normal`.
 * @property {string} weight `@font-face` weight, or weight range for a variable font.
 * @property {string} display `@font-face` display strategy.
 * @property {string} [unicodeRange] `@font-face` Unicode range.
 * @property {string} [sizeAdjust] `@font-face` size adjustment.
 */

/**
 * @typedef {object} CodeTokenizer
 * @property {string | null} defaultLanguage Language to fall back to when a code node doesn’t carry
 * one. Set to `null` to leave such blocks untouched, so a Markdown round-trip preserves a bare code
 * fence with no info string.
 * @property {string} defaultTheme Theme to fall back to when a code node doesn’t carry one.
 * @property {(codeNode: any, language?: string) => LexicalNode[]} tokenize Convert a code node’s
 * content into Lexical nodes.
 */

/**
 * @typedef {object} CodeTransformState
 * @property {boolean} didTransform Whether a transform is already scheduled for this update.
 * @property {Set<string>} nodesCurrentlyHighlighting Keys of code nodes being highlighted. Both
 * the code node and text node transforms can fire for the same update, and each would otherwise
 * redo the whole code block.
 * @property {Set<string>} pendingRefresh Keys of code nodes with a refresh already queued
 * for after the in-progress pass, so a burst of edits queues one update rather than one each.
 */

/**
 * @typedef {object} TextEditorSelectionState
 * @property {?string} blockNodeKey Block level node key.
 * @property {TextEditorBlockType} blockType Block level type of the current selection.
 * @property {TextEditorInlineType[]} inlineTypes Inline level types of the current selection.
 * @property {?string} [tableCellKey] Key of the table cell the selection is in, if any.
 * @property {import('lexical').ElementFormatType} [alignment] Text alignment of the block the
 * selection is in. An empty string means the default alignment.
 */

/**
 * @import { HeldChange } from './components/text-editor/conversion/active-content/hold.svelte.js';
 * @import { TrustedValue } from './components/text-editor/conversion/active-content/check.js';
 */

/**
 * @typedef {object} TextEditorStore
 * @property {LexicalEditor | undefined} editor Lexical editor instance.
 * @property {Transformer[]} enabledTransformers Enabled Lexical transformers.
 * @property {boolean} initialized Whether the Lexical editor is initialized.
 * @property {string} editorId Random ID assigned to the editor.
 * @property {TextEditorConfig} config Editor configuration.
 * @property {string} inputValue Value entered the Lexical editor.
 * @property {HeldChange | undefined} heldChange Change that isn’t in {@link
 * TextEditorStore.inputValue} because it would make something active by mistake.
 * @property {string} sourceValue Source shown in the plain text mode: that of the held change, or
 * one that has yet to be checked, if any, or {@link TextEditorStore.inputValue}.
 * @property {TextEditorSelectionState} selection Current selection state.
 * @property {boolean} useRichText Whether to use rich text mode. If `false`, the editor shows the
 * plain text editor.
 * @property {HTMLTextAreaElement | undefined} textArea The `<textarea>` element of the plain text
 * mode.
 * @property {number} toolbarHeight Height of the sticky toolbar in pixels, which the toolbars of
 * nested editors are placed below. `0` while the toolbar isn’t rendered.
 * @property {number} messageHeight Height of the sticky message on a held change in pixels, which
 * the toolbars of nested editors are placed below as well. `0` while there’s none.
 * @property {boolean} componentHasFocus Whether the focus is in an editor component within the
 * content, like a nested editor or a field of the component, rather than on the editor itself. The
 * toolbar is disabled meanwhile, as it would only apply to the editor itself.
 * @property {boolean} fullscreen Whether the editor fills the whole page, shown as a modal dialog.
 * @property {string} controlId ID of the editable element currently shown: the Lexical root in the
 * rich text mode, or the `<textarea>` in the plain text mode.
 * @property {boolean} hasConverterError Whether there was an error while converting Markdown or
 * HTML to Lexical nodes.
 * @property {boolean} showConverterError Whether to show a converter error in the UI.
 * @property {boolean} pending Whether the user has changed the rich text content, and the editor
 * has yet to convert it to Markdown or HTML and update {@link TextEditorStore.inputValue}. It’s
 * also set while an operation started with {@link TextEditorStore.startOperation} is running.
 * @property {boolean} importing Whether the latest {@link TextEditorStore.inputValue} is still
 * being imported to the Lexical editor.
 * @property {() => Promise<void>} convertToLexical Function to trigger the Lexical converter, which
 * imports the Markdown or HTML {@link TextEditorStore.inputValue} to the editor.
 * @property {() => () => void} startOperation Function marking an operation the user started, which
 * only updates the editor after an `await`, as running. It returns a function to call once the
 * operation is done. The content counts as {@link TextEditorStore.pending} meanwhile.
 * @property {(value: string, trustedValues?: TrustedValue[]) => void} submitChange
 * Function to take a value exported from the Lexical editor after a change, along with the values
 * of the editor components in it. It’s held back if it would make something active by mistake.
 * @property {(value: string) => void} addPastedValue Function to remember a text the user pastes as
 * Markdown.
 * @property {(options?: { force?: boolean }) => void} flushCheck Function to check a submitted
 * value right away, if that’s waiting for a pause. With `force`, one waiting for the parsers is
 * held back.
 * @property {() => void} recheckHeldChange Function to check a change held back earlier, if it
 * hasn’t been yet.
 * @property {() => void} keepHeldChange Function to accept the change held back.
 * @property {(value: string) => void} restoreHeldChange Function to show a change held back
 * earlier, like in an editor that has been removed since.
 * @property {() => void} discardHeldChange Function to drop the change held back, and go back to
 * {@link TextEditorStore.inputValue}.
 * @property {(value: string) => string | undefined} getImportedValue Function to get the
 * {@link TextEditorStore.inputValue} last imported if the given value, exported by the editor, is
 * only that value written in the editor’s own Markdown or HTML style, e.g. `_text_` for `*text*`.
 * @property {(value: string) => void} setExportedValue Function to set
 * {@link TextEditorStore.inputValue} to the value exported from the Lexical editor, without
 * importing it back into the editor, which would reset its nodes and selection.
 * @property {(options?: { force?: boolean }) => void} flushExport Function to export the content of
 * the Lexical editor right away, if it’s scheduled to be exported, and check it; see
 * {@link TextEditorStore.flushCheck}. The editor root sets this while the editor is there.
 * @property {RangeSelection | null} lastSelection Selection of the rich text editor when the focus
 * last left it, for example to a dialog, which may clear the selection. Content inserted while the
 * editor doesn’t have the focus goes there, unless a selection has been made since.
 */

/**
 * @typedef {object} SelectedItemDetail
 * @property {HTMLElement} target Element to get the detail from.
 * @property {string} type Data type of the `value`. Typically `string`, `number` or `boolean`.
 * @property {string | undefined} name The `data-name` attribute on the element.
 * @property {string | undefined} label The `data-label` attribute on the element.
 * @property {any} value The `data-value` attribute on the element. Casted to the `valueType`.
 */

/**
 * @typedef {number | string} ResizablePaneSize
 */

/**
 * @typedef {object} ResizablePaneDefinition
 * @property {string} id ResizablePane element ID (generated via `$props.id()` in the pane
 * component).
 * @property {ResizablePaneSize | undefined} defaultSize Default size as percentage number or CSS
 * length/percentage string.
 * @property {ResizablePaneSize} minSize Minimum size as percentage number or CSS length/percentage
 * string.
 * @property {ResizablePaneSize} maxSize Maximum size as percentage number or CSS length/percentage
 * string.
 */

/**
 * @typedef {object} PaneGroupContext
 * @property {'horizontal' | 'vertical'} direction Layout direction of the panes.
 * @property {number[]} sizes Current pane sizes as percentages.
 * @property {(def: ResizablePaneDefinition) => { index: number, unregister: () => void }}
 * registerPane Register a pane. The index is its current position among the panes, which changes
 * as panes are shown and hidden. `unregister` removes the pane, giving its space to the others.
 * @property {(getElement: () => HTMLElement | undefined) => {
 * index: number, unregister: () => void }} registerHandle Register a resize handle with a function
 * to get its element. The index is its current position among the handles.
 * @property {(handleIndex: number, deltaPercent: number) => void} resize Resize panes around a
 * handle by the given delta.
 * @property {(handleIndex: number) => void} toggleCollapse Toggle collapse of the primary pane
 * before the given handle.
 * @property {(paneIndex: number) => { minSize: number, maxSize: number }} getPaneConstraints
 * Resolve pane constraints to percentages for the current container size.
 * @property {() => number} measurePaneSpace Measure the space the panes share in pixels: the
 * group’s size along its direction, less the handles. Pane sizes are percentages of this.
 * @property {ResizablePaneDefinition[]} paneDefs Registered pane definitions.
 */

export {};
