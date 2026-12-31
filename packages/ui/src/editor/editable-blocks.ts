// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
/**
 * The in-place editing view of a block. It reuses the class names of the normal view, so a block looks the same while it is edited.
 * The text inside each field belongs to `attachEditable`, which keeps the caret, marks and IME composition intact; a view here is
 * rebuilt only when the shape of the block changes (`structureKey`), never for typing.
 */
import type { Block, BlockContent } from '@supersolutions/super-editor-core';
import { attachEditable } from '../interaction/editable.js';
import { cellField, itemField, parseField } from '../interaction/fields.js';
import type { Interaction } from '../interaction/interaction.js';
import type { InteractionLabels } from '../interaction/labels.js';
import { listChecked, listIndent } from '../interaction/structure.js';
import type { FieldKey } from '../interaction/types.js';
import { TONE_ICONS } from '../render/models.js';
import { h, keepFocus } from './dom.js';
import type { BlockView } from './view.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
type ListContent = Extract<BlockContent, { type: 'list' }>;
type TableContent = Extract<BlockContent, { type: 'table' }>;

/** Content the user currently sees: the draft while they type, the document otherwise. */
export const visibleContent = (interaction: Interaction, block: Block): BlockContent => interaction.edit.draftContent(block.id) ?? block.content;

/** Everything about a block that changes the elements drawn for it. Text is left out. */
export function structureKey(content: BlockContent, editing: boolean): string {
  const shape: unknown[] = [content.type, editing];
  switch (content.type) {
    case 'heading': shape.push(content.level); break;
    case 'quote': shape.push(content.attribution); break;
    case 'callout': shape.push(content.tone, content.title); break;
    case 'code': shape.push(content.language); break;
    case 'list': shape.push(content.style, content.ordered, content.items.length, listIndent(content), listChecked(content)); break;
    case 'table': shape.push(content.columns.length, content.rows.length, content.align, content.caption); break;
    case 'toggle': shape.push(content.open, editing ? '' : content.title); break;
  }
  return JSON.stringify(shape);
}

type Context = { dom: Document; interaction: Interaction; block: Block; labels: InteractionLabels };
type Parts = { mounts: (() => () => void)[]; refreshes: (() => void)[] };

type FieldOptions = { field: FieldKey; mode: 'rich' | 'plain'; tag?: keyof HTMLElementTagNameMap; className?: string; placeholder?: string; label?: string; id?: string; alwaysPlaceholder?: boolean };
function editableField(context: Context, parts: Parts, options: FieldOptions): HTMLElement {
  const { dom, interaction, block } = context;
  const node = h(dom, options.tag ?? 'div', { id: options.id, class: `se-editable${options.alwaysPlaceholder ? ' se-placeholder-always' : ''}${options.className ? ` ${options.className}` : ''}` });
  parts.mounts.push(() => {
    const binding = attachEditable(node, {
      interaction, blockId: block.id, field: options.field, mode: options.mode,
      ...(options.placeholder ? { placeholder: options.placeholder } : {}), ...(options.label ? { label: options.label } : {}),
      citationLabel: (citationId) => String(interaction.editor.getSnapshot().citations.findIndex((citation) => citation.id === citationId) + 1),
    });
    return () => binding.destroy();
  });
  return node;
}

/** The toggle's own row: a disclosure button (the open state is saved in the document) and a title edited in place. */
function toggleHead(context: Context, parts: Parts, content: Extract<BlockContent, { type: 'toggle' }>, editing: boolean): HTMLElement {
  const { dom, interaction, block, labels } = context;
  const button = h(dom, 'button', {
    type: 'button', class: 'se-toggle-handle', 'data-se-no-edit': true, 'aria-expanded': String(content.open), 'aria-label': content.open ? labels.toggleClose : labels.toggleOpen,
    disabled: interaction.getState().readOnly, onmousedown: keepFocus, onclick: () => interaction.commands.setOpen(block.id, !content.open),
  }, h(dom, 'span', { class: 'se-toggle-caret', 'aria-hidden': 'true' }, '▸'));
  parts.refreshes.push(() => { button.disabled = interaction.getState().readOnly; });
  let name: HTMLElement;
  if (editing) name = editableField(context, parts, { field: 'main', mode: 'plain', tag: 'span', className: 'se-toggle-name', placeholder: labels.placeholderToggle, label: labels.fieldToggle, alwaysPlaceholder: true });
  else {
    name = h(dom, 'span', {
      class: 'se-toggle-name', tabindex: interaction.getState().readOnly ? undefined : 0,
      // Tabbing onto the title (but not clicking it) starts editing, so keyboard users get the same path as the mouse.
      onfocus: () => { let visible = false; try { visible = name.matches(':focus-visible'); } catch { /* unsupported selector */ } if (visible && !interaction.getState().readOnly) interaction.edit.start(block.id, { caret: 'end' }); },
    }, content.title || h(dom, 'span', { class: 'se-placeholder' }, labels.placeholderToggle));
  }
  return h(dom, 'div', { class: 'se-toggle-head', 'data-open': String(content.open) }, button, name);
}

