// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
/**
 * The layers drawn over the document: selection, hover outline, drop line, gutter, "/" menu, toolbars, popups and dialogs. Each one
 * lives in a slot that is rebuilt only when what it shows changes; otherwise it is moved and its pressed states refreshed, so focus
 * and typing inside a popup survive.
 */
import { HIGHLIGHTS } from '@supersolutions/super-editor-core';
import type { Highlight } from '@supersolutions/super-editor-core';
import { compatibleChartKinds, type Interaction, type MenuAction } from '../interaction/interaction.js';
import { indicatorFor } from '../interaction/drop.js';
import { TURN_INTO_TARGETS, canTurnInto, type TurnIntoTarget } from '../interaction/convert.js';
import { selectionClientRect } from '../interaction/inline-dom.js';
import { INPUT_RULE_DOCS } from '../interaction/input-rules.js';
import type { InteractionLabels } from '../interaction/labels.js';
import type { Mark } from '../interaction/inline.js';
import { formatShortcut, type ShortcutInfo } from '../interaction/shortcuts.js';
import { groupSlashItems } from '../interaction/slash.js';
import type { SurfaceBinding } from '../interaction/surface.js';
import { rootsOf } from '../interaction/tree.js';
import type { Box } from '../interaction/types.js';
import { h, keepFocus, keepInViewport, portal, slot, type PortalContainer } from './dom.js';

/** Which parts of the interaction layer are drawn. Everything defaults to on; switch off what you replace with your own. */
export type InteractionParts = {
  gutter?: boolean | undefined; hoverOutline?: boolean | undefined; selectionOverlay?: boolean | undefined; dropIndicator?: boolean | undefined; slashMenu?: boolean | undefined;
  formattingToolbar?: boolean | undefined; selectionToolbar?: boolean | undefined; blockMenu?: boolean | undefined; linkEditor?: boolean | undefined; shortcutHelp?: boolean | undefined;
  chartEditor?: boolean | undefined; conflictNotice?: boolean | undefined;
};

type Settings = InteractionParts & { portalContainer?: PortalContainer; gutterWidth?: number | undefined };
export type Overlays = { update(): void; destroy(): void };

const MARK_BUTTONS: readonly { mark: Mark; glyph: string; tag: 'strong' | 'em' | 'u' | 's' | 'code'; label: 'bold' | 'italic' | 'underline' | 'strike' | 'code' }[] = [
  { mark: 'bold', glyph: 'B', tag: 'strong', label: 'bold' },
  { mark: 'italic', glyph: 'I', tag: 'em', label: 'italic' },
  { mark: 'underline', glyph: 'U', tag: 'u', label: 'underline' },
  { mark: 'strike', glyph: 'S', tag: 's', label: 'strike' },
  { mark: 'code', glyph: '</>', tag: 'code', label: 'code' },
];

