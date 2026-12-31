// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import type { Actor, ApplyResult, Editor } from '@supersolutions/super-editor-core';
import { h } from '../editor/dom.js';
import { localId } from '../presentation.js';
import { revealBlock } from '../render/dom.js';
import { findMatches, replaceOperations, type BlockMatch } from '../render/find.js';
import { plural, resolveLabels, template, type PartialLabels } from '../render/labels.js';
import type { FindHighlight } from '../render/types.js';
import { panelWrapper, type PanelHandle } from './panel.js';

export type FindReplaceOptions = {
  editor: Editor;
  actor?: Actor | undefined;
  /** Controlled visibility. Omit to let the panel open itself on Mod+F / Mod+H. */
  open?: boolean | undefined;
  defaultOpen?: boolean | undefined;
  onOpenChange?: ((open: boolean) => void) | undefined;
  /** Open with the replace field showing. */
  defaultReplace?: boolean | undefined;
  /** Pass the result to the editor or view as `find` to highlight matches. `null` when closed or empty. */
  onFindChange?: ((find: FindHighlight | null) => void) | undefined;
  /** Called after jumping to a block. */
  onNavigate?: ((blockId: string) => void) | undefined;
  /** Every replace goes through `editor.apply`; this reports the outcome so you can toast conflicts. */
  onResult?: ((result: ApplyResult, info: { replaced: number }) => void) | undefined;
  /** Document or element containing the rendered blocks, for scrolling. Default: the page. */
  contentRoot?: ParentNode | null | undefined;
  /** Listen for Mod+F (find) and Mod+H (replace). Default true. */
  shortcuts?: boolean | undefined;
  readOnly?: boolean | undefined;
  labels?: PartialLabels | undefined;
  className?: string | undefined;
};

/**
 * Find and replace over the document text. Replace changes the first match in the current block, Replace all changes every match in
 * one transaction, both guarded by block versions so a concurrent edit is reported rather than overwritten.
 */