function editableList(context: Context, parts: Parts, content: ListContent): HTMLElement {
  const { dom, interaction, block, labels } = context;
  const indent = listIndent(content), checked = listChecked(content), todo = content.style === 'todo';
  const style = todo ? 'todo' : content.ordered ? 'number' : 'bullet';
  const items = content.items.map((item, index) => {
    const field = (className: string): HTMLElement => editableField(context, parts, { field: itemField(index), mode: 'plain', tag: 'span', className, placeholder: labels.placeholderListItem, label: labels.fieldListItem, alwaysPlaceholder: content.items.length === 1 });
    const inside = todo
      ? h(dom, 'span', { class: 'se-todo-label' },
        h(dom, 'input', { class: 'se-todo-box', type: 'checkbox', checked: checked[index], 'aria-label': labels.toggleTodo(item), onmousedown: keepFocus, onchange: (event: Event) => interaction.commands.setChecked(block.id, index, (event.target as HTMLInputElement).checked) }),
        field('se-todo-text'))
      : field('se-list-text');
    return h(dom, 'li', { class: todo ? 'se-todo-item' : undefined, 'data-checked': todo ? String(checked[index]) : undefined, style: indent[index] ? { 'margin-left': `${indent[index]! * 1.5}rem` } : undefined }, inside);
  });
  return h(dom, content.ordered ? 'ol' : 'ul', { class: `se-list se-list-${style}` }, ...items);
}

function tableToolbar(context: Context, parts: Parts, content: TableContent): HTMLElement {
  const { dom, interaction, block, labels } = context;
  const current = (): { row: number; col: number } => {
    const editing = interaction.getState().editing;
    const cell = editing?.blockId === block.id ? parseField(editing.field) : null;
    return cell && cell.kind === 'cell' ? cell : { row: content.rows.length - 1, col: content.columns.length - 1 };
  };
  const table = interaction.commands.table;
  const tool = (label: string, glyph: string, run: () => void, disabled?: () => boolean): HTMLElement => {
    const button = h(dom, 'button', { type: 'button', class: 'se-tool', 'aria-label': label, title: label, onclick: run }, h(dom, 'span', { 'aria-hidden': 'true' }, glyph));
    if (disabled) { const sync = (): void => { button.disabled = disabled(); }; sync(); parts.refreshes.push(sync); }
    return button;
  };
  return h(dom, 'div', { class: 'se-toolbar se-table-toolbar', 'data-se-popup': true, role: 'toolbar', 'aria-label': labels.tableToolbar, onmousedown: keepFocus },
    tool(labels.addRow, '☰+', () => table.addRow(block.id, current().row + 1)),
    tool(labels.addColumn, '║+', () => table.addColumn(block.id, current().col + 1)),
    tool(labels.removeRow, '☰−', () => table.removeRow(block.id, current().row), () => current().row < 0 || content.rows.length === 0),
    tool(labels.removeColumn, '║−', () => table.removeColumn(block.id, current().col), () => content.columns.length <= 1),
    tool(labels.alignLeft, '⭰', () => table.setAlign(block.id, current().col, 'left')),
    tool(labels.alignCenter, '≡', () => table.setAlign(block.id, current().col, 'center')),
    tool(labels.alignRight, '⭲', () => table.setAlign(block.id, current().col, 'right')));
}

function editableTable(context: Context, parts: Parts, content: TableContent): HTMLElement {
  const { dom, labels } = context;
  const align = (col: number): string => `se-align-${content.align?.[col] ?? 'left'}`;
  const cell = (row: number, col: number, label: string): HTMLElement => editableField(context, parts, { field: cellField(row, col), mode: 'plain', tag: 'div', className: 'se-cell', placeholder: labels.placeholderCell, label });
  const toolbar = tableToolbar(context, parts, content);
  return h(dom, 'div', { class: 'se-table-edit' }, toolbar, h(dom, 'div', { class: 'se-table-wrap' },
    h(dom, 'table', { class: 'se-table' },
      content.caption ? h(dom, 'caption', {}, content.caption) : null,
      h(dom, 'thead', {}, h(dom, 'tr', {}, ...content.columns.map((_column, col) => h(dom, 'th', { scope: 'col', class: align(col) }, cell(-1, col, labels.fieldHeaderCell(col + 1)))))),
      h(dom, 'tbody', {}, ...content.rows.map((row, r) => h(dom, 'tr', {}, ...row.map((_value, col) => h(dom, 'td', { class: align(col) }, cell(r, col, labels.fieldCell(r + 1, col + 1))))))))));
}

