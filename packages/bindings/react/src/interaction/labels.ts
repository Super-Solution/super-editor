// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
/** Every string the interaction components show. Pass `labels` to translate or reword; unspecified entries keep the English default. */
export type InteractionLabels = {
  surface: string;
  placeholderParagraph: string;
  placeholderHeading: string;
  placeholderListItem: string;
  placeholderToggle: string;
  placeholderSection: string;
  placeholderQuote: string;
  placeholderCallout: string;
  placeholderCode: string;
  placeholderCell: string;
  /** Accessible names of the editable fields (the placeholder is only a hint and is not a name). Headings are named by their own text. */
  fieldParagraph: string; fieldListItem: string; fieldToggle: string; fieldQuote: string; fieldCallout: string; fieldCode: string;
  fieldHeaderCell: (column: number) => string;
  fieldCell: (row: number, column: number) => string;
  codeLanguage: string;
  /** Hint inside the empty code language box. */
  codeLanguagePlaceholder: string;
  addBlock: string;
  dragHandle: string;
  slashMenu: string;
  slashEmpty: string;
  slashHeading: string;
  formattingToolbar: string;
  bold: string; italic: string; underline: string; strike: string; code: string; highlight: string; link: string; clearHighlight: string;
  highlightColor: (color: string) => string;
  selectionToolbar: string;
  blocksSelected: (count: number) => string;
  /** Spoken when one block is selected: its kind and the start of its text. */
  blockSelected: (kind: string, summary: string) => string;
  /** Spoken when the keyboard enters the document. */
  surfaceHint: string;
  duplicate: string; delete: string; moveUp: string; moveDown: string; copy: string; clearSelection: string; turnInto: string;
  blockMenu: string;
  linkDialog: string; linkUrl: string; linkApply: string; linkRemove: string; cancel: string;
  urlDialog: string; urlInsert: string;
  /** Names of the values offered by the chart type, document font and page format menus. */
  chartKindName: (kind: string) => string;
  fontName: (font: string) => string;
  pageName: (page: string) => string;
  chartEditor: string; chartTitle: string; chartKind: string; chartCaption: string; chartSource: string; chartStacked: string; chartHorizontal: string; done: string;
  shortcutHelp: string; shortcutHelpClose: string; shortcutHelpHint: string; markdownShortcuts: string;
  conflictTitle: string; conflictKeepMine: string; conflictUseLatest: string; conflictDeleted: string;
  readOnly: string;
  toggleTodo: (item: string) => string;
  toggleOpen: string; toggleClose: string;
  tableToolbar: string; addRow: string; addColumn: string; removeRow: string; removeColumn: string; alignLeft: string; alignCenter: string; alignRight: string;
  undo: string; redo: string; help: string; documentFont: string; documentPage: string;
  dismiss: string;
};
export const defaultInteractionLabels: InteractionLabels = {
  surface: 'Document editor',
  placeholderParagraph: "Type '/' for commands",
  placeholderHeading: 'Heading',
  placeholderListItem: 'List item',
  placeholderToggle: 'Toggle title',
  placeholderSection: 'Section title',
  placeholderQuote: 'Quote',
  placeholderCallout: 'Callout',
  placeholderCode: 'Code',
  placeholderCell: '',
  fieldParagraph: 'Paragraph', fieldListItem: 'List item', fieldToggle: 'Toggle title', fieldQuote: 'Quote', fieldCallout: 'Callout text', fieldCode: 'Code',
  fieldHeaderCell: (column) => `Column ${column} heading`,
  fieldCell: (row, column) => `Row ${row}, column ${column}`,
  codeLanguage: 'Code language',
  codeLanguagePlaceholder: 'language',
  addBlock: 'Add a block below',
  dragHandle: 'Drag to move, or open the block menu',
  slashMenu: 'Insert a block',
  slashEmpty: 'No matching blocks',
  slashHeading: 'Blocks',
  formattingToolbar: 'Text formatting',
  bold: 'Bold', italic: 'Italic', underline: 'Underline', strike: 'Strikethrough', code: 'Code', highlight: 'Highlight', link: 'Link', clearHighlight: 'Remove highlight',
  highlightColor: (color) => `Highlight ${color}`,
  selectionToolbar: 'Selected blocks',
  blocksSelected: (count) => `${count} block${count === 1 ? '' : 's'} selected`,
  blockSelected: (kind, summary) => summary ? `${kind} selected: ${summary}` : `${kind} selected`,
  surfaceHint: 'Press Down or Enter to start at the first block.',
  duplicate: 'Duplicate', delete: 'Delete', moveUp: 'Move up', moveDown: 'Move down', copy: 'Copy as markdown', clearSelection: 'Clear selection', turnInto: 'Turn into',
  blockMenu: 'Block actions',
  linkDialog: 'Edit link', linkUrl: 'Link address (https)', linkApply: 'Apply', linkRemove: 'Remove link', cancel: 'Cancel',
  urlDialog: 'Add address', urlInsert: 'Insert',
  chartKindName: (kind) => kind,
  fontName: (font) => font,
  pageName: (page) => page,
  chartEditor: 'Chart settings', chartTitle: 'Title', chartKind: 'Chart type', chartCaption: 'Caption', chartSource: 'Source', chartStacked: 'Stacked', chartHorizontal: 'Horizontal bars', done: 'Done',
  shortcutHelp: 'Keyboard shortcuts', shortcutHelpClose: 'Close shortcuts', shortcutHelpHint: 'Press Esc to close', markdownShortcuts: 'Markdown shortcuts',
  conflictTitle: 'This block was changed elsewhere', conflictKeepMine: 'Keep my version', conflictUseLatest: 'Use the latest', conflictDeleted: 'The block you were editing was deleted.',
  readOnly: 'Read only',
  toggleTodo: (item) => item ? `Mark "${item}" as done` : 'Mark as done',
  toggleOpen: 'Expand', toggleClose: 'Collapse',
  tableToolbar: 'Table', addRow: 'Add row', addColumn: 'Add column', removeRow: 'Delete row', removeColumn: 'Delete column', alignLeft: 'Align left', alignCenter: 'Align center', alignRight: 'Align right',
  undo: 'Undo', redo: 'Redo', help: 'Keyboard shortcuts', documentFont: 'Document font', documentPage: 'Page format',
  dismiss: 'Dismiss',
};
export function mergeInteractionLabels(overrides?: Partial<InteractionLabels>): InteractionLabels { return overrides ? { ...defaultInteractionLabels, ...overrides } : defaultInteractionLabels; }