export function mountFindReplace(host: HTMLElement, options: FindReplaceOptions): PanelHandle<FindReplaceOptions> {
  const dom = host.ownerDocument, wrapper = panelWrapper(host);
  let current = options, destroyed = false;
  let open = current.open ?? current.defaultOpen ?? false, showReplace = current.defaultReplace ?? false;
  let caseSensitive = false, position = 0, message = '', highlighted = '';
  const button = (className: string, run: () => void, text = ''): HTMLButtonElement => h(dom, 'button', { type: 'button', class: className, onclick: run }, text);
  const query = h(dom, 'input', { class: 'se-input', type: 'search', autocomplete: 'off', spellcheck: 'false' });
  const replacement = h(dom, 'input', { class: 'se-input', type: 'text', autocomplete: 'off', spellcheck: 'false' });
  const toggle = button('se-icon-button', () => { showReplace = !showReplace; render(); });
  const sensitive = button('se-icon-button', () => { caseSensitive = !caseSensitive; position = 0; message = ''; render(); jump(); }, 'Aa');
  const previous = button('se-icon-button', () => move(-1), '↑'), next = button('se-icon-button', () => move(1), '↓');
  const close = button('se-icon-button', () => setOpen(false), '×');
  const one = button('se-button', () => run(false)), all = button('se-button', () => run(true));
  const status = h(dom, 'span'), where = h(dom, 'span', { class: 'se-find-position' });
  const readOnlyNote = h(dom, 'p', { class: 'se-find-status' }), previewNote = h(dom, 'p', { class: 'se-find-preview' });
  const replaceRow = h(dom, 'div', { class: 'se-find-row' }, h(dom, 'span', { class: 'se-find-spacer', 'aria-hidden': 'true' }), replacement, one, all);
  const section = h(dom, 'section', { role: 'search' },
    h(dom, 'div', { class: 'se-find-row' }, toggle, query, sensitive, previous, next, close), replaceRow,
    h(dom, 'p', { class: 'se-find-status', role: 'status', 'aria-live': 'polite' }, status, where), readOnlyNote, previewNote);

  const matches = (): ReturnType<typeof findMatches> => findMatches(current.editor.getSnapshot(), query.value, { caseSensitive });
  const activeOf = (result: ReturnType<typeof findMatches>): { index: number; match: BlockMatch | undefined } => {
    const index = result.blocks.length ? Math.min(position, result.blocks.length - 1) : -1;
    return { index, match: index >= 0 ? result.blocks[index] : undefined };
  };
  function setOpen(value: boolean): void {
    if (current.open === undefined) open = value;
    current.onOpenChange?.(value);
    render();
    if (value) (showReplace && query.value ? replacement : query).focus();
  }
  function reveal(blockId: string | undefined): void {
    if (!blockId) return;
    revealBlock(current.contentRoot ?? dom, blockId, { focus: false });
    current.onNavigate?.(blockId);
  }
  function jump(): void { if (open && query.value) reveal(matches().blocks[0]?.blockId); }
  function move(delta: number): void {
    const result = matches();
    if (!result.blocks.length) return;
    position = (activeOf(result).index + delta + result.blocks.length) % result.blocks.length;
    message = '';
    render();
    reveal(result.blocks[position]?.blockId);
  }
  function run(every: boolean): void {
    const result = matches(), active = activeOf(result).match;
    const chosen = every ? result.blocks : active ? [active] : [];
    if (current.readOnly || !chosen.length) return;
    const labels = resolveLabels(current.labels), report = current.editor.getSnapshot();
    const count = every ? chosen.reduce((sum, match) => sum + match.count, 0) : 1;
    const outcome = current.editor.apply({ id: localId('human'), actor: current.actor ?? { id: 'local-human', kind: 'human' }, baseRevision: report.revision, operations: replaceOperations(chosen, query.value, replacement.value, { all: every, caseSensitive }) });
    message = outcome.ok ? plural(count, labels.find.replacedOne, labels.find.replaced) : outcome.issues.some((issue) => issue.code === 'conflict') ? labels.find.conflict : outcome.issues.map((issue) => issue.message).join(' ');
    current.onResult?.(outcome, { replaced: outcome.ok ? count : 0 });
    render();
    // Replace all disables its own button; keep focus in the panel so Escape still closes it.
    if (every) replacement.focus();
  }
  function emit(activeId: string | null): void {
    const find = open && query.value ? { query: query.value, caseSensitive, activeBlockId: activeId } : null;
    const key = JSON.stringify(find);
    if (key === highlighted) return;
    highlighted = key;
    current.onFindChange?.(find);
  }
  function render(): void {
    if (destroyed) return;
    open = current.open ?? open;
    const labels = resolveLabels(current.labels), readOnly = !!current.readOnly;
    if (!open) { section.remove(); emit(null); return; }
    const result = matches(), { index, match } = activeOf(result);
    section.className = `se-panel se-find${current.className ? ` ${current.className}` : ''}`;
    section.setAttribute('aria-label', labels.find.title);
    query.setAttribute('placeholder', labels.find.find); query.setAttribute('aria-label', labels.find.find);
    replacement.setAttribute('placeholder', labels.find.replace); replacement.setAttribute('aria-label', labels.find.replace);
    const name = (node: HTMLElement, label: string, title = true): void => { node.setAttribute('aria-label', label); if (title) node.title = label; };
    toggle.textContent = showReplace ? '▾' : '▸'; toggle.setAttribute('aria-expanded', String(showReplace)); name(toggle, showReplace ? labels.find.hideReplace : labels.find.showReplace, false); toggle.disabled = readOnly;
    sensitive.setAttribute('aria-pressed', String(caseSensitive)); name(sensitive, labels.find.caseSensitive);
    name(previous, labels.find.previous); name(next, labels.find.next); name(close, labels.find.close);
    previous.disabled = next.disabled = !result.blocks.length;
    one.textContent = labels.find.replaceOne; all.textContent = labels.find.replaceAll;
    one.disabled = !match; all.disabled = !result.blocks.length;
    replaceRow.hidden = !showReplace || readOnly;
    status.textContent = message || (!query.value ? labels.find.empty : result.total === 0 ? labels.find.noMatches : result.total === 1 && result.blocks.length === 1 ? labels.find.matchesOne : template(labels.find.matches, { count: result.total, blocks: result.blocks.length }));
    where.textContent = match && !message ? template(labels.find.position, { current: index + 1, total: result.blocks.length }) : '';
    readOnlyNote.textContent = labels.find.readOnly; readOnlyNote.hidden = !readOnly;
    previewNote.textContent = match?.preview ?? ''; previewNote.title = match?.preview ?? ''; previewNote.hidden = !match;
    if (section.parentNode !== wrapper) wrapper.append(section);
    emit(match?.blockId ?? null);
  }
  query.addEventListener('input', () => { position = 0; message = ''; render(); jump(); });
  section.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') { event.preventDefault(); setOpen(false); }
    else if (event.key === 'Enter' && (event.target as HTMLElement).tagName === 'INPUT') { event.preventDefault(); if (event.target === replacement && !event.shiftKey) run(false); else move(event.shiftKey ? -1 : 1); }
  });
  const onKey = (event: KeyboardEvent): void => {
    if (current.shortcuts === false || !(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
    const key = event.key.toLowerCase();
    if (key !== 'f' && key !== 'h') return;
    event.preventDefault();
    if (key === 'h' && !current.readOnly) showReplace = true;
    setOpen(true);
    (key === 'h' && !current.readOnly ? replacement : query).select();
  };
  dom.addEventListener('keydown', onKey);
  let off = current.editor.subscribe(render);
  render();
  return {
    element: wrapper,
    update(changes) {
      if (destroyed) return;
      const editor = current.editor;
      current = { ...current, ...changes };
      if (current.editor !== editor) { off(); off = current.editor.subscribe(render); }
      render();
    },
    destroy() { if (destroyed) return; destroyed = true; off(); dom.removeEventListener('keydown', onKey); wrapper.remove(); },
  };
}