function editableCode(context: Context, parts: Parts, content: Extract<BlockContent, { type: 'code' }>): HTMLElement {
  const { dom, interaction, block, labels } = context;
  const language = h(dom, 'input', {
    class: 'se-code-language-input', 'data-se-no-edit': true, 'aria-label': labels.codeLanguage, value: content.language, placeholder: labels.codeLanguagePlaceholder, spellcheck: 'false', maxlength: 40,
    onblur: () => { if (language.value !== content.language) interaction.commands.setCodeLanguage(block.id, language.value); },
    onkeydown: (event: KeyboardEvent) => { if (event.key === 'Enter') { event.preventDefault(); language.blur(); } },
  });
  return h(dom, 'div', { class: 'se-code' }, h(dom, 'div', { class: 'se-code-bar' }, language),
    h(dom, 'pre', {}, editableField(context, parts, { field: 'main', mode: 'plain', tag: 'code', className: 'se-code-text', placeholder: labels.placeholderCode, label: labels.fieldCode })));
}

function calloutIcon(dom: Document, tone: keyof typeof TONE_ICONS): SVGElement {
  const svg = dom.createElementNS(SVG_NS, 'svg');
  for (const [name, value] of Object.entries({ viewBox: '0 0 16 16', width: '16', height: '16', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.5', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', class: 'se-callout-icon' })) svg.setAttribute(name, value);
  const path = dom.createElementNS(SVG_NS, 'path'); path.setAttribute('d', TONE_ICONS[tone]); svg.append(path);
  return svg;
}

function body(context: Context, parts: Parts, content: BlockContent, editing: boolean): HTMLElement {
  const { dom, block, labels } = context;
  const field = (options: FieldOptions): HTMLElement => editableField(context, parts, options);
  switch (content.type) {
    case 'paragraph': return field({ field: 'main', mode: 'rich', tag: 'p', className: 'se-paragraph', placeholder: labels.placeholderParagraph, label: labels.fieldParagraph });
    case 'heading': return field({ field: 'main', mode: 'plain', tag: content.level === 1 ? 'h1' : content.level === 2 ? 'h2' : 'h3', className: 'se-heading', placeholder: `${labels.placeholderHeading} ${content.level}`, label: `${labels.placeholderHeading} ${content.level}`, alwaysPlaceholder: true });
    case 'section': return field({ field: 'main', mode: 'plain', tag: 'h2', id: `${block.id}-title`, className: 'se-section-title', placeholder: labels.placeholderSection, label: labels.placeholderSection, alwaysPlaceholder: true });
    case 'quote': return h(dom, 'blockquote', { class: 'se-quote' },
      field({ field: 'main', mode: 'rich', tag: 'p', placeholder: labels.placeholderQuote, label: labels.fieldQuote, alwaysPlaceholder: true }),
      content.attribution ? h(dom, 'footer', {}, '— ', h(dom, 'cite', {}, content.attribution)) : null);
    case 'callout': {
      const inner = h(dom, 'div', { class: 'se-callout-body' }, content.title ? h(dom, 'strong', { class: 'se-callout-title' }, content.title) : null,
        field({ field: 'main', mode: 'rich', tag: 'p', placeholder: labels.placeholderCallout, label: labels.fieldCallout, alwaysPlaceholder: true }));
      const callout = h(dom, 'div', { class: 'se-callout', 'data-tone': content.tone, role: 'note' }, inner);
      callout.prepend(calloutIcon(dom, content.tone));
      return callout;
    }
    case 'code': return editableCode(context, parts, content);
    case 'list': return editableList(context, parts, content);
    case 'table': return editableTable(context, parts, content);
    case 'toggle': return toggleHead(context, parts, content, editing);
    default: return h(dom, 'div');
  }
}

/** Builds the editing view of a block. `editing` is false only for a toggle, whose head is interactive even when its title is not edited. */
export function editableBlock(context: Context, editing: boolean): BlockView {
  const parts: Parts = { mounts: [], refreshes: [] };
  const node = body(context, parts, visibleContent(context.interaction, context.block), editing);
  let disposers: (() => void)[] = [];
  return {
    node,
    mount() { disposers = parts.mounts.map((mount) => mount()); },
    refresh() { for (const refresh of parts.refreshes) refresh(); },
    destroy() { for (const dispose of disposers) dispose(); disposers = []; },
  };
}