export function createOverlays(options: {
  root: HTMLElement;
  /** The editor's outer element: layers drawn under <body> copy its theme. */
  frame: HTMLElement;
  interaction: Interaction;
  binding: SurfaceBinding;
  labels(): InteractionLabels;
  settings(): Settings;
}): Overlays {
  const { root, frame, interaction, binding } = options;
  const dom = root.ownerDocument, view = dom.defaultView;
  const layer = h(dom, 'div', { class: 'se-overlays' });
  root.append(layer);
  const coarse = view?.matchMedia?.('(pointer: coarse)');

  // Order is paint order.
  const selected = new Map<string, HTMLElement>();
  const selectionHost = dom.createComment('');
  layer.append(selectionHost);
  const outline = slot(layer), drop = slot(layer), gutter = slot(layer), slash = slot(layer), format = slot(layer), link = slot(layer), url = slot(layer), selectionBar = slot(layer), menu = slot(layer), chart = slot(layer);
  let dialog: { node: HTMLElement; remove(): void } | null = null;
  let colors = false, slashSeen = '', menuSeen = '', chartSeen = '', destroyed = false, returnFocus: HTMLElement | null = null;

  const at = (node: HTMLElement, left: number, top: number): void => { node.style.left = `${left}px`; node.style.top = `${top}px`; };
  const sized = (node: HTMLElement, box: Box): void => { at(node, box.left, box.top); node.style.width = `${box.right - box.left}px`; node.style.height = `${box.bottom - box.top}px`; };
  const rectOf = (id: string | null | undefined): Box | null => id ? binding.rectOf(id) : null;
  const hint = (id: string): string => { const key = interaction.shortcuts.keysFor(id)[0]; return key ? ` (${formatShortcut(key, interaction.platform)})` : ''; };
  const block = (id: string) => interaction.editor.getSnapshot().blocks.find((entry) => entry.id === id);
  const tool = (label: string, glyph: string, run: () => void, danger = false): HTMLElement =>
    h(dom, 'button', { type: 'button', class: `se-tool${danger ? ' se-tool-danger' : ''}`, 'aria-label': label, title: label, onclick: run }, h(dom, 'span', { 'aria-hidden': 'true' }, glyph));

  function selection(): void {
    const on = options.settings().selectionOverlay !== false;
    const roots = on ? rootsOf(interaction.editor.getSnapshot(), interaction.getState().selection.ids) : [];
    for (const [id, node] of [...selected]) if (!roots.includes(id)) { node.remove(); selected.delete(id); }
    for (const id of roots) {
      const rect = rectOf(id);
      let node = selected.get(id);
      if (!rect) { node?.remove(); selected.delete(id); continue; }
      if (!node) { node = h(dom, 'div', { class: 'se-selected', 'aria-hidden': 'true', 'data-se-selected': id }); selected.set(id, node); layer.insertBefore(node, selectionHost); }
      sized(node, rect);
    }
  }

  function hover(): void {
    const state = interaction.getState();
    const busy = state.drag !== null || state.readOnly;
    const id = options.settings().hoverOutline !== false && !busy && state.hover && state.hover !== state.editing?.blockId ? state.hover : null;
    const rect = rectOf(id);
    outline.set(rect ? { key: 'outline', create: () => h(dom, 'div', { class: 'se-outline', 'aria-hidden': 'true' }), update: (node) => sized(node, rect) } : null);
  }

  function dropLine(): void {
    const drag = interaction.getState().drag;
    const line = options.settings().dropIndicator !== false && drag?.target ? indicatorFor(binding.layout(), drag.target, { expandLeft: options.settings().gutterWidth ?? 56 }, drag.ids) : null;
    drop.set(line ? {
      key: 'drop', create: () => h(dom, 'div', { class: 'se-drop-indicator', 'aria-hidden': 'true' }),
      update: (node) => { node.classList.toggle('se-drop-inside', !!line.inside); node.setAttribute('data-se-drop-position', drag!.target!.position); at(node, line.left, line.top); node.style.width = `${line.width}px`; },
    } : null);
  }

  function handles(): void {
    const state = interaction.getState(), labels = options.labels();
    const anchor = state.menu?.anchorId ?? null;
    const id = anchor ?? state.hover ?? (coarse?.matches ? state.editing?.blockId ?? null : null);
    const busy = state.drag !== null || state.readOnly;
    const rect = options.settings().gutter !== false && !busy ? rectOf(id) : null;
    const width = options.settings().gutterWidth ?? 56;
    gutter.set(rect && id ? {
      key: `${id}|${labels.addBlock}`,
      create: () => h(dom, 'div', { class: 'se-gutter', 'data-se-gutter': true, role: 'group', 'aria-label': labels.blockMenu },
        h(dom, 'button', { type: 'button', class: 'se-gutter-button se-gutter-add', 'data-se-add': true, 'data-se-block-id': id, 'aria-label': labels.addBlock, title: labels.addBlock, onmousedown: keepFocus, onclick: () => interaction.slash.openAfter(id) }, h(dom, 'span', { 'aria-hidden': 'true' }, '+')),
        h(dom, 'button', {
          type: 'button', class: 'se-gutter-button se-gutter-handle', 'data-se-drag-handle': true, 'data-se-block-id': id, 'aria-label': labels.dragHandle, title: labels.dragHandle, 'aria-haspopup': 'menu', onmousedown: keepFocus,
          // A pointer click is handled by the surface (it can tell a click from a drag); this is the keyboard and assistive-technology path.
          onclick: (event: MouseEvent) => { if (event.detail === 0) interaction.menu.open([id], id); },
        }, h(dom, 'span', { 'aria-hidden': 'true' }, '⋮⋮'))),
      update: (node) => { at(node, Math.max(0, rect.left - width + 8), rect.top + 2); node.querySelector('.se-gutter-handle')?.setAttribute('aria-expanded', String(anchor === id)); },
    } : null);
  }

  function slashMenu(): void {
    const state = interaction.getState().slash, labels = options.labels();
    const rect = options.settings().slashMenu !== false ? rectOf(state?.blockId) : null;
    if (!state || !rect) { slash.set(null); slashSeen = ''; return; }
    const node = slash.set({
      key: `${state.items.map((item) => item.id).join(',')}|${labels.slashEmpty}`,
      create: () => {
        const groups = groupSlashItems(state.items);
        let index = -1;
        return h(dom, 'div', { id: `${interaction.id}-slash`, class: 'se-popup se-slash', 'data-se-popup': true, role: 'listbox', tabindex: -1, 'aria-label': labels.slashMenu, onmousedown: keepFocus },
          ...(groups.length === 0 ? [h(dom, 'div', { class: 'se-popup-empty', role: 'presentation' }, labels.slashEmpty)] : groups.map((group) => h(dom, 'div', { role: 'group', 'aria-label': interaction.t(group.group) },
            h(dom, 'div', { class: 'se-popup-heading', role: 'presentation' }, interaction.t(group.group)),
            ...group.items.map((item) => {
              const place = ++index;
              return h(dom, 'div', {
                id: `${interaction.id}-slash-${item.id}`, role: 'option', class: 'se-slash-item', 'data-se-slash-item': item.id,
                onclick: () => interaction.slash.run(item), onmousemove: () => { if (interaction.getState().slash?.activeIndex !== place) interaction.slash.setActive(place); },
              },
              h(dom, 'span', { class: 'se-slash-icon', 'aria-hidden': 'true' }, item.icon),
              h(dom, 'span', { class: 'se-slash-text' }, h(dom, 'span', { class: 'se-slash-label' }, item.label), h(dom, 'span', { class: 'se-slash-description' }, item.description)),
              item.hint ? h(dom, 'kbd', { class: 'se-slash-hint', 'aria-hidden': 'true' }, item.hint) : null);
            })))));
      },
    })!;
    node.querySelectorAll('[role="option"]').forEach((option, index) => option.setAttribute('aria-selected', String(index === state.activeIndex)));
    at(node, rect.left, rect.bottom + 4);
    keepInViewport(node);
    const seen = `${state.activeIndex}|${state.items.length}`;
    if (seen !== slashSeen) { slashSeen = seen; (node.querySelector('[aria-selected="true"]') as HTMLElement | null)?.scrollIntoView?.({ block: 'nearest' }); }
  }

  /** Content-space point above the current text selection, or above the block where the selection cannot be measured. */
  function selectionPoint(blockId: string, field: string): { x: number; y: number } | null {
    const element = [...root.querySelectorAll<HTMLElement>('[data-se-editable]')].find((node) => node.getAttribute('data-se-block-id') === blockId && node.getAttribute('data-field') === field);
    const rect = element ? selectionClientRect(element) : null;
    if (rect) return binding.toContent((rect.left + rect.right) / 2, rect.top);
    const box = rectOf(blockId);
    return box ? { x: box.left + 24, y: box.top } : null;
  }

  function formatting(): void {
    const state = interaction.getState(), labels = options.labels(), text = state.textSelection;
    const hidden = state.slash !== null || state.prompt !== null || state.drag !== null || state.readOnly || state.editing === null;
    const content = text ? interaction.edit.draftContent(text.blockId) : undefined;
    const supported = !!text && text.field === 'main' && (content?.type === 'paragraph' || content?.type === 'quote' || content?.type === 'callout');
    const point = options.settings().formattingToolbar !== false && text && text.start !== text.end && !hidden && supported ? selectionPoint(text.blockId, text.field) : null;
    if (!point) { format.set(null); colors = false; return; }
    const node = format.set({
      key: `${text!.blockId}|${colors}|${labels.bold}`,
      create: () => h(dom, 'div', { class: 'se-popup se-toolbar se-format-toolbar', 'data-se-popup': true, role: 'toolbar', 'aria-label': labels.formattingToolbar, 'aria-orientation': 'horizontal', onmousedown: keepFocus },
        ...MARK_BUTTONS.map((entry) => h(dom, 'button', { type: 'button', class: 'se-tool', 'data-se-mark': entry.mark, 'aria-label': labels[entry.label], title: `${labels[entry.label]}${hint(`text.${entry.mark}`)}`, onclick: () => interaction.format.toggle(entry.mark) }, h(dom, entry.tag, {}, entry.glyph))),
        h(dom, 'button', { type: 'button', class: 'se-tool', 'data-se-mark': 'highlight', 'aria-haspopup': 'true', 'aria-expanded': String(colors), 'aria-label': labels.highlight, title: `${labels.highlight}${hint('text.highlight')}`, onclick: () => { colors = !colors; update(); } }, h(dom, 'span', { class: 'se-tool-highlight', 'aria-hidden': 'true' }, 'A')),
        h(dom, 'button', { type: 'button', class: 'se-tool', 'data-se-mark': 'link', 'aria-label': labels.link, title: `${labels.link}${hint('text.link')}`, onclick: () => interaction.format.openLink() }, h(dom, 'span', { 'aria-hidden': 'true' }, '\u{1F517}︎')),
        colors ? h(dom, 'div', { class: 'se-highlight-swatches', role: 'group', 'aria-label': labels.highlight },
          ...HIGHLIGHTS.map((color: Highlight) => h(dom, 'button', { type: 'button', class: 'se-highlight-swatch', 'data-highlight': color, 'aria-label': labels.highlightColor(color), onclick: () => { colors = false; interaction.format.highlight(color); update(); } })),
          h(dom, 'button', { type: 'button', class: 'se-highlight-swatch se-highlight-swatch-none', 'aria-label': labels.clearHighlight, onclick: () => { colors = false; interaction.format.highlight(null); update(); } }, h(dom, 'span', { 'aria-hidden': 'true' }, '×'))) : null),
    })!;
    const pressed = (value: 'all' | 'some' | 'none' | undefined): string => value === 'all' ? 'true' : value === 'some' ? 'mixed' : 'false';
    for (const entry of MARK_BUTTONS) node.querySelector(`[data-se-mark="${entry.mark}"]`)?.setAttribute('aria-pressed', pressed(text!.marks[entry.mark]));
    node.querySelector('[data-se-mark="highlight"]')?.setAttribute('aria-pressed', text!.highlight === 'mixed' ? 'mixed' : String(text!.highlight !== null));
    node.querySelector('[data-se-mark="link"]')?.setAttribute('aria-pressed', String(text!.link !== null));
    node.querySelectorAll('[data-highlight]').forEach((swatch) => swatch.setAttribute('aria-pressed', String(swatch.getAttribute('data-highlight') === text!.highlight)));
    at(node, point.x, point.y - 8);
    keepInViewport(node, 'translate(-50%, -100%)');
  }

  function linkEditor(): void {
    const prompt = interaction.getState().prompt, labels = options.labels();
    const current = options.settings().linkEditor !== false && prompt?.kind === 'link' ? prompt : null;
    const point = current ? selectionPoint(current.blockId, current.field) : null;
    if (!current || !point) { link.set(null); return; }
    let focus = false;
    const node = link.set({
      key: `${current.blockId}:${current.field}:${current.start}:${current.end}`,
      create: () => {
        focus = true;
        const refocus = (): void => { interaction.edit.start(current.blockId, { field: current.field, caret: current.end }); };
        const input = h(dom, 'input', { type: 'text', inputmode: 'url', autocomplete: 'off', spellcheck: 'false', value: current.href, placeholder: 'https://example.com' });
        return h(dom, 'div', { class: 'se-popup se-link-editor', 'data-se-popup': true, role: 'dialog', 'aria-label': labels.linkDialog, onkeydown: (event: KeyboardEvent) => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); interaction.format.closePrompt(); refocus(); } } },
          h(dom, 'form', { onsubmit: (event: Event) => { event.preventDefault(); if (interaction.format.applyLink(input.value)) refocus(); } },
            h(dom, 'label', { class: 'se-field' }, h(dom, 'span', { class: 'se-field-label' }, labels.linkUrl), input),
            h(dom, 'div', { class: 'se-popup-actions' },
              h(dom, 'button', { type: 'submit', class: 'se-button se-button-primary' }, labels.linkApply),
              current.href ? h(dom, 'button', { type: 'button', class: 'se-button', onclick: () => { if (interaction.format.applyLink('')) refocus(); } }, labels.linkRemove) : null,
              h(dom, 'button', { type: 'button', class: 'se-button', onclick: () => { interaction.format.closePrompt(); refocus(); } }, labels.cancel))));
      },
    })!;
    fieldError(node, `${interaction.id}-link-error`, current.error);
    at(node, point.x, point.y - 8);
    keepInViewport(node, 'translate(-50%, -100%)');
    if (focus) node.querySelector('input')?.focus({ preventScroll: true });
  }

  function fieldError(node: HTMLElement, id: string, error: string | null): void {
    const input = node.querySelector('input'), form = node.querySelector('form');
    let message = node.querySelector<HTMLElement>('.se-field-error');
    if (!error) { message?.remove(); input?.removeAttribute('aria-invalid'); input?.removeAttribute('aria-describedby'); return; }
    if (!message) { message = h(dom, 'p', { id, class: 'se-field-error', role: 'alert' }); form?.insertBefore(message, form.querySelector('.se-popup-actions')); }
    if (message.textContent !== error) message.textContent = error;
    input?.setAttribute('aria-invalid', 'true'); input?.setAttribute('aria-describedby', id);
  }

  function urlPrompt(): void {
    const prompt = interaction.getState().prompt, labels = options.labels();
    const current = options.settings().slashMenu !== false && prompt?.kind === 'url' ? prompt : null;
    const rect = rectOf(current?.blockId);
    if (!current || !rect) { url.set(null); return; }
    let focus = false;
    const title = current.item.input ? interaction.t(current.item.input.label) : labels.urlDialog;
    const node = url.set({
      key: `${current.blockId}:${current.item.id}`,
      create: () => {
        focus = true;
        const input = h(dom, 'input', { type: 'text', inputmode: 'url', autocomplete: 'off', spellcheck: 'false', placeholder: current.item.input?.placeholder });
        return h(dom, 'div', { class: 'se-popup se-link-editor', 'data-se-popup': true, role: 'dialog', 'aria-label': title, onkeydown: (event: KeyboardEvent) => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); interaction.format.closePrompt(); } } },
          h(dom, 'form', { onsubmit: (event: Event) => { event.preventDefault(); if (interaction.slash.submitInput(input.value)) input.value = ''; } },
            h(dom, 'label', { class: 'se-field' }, h(dom, 'span', { class: 'se-field-label' }, title), input),
            h(dom, 'div', { class: 'se-popup-actions' }, h(dom, 'button', { type: 'submit', class: 'se-button se-button-primary' }, labels.urlInsert), h(dom, 'button', { type: 'button', class: 'se-button', onclick: () => interaction.format.closePrompt() }, labels.cancel))));
      },
    })!;
    fieldError(node, `${interaction.id}-url-error`, current.error);
    at(node, rect.left, rect.bottom + 4);
    if (focus) node.querySelector('input')?.focus({ preventScroll: true });
  }

  function selectionToolbar(): void {
    const state = interaction.getState(), labels = options.labels(), document = interaction.editor.getSnapshot();
    const hidden = state.editing !== null || state.drag !== null || state.menu !== null || state.readOnly || options.settings().selectionToolbar === false;
    const roots = hidden ? [] : rootsOf(document, state.selection.ids);
    const rect = rectOf(roots[0]);
    if (!roots.length || !rect) { selectionBar.set(null); return; }
    const blocks = roots.map((id) => document.blocks.find((entry) => entry.id === id)!).filter(Boolean);
    const targets = TURN_INTO_TARGETS.filter((entry) => blocks.every((own) => canTurnInto(own.content, entry.id, document.blocks.some((child) => child.parentId === own.id))));
    const node = selectionBar.set({
      key: `${roots.join(',')}|${targets.map((entry) => entry.id).join(',')}|${labels.duplicate}`,
      create: () => {
        const select = targets.length ? h(dom, 'select', { class: 'se-turn-into', 'aria-label': labels.turnInto, onchange: () => { if (select!.value) interaction.commands.turnInto(select!.value as TurnIntoTarget, roots); } },
          h(dom, 'option', { value: '' }, labels.turnInto), ...targets.map((entry) => h(dom, 'option', { value: entry.id }, interaction.t(entry.label)))) : null;
        return h(dom, 'div', { class: 'se-popup se-toolbar se-selection-toolbar', 'data-se-popup': true, role: 'toolbar', 'aria-label': labels.selectionToolbar },
          h(dom, 'span', { class: 'se-toolbar-count', role: 'status' }, labels.blocksSelected(roots.length)), select,
          tool(labels.moveUp, '↑', () => interaction.commands.moveStep('up', roots)),
          tool(labels.moveDown, '↓', () => interaction.commands.moveStep('down', roots)),
          tool(labels.duplicate, '⧉', () => interaction.commands.duplicateBlocks(roots)),
          tool(labels.copy, '⎘', () => { void interaction.clipboard.copyToSystem(roots); }),
          tool(labels.delete, '✕', () => interaction.commands.deleteBlocks(roots), true),
          tool(labels.clearSelection, '×', () => interaction.selection.clear()));
      },
    })!;
    at(node, rect.left, rect.top - 44 < 0 ? rect.bottom + 6 : rect.top - 44);
    keepInViewport(node);
  }

  const awayFromMenu = (event: Event): void => {
    const target = event.target as Element | null, node = menu.node;
    if (target && node && !node.contains(target) && !target.closest?.('[data-se-drag-handle]')) interaction.menu.close();
  };
  function blockMenu(): void {
    const state = interaction.getState().menu, labels = options.labels();
    const rect = options.settings().blockMenu !== false ? rectOf(state?.anchorId) : null;
    if (!state || !rect) { menu.set(null); menuSeen = ''; dom.removeEventListener('pointerdown', awayFromMenu, true); return; }
    const submenu = state.submenu;
    const actions = interaction.menu.actions();
    const items: MenuAction[] = submenu === 'turn-into' ? actions.find((action) => action.id === 'turn-into')?.children ?? [] : actions;
    const close = (): void => { interaction.menu.close(); root.focus({ preventScroll: true }); };
    const onkeydown = (event: KeyboardEvent): void => {
      const nodes = [...(menu.node?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])') ?? [])];
      const here = nodes.indexOf(event.target as HTMLElement);
      const focus = (index: number): void => { event.preventDefault(); nodes[(index + nodes.length) % nodes.length]?.focus(); };
      switch (event.key) {
        case 'ArrowDown': focus(here + 1); break;
        case 'ArrowUp': focus(here <= 0 ? nodes.length - 1 : here - 1); break;
        case 'Home': focus(0); break;
        case 'End': focus(nodes.length - 1); break;
        case 'ArrowRight': if ((event.target as HTMLElement).getAttribute('aria-haspopup')) { event.preventDefault(); (event.target as HTMLElement).click(); } break;
        case 'ArrowLeft': if (submenu) { event.preventDefault(); interaction.menu.openSubmenu(null); } break;
        case 'Escape': event.preventDefault(); event.stopPropagation(); if (submenu) interaction.menu.openSubmenu(null); else close(); break;
        case 'Tab': close(); break;
      }
    };
    const key = `${state.anchorId}|${submenu}|${items.map((action) => `${action.id}:${!!action.disabled}:${!!action.current}`).join(',')}`;
    const node = menu.set({
      key,
      create: () => h(dom, 'div', { class: 'se-popup se-menu', 'data-se-popup': true, role: 'menu', 'aria-label': submenu ? labels.turnInto : labels.blockMenu, onkeydown },
        submenu ? h(dom, 'button', { type: 'button', role: 'menuitem', class: 'se-menu-item se-menu-back', tabindex: -1, onclick: () => interaction.menu.openSubmenu(null) }, h(dom, 'span', { class: 'se-menu-icon', 'aria-hidden': 'true' }, '←'), h(dom, 'span', { class: 'se-menu-label' }, labels.turnInto)) : null,
        ...items.map((action) => h(dom, 'button', {
          type: 'button', role: 'menuitem', tabindex: -1, class: `se-menu-item${action.danger ? ' se-menu-danger' : ''}${action.current ? ' se-menu-current' : ''}`,
          'aria-disabled': action.disabled ? 'true' : undefined, 'aria-haspopup': action.children ? 'menu' : undefined, 'aria-current': action.current ? 'true' : undefined, 'data-se-action': action.id,
          onclick: () => { if (!action.disabled) interaction.menu.run(action.id); },
        },
        action.icon ? h(dom, 'span', { class: 'se-menu-icon', 'aria-hidden': 'true' }, action.icon) : null,
        h(dom, 'span', { class: 'se-menu-label' }, action.label),
        action.shortcut ? h(dom, 'kbd', { class: 'se-menu-shortcut' }, action.shortcut) : null,
        action.children ? h(dom, 'span', { class: 'se-menu-chevron', 'aria-hidden': 'true' }, '›') : null))),
    })!;
    at(node, Math.max(0, rect.left - 4), rect.top + 30);
    keepInViewport(node);
    if (menuSeen !== `${state.anchorId}|${submenu}`) {
      menuSeen = `${state.anchorId}|${submenu}`;
      node.querySelector<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])')?.focus({ preventScroll: true });
      dom.addEventListener('pointerdown', awayFromMenu, true);
    }
  }

  function chartEditor(): void {
    const id = interaction.getState().chartEditor, labels = options.labels();
    const own = id ? block(id) : undefined;
    const rect = options.settings().chartEditor !== false ? rectOf(id) : null;
    if (!id || !rect || !own || own.content.type !== 'chart') { chart.set(null); chartSeen = ''; return; }
    const spec = own.content.spec, kinds = compatibleChartKinds(spec);
    const close = (): void => { interaction.closeChartEditor(); root.focus({ preventScroll: true }); };
    const read = (): Record<string, unknown> => { const now = block(id); return now && now.content.type === 'chart' ? now.content.spec as unknown as Record<string, unknown> : {}; };
    const text = (name: 'title' | 'caption' | 'source', label: string): HTMLElement => {
      const input = h(dom, 'input', {
        type: 'text', 'data-se-chart': name,
        onblur: () => { if (input.value !== String(read()[name] ?? '')) interaction.commands.patchChart(id, { [name]: input.value }); },
        onkeydown: (event: KeyboardEvent) => { if (event.key === 'Enter') { event.preventDefault(); input.blur(); } },
      });
      return h(dom, 'label', { class: 'se-field' }, h(dom, 'span', { class: 'se-field-label' }, label), input);
    };
    const check = (name: 'stacked' | 'horizontal', label: string): HTMLElement => {
      const input = h(dom, 'input', { type: 'checkbox', 'data-se-chart': name, onchange: () => interaction.commands.patchChart(id, { [name]: input.checked }) });
      return h(dom, 'label', { class: 'se-check' }, input, ` ${label}`);
    };
    const node = chart.set({
      key: `${id}|${spec.kind === 'bar'}|${kinds.join(',')}|${labels.done}`,
      create: () => {
        const kind = h(dom, 'select', { 'data-se-chart': 'kind', onchange: () => interaction.commands.patchChart(id, { kind: kind.value }) }, ...kinds.map((value) => h(dom, 'option', { value }, labels.chartKindName(value))));
        return h(dom, 'div', { class: 'se-popup se-chart-editor', 'data-se-popup': true, role: 'dialog', 'aria-label': labels.chartEditor, onkeydown: (event: KeyboardEvent) => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); } } },
          text('title', labels.chartTitle),
          h(dom, 'label', { class: 'se-field' }, h(dom, 'span', { class: 'se-field-label' }, labels.chartKind), kind),
          text('caption', labels.chartCaption), text('source', labels.chartSource),
          spec.kind === 'bar' ? h(dom, 'div', { class: 'se-field-row' }, check('stacked', labels.chartStacked), check('horizontal', labels.chartHorizontal)) : null,
          h(dom, 'div', { class: 'se-popup-actions' }, h(dom, 'button', { type: 'button', class: 'se-button se-button-primary', onclick: close }, labels.done)));
      },
    })!;
    const values = spec as unknown as Record<string, unknown>;
    for (const input of node.querySelectorAll<HTMLInputElement>('[data-se-chart]')) {
      const name = input.getAttribute('data-se-chart')!;
      if (input.type === 'checkbox') input.checked = !!values[name];
      else if (dom.activeElement !== input) input.value = String(values[name] ?? '');
    }
    at(node, rect.left + 16, rect.top + 16);
    if (chartSeen !== id) { chartSeen = id; node.querySelector<HTMLInputElement>('input')?.focus({ preventScroll: true }); }
  }

  function closeDialog(): void {
    if (!dialog) return;
    dialog.remove(); dialog = null;
    returnFocus?.focus?.({ preventScroll: true }); returnFocus = null;
  }
  function shortcutHelp(): void {
    const open = interaction.getState().help && options.settings().shortcutHelp !== false, labels = options.labels();
    if (!open) { closeDialog(); return; }
    if (dialog) return;
    returnFocus = dom.activeElement as HTMLElement | null;
    const groups = new Map<string, ShortcutInfo[]>();
    for (const entry of interaction.shortcuts.list()) {
      if (entry.hidden || entry.disabled) continue;
      const items = groups.get(entry.group);
      if (items) items.push(entry); else groups.set(entry.group, [entry]);
    }
    const titleId = `${interaction.id}-shortcuts-title`;
    const closeButton = h(dom, 'button', { type: 'button', class: 'se-button', 'aria-label': labels.shortcutHelpClose, onclick: () => interaction.closeHelp() }, h(dom, 'span', { 'aria-hidden': 'true' }, '×'));
    const onkeydown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); interaction.closeHelp(); return; }
      if (event.key !== 'Tab') return;
      const nodes = [...panel.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')];
      if (!nodes.length) return;
      const first = nodes[0]!, last = nodes[nodes.length - 1]!;
      if (event.shiftKey && dom.activeElement === first) { event.preventDefault(); last.focus(); } else if (!event.shiftKey && dom.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    const row = (name: string, keys: readonly string[]): HTMLElement => h(dom, 'div', { class: 'se-shortcut-row' }, h(dom, 'dt', {}, name), h(dom, 'dd', {}, ...keys.map((key) => h(dom, 'kbd', {}, key))));
    const panel = h(dom, 'div', { class: 'se-popup se-dialog se-shortcuts', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId, onkeydown },
      h(dom, 'div', { class: 'se-dialog-header' }, h(dom, 'h2', { id: titleId }, labels.shortcutHelp), closeButton),
      h(dom, 'div', { class: 'se-dialog-body', tabindex: 0 },
        ...[...groups].map(([group, items]) => h(dom, 'section', { class: 'se-shortcut-group' }, h(dom, 'h3', {}, interaction.t(group)), h(dom, 'dl', {}, ...items.map((entry) => row(interaction.t(entry.description), entry.display))))),
        h(dom, 'section', { class: 'se-shortcut-group' }, h(dom, 'h3', {}, labels.markdownShortcuts), h(dom, 'dl', {}, ...INPUT_RULE_DOCS.map((rule) => row(interaction.t(rule.result), [rule.example]))))),
      h(dom, 'div', { class: 'se-dialog-footer' }, labels.shortcutHelpHint));
    // data-se-owner: focus moving into the dialog is not "leaving the editor" (the dialog is not inside the surface element).
    const backdrop = h(dom, 'div', { class: 'se-dialog-backdrop', 'data-se-popup': true, 'data-se-owner': interaction.id, onmousedown: (event: MouseEvent) => { if (event.target === event.currentTarget) interaction.closeHelp(); } }, panel);
    const remove = portal(frame, backdrop, options.settings().portalContainer);
    dialog = { node: backdrop, remove };
    closeButton.focus();
  }

  function update(): void {
    if (destroyed) return;
    selection(); hover(); dropLine(); handles(); slashMenu(); formatting(); linkEditor(); urlPrompt(); selectionToolbar(); blockMenu(); chartEditor(); shortcutHelp();
  }
  return {
    update,
    destroy() {
      if (destroyed) return;
      destroyed = true;
      dom.removeEventListener('pointerdown', awayFromMenu, true);
      closeDialog();
      layer.remove();
    },
  };
}
