// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import { normalizeQuoteText, type Actor, type EditorIssue, type FieldBox, type FieldKind, type FieldPlace, type FieldRecord, type FieldWrite, type ResearchDocument } from '@supersolutions/super-editor-core';
import { watchTheme } from '../charts/live.js';
import { mapPage } from '../annotations/anchors.js';
import { rangeOf } from '../annotations/text-index.js';
import { element } from '../render/dom.js';
import { template } from '../render/labels.js';
import { resolveFieldLabels, type FieldLabels } from './labels.js';

export type AttachFieldsOptions = {
  /** The box that holds the blanks. The layer fills, clears, links and unlinks through it; it never touches the document or its DOM. */
  box: FieldBox;
  /** The document the page shows now (`service.read()`), to find each blank in. Called on every refresh. */
  getDocument(): Pick<ResearchDocument, 'blocks'>;
  /** Who fills in: the person at the page. */
  actor: Actor;
  /** True for a document that cannot be changed: blanks are shown, not editable. */
  readOnly?: boolean | undefined;
  /** A write went through (`FieldWrite`: what changed, what could not follow, notes). */
  onWrite?(write: FieldWrite): void;
  /** A write was refused: the issues are also shown in the box. */
  onError?(issues: EditorIssue[]): void;
  labels?: Partial<FieldLabels>;
  /** Paint blanks (the CSS Custom Highlight API). Default true. */
  highlight?: boolean | undefined;
  /**
   * The list of all blanks, with the count filled and a button for each: the keyboard and screen-reader way to every blank.
   * `true` (default) puts a small panel at the bottom corner of the page; an element is where the host wants it; `false` has none.
   */
  dock?: boolean | HTMLElement | undefined;
  /** Where the floating box is added. Default the page's `<body>`. */
  container?: HTMLElement;
};
export type FieldsHandle = {
  /** Open the box on a blank (scrolls to it). Returns false when it is not on the page. */
  open(fieldId: string): boolean;
  close(): void;
  /** Look at the page and the box again. The layer does this itself when the page or the box changes. */
  refresh(): void;
  destroy(): void;
};

type HighlightApi = { set(name: string, highlight: unknown): void; delete(name: string): void };
const highlightApi = (): HighlightApi | null => (globalThis as { CSS?: { highlights?: HighlightApi } }).CSS?.highlights ?? null;
const HighlightCtor = (): (new (...ranges: Range[]) => { priority: number }) | null => (globalThis as { Highlight?: new (...ranges: Range[]) => { priority: number } }).Highlight ?? null;
const KINDS = ['empty', 'filled', 'linked', 'active'] as const;
type Kind = (typeof KINDS)[number];
const published = new Map<object, Record<Kind, Range[]>>();
function publish(): void {
  const registry = highlightApi(), Ctor = HighlightCtor();
  if (!registry || !Ctor) return;
  KINDS.forEach((kind, priority) => {
    const ranges = [...published.values()].flatMap(entry => entry[kind]);
    if (!ranges.length) { registry.delete(`se-field-${kind}`); return; }
    const highlight = new Ctor(...ranges); highlight.priority = priority;
    registry.set(`se-field-${kind}`, highlight);
  });
}

const INPUT: Partial<Record<FieldKind, { type: string; inputmode?: string; autocomplete?: string }>> = {
  email: { type: 'email', inputmode: 'email', autocomplete: 'email' }, phone: { type: 'tel', inputmode: 'tel', autocomplete: 'tel' },
  number: { type: 'text', inputmode: 'decimal' }, amount: { type: 'text', inputmode: 'decimal' }, address: { type: 'text', autocomplete: 'street-address' },
};

type Entry = { record: FieldRecord; place: FieldPlace; range: Range | null; block: HTMLElement | null };

/**
 * Makes the blanks of a rendered document fillable: a click on a blank opens a small box with the value, a switch for filling its linked
 * blanks together, and Clear; a list of all blanks (the dock) reaches every one by keyboard. The words of the blanks are painted (empty,
 * filled, linked) with the CSS Custom Highlight API. Writing goes through the `FieldBox`, which changes the document in one revision
 * (undoable); the layer follows the page and the box, and never changes the DOM it did not make. Works over `renderDocument`, the React
 * `ReportView` and anything that renders blocks with `data-block-id`.
 */
export function attachFields(root: HTMLElement, options: AttachFieldsOptions): FieldsHandle {
  const doc = root.ownerDocument, win = doc.defaultView ?? (globalThis as unknown as Window), labels = resolveFieldLabels(options.labels), box = options.box;
  let destroyed = false, entries: Entry[] = [], openId: string | null = null, busy = false, message = '';
  const identity = {};

  const wrapper = element(doc, 'div', undefined, 'super-editor se-portal se-field-portal');
  (options.container ?? doc.body).append(wrapper);
  const lookFrom = (): void => {
    for (const attribute of ['data-se-theme', 'data-se-density', 'dir', 'lang']) {
      const value = root.closest(`[${attribute}]`)?.getAttribute(attribute);
      if (value) wrapper.setAttribute(attribute, value); else wrapper.removeAttribute(attribute);
    }
  };
  lookFrom();
  const stopTheme = watchTheme(root, lookFrom);

  // ------------------------------------------------------------------------------------------------ reading the page
  function gather(): void {
    const document = options.getDocument(), places = box.locate(document), page = mapPage(root);
    entries = box.list().map((record): Entry => {
      const place = places.get(record.id) ?? { state: 'orphaned' as const }, block = place.blockId ? page.blocks.get(place.blockId) ?? null : null;
      const index = place.blockId ? page.index(place.blockId) : null;
      let range: Range | null = null;
      if (place.state === 'ok' && index && place.start !== undefined && place.end !== undefined && index.text.slice(place.start, place.end) === normalizeQuoteText(record.quote)) range = rangeOf(index, place.start, place.end);
      return { record, place, range, block };
    });
  }
  const entryOf = (id: string | null): Entry | undefined => (id ? entries.find(entry => entry.record.id === id) : undefined);
  const others = (record: FieldRecord): FieldRecord[] => (record.group && record.linked ? box.list({ group: record.group }).filter(other => other.linked && other.id !== record.id) : []);
  const apartOthers = (record: FieldRecord): number => (record.group && !record.linked ? box.list({ group: record.group }).filter(other => other.linked && other.id !== record.id).length : 0);

  function paint(): void {
    if (options.highlight === false) return;
    const set: Record<Kind, Range[]> = { empty: [], filled: [], linked: [], active: [] };
    const active = entryOf(openId)?.record, activeGroup = active?.group && active.linked ? active.group : null;
    const together = new Map<string, number>();
    for (const { record } of entries) if (record.group && record.linked) together.set(record.group, (together.get(record.group) ?? 0) + 1);
    for (const { record, range } of entries) {
      if (!range) continue;
      if (record.id === openId || (activeGroup && record.group === activeGroup && record.linked)) { set.active.push(range); continue; }
      (record.value === '' ? set.empty : set.filled).push(range);
      if (record.group && record.linked && (together.get(record.group) ?? 0) > 1) set.linked.push(range);
    }
    published.set(identity, set); publish();
  }

  // ------------------------------------------------------------------------------------------------ the box on a blank
  const popover = element(doc, 'div', undefined, 'se-field-box'); popover.hidden = true; popover.setAttribute('role', 'dialog');
  const form = element(doc, 'form', undefined, 'se-field-form'); form.noValidate = true;
  const title = element(doc, 'div', undefined, 'se-field-title'), hint = element(doc, 'div', undefined, 'se-field-hint');
  const input = element(doc, 'input', undefined, 'se-field-input'); input.type = 'text'; input.id = `se-field-input-${Math.random().toString(36).slice(2, 8)}`;
  const inputLabel = element(doc, 'label', undefined, 'se-field-label'); inputLabel.htmlFor = input.id;
  const together = element(doc, 'input', undefined, 'se-field-switch'); together.type = 'checkbox'; together.id = `${input.id}-together`;
  const togetherLabel = element(doc, 'label', undefined, 'se-field-together'); togetherLabel.htmlFor = together.id;
  const togetherRow = element(doc, 'div', undefined, 'se-field-row'); togetherRow.append(together, togetherLabel);
  const note = element(doc, 'div', undefined, 'se-field-note'); note.setAttribute('role', 'alert');
  const fillButton = element(doc, 'button', labels.fill, 'se-field-button se-field-primary'), clearButton = element(doc, 'button', labels.clear, 'se-field-button'), closeButton = element(doc, 'button', labels.close, 'se-field-button');
  for (const button of [fillButton, clearButton, closeButton]) button.type = 'button';
  fillButton.type = 'submit';
  const buttons = element(doc, 'div', undefined, 'se-field-buttons'); buttons.append(fillButton, clearButton, closeButton);
  form.append(title, hint, inputLabel, input, togetherRow, note, buttons); popover.append(form); wrapper.append(popover);

  function showBox(entry: Entry, reset: boolean): void {
    const { record } = entry, count = record.linked ? others(record).length : apartOthers(record);
    popover.setAttribute('aria-label', template(labels.dialog, { label: record.label }));
    title.textContent = record.label; hint.textContent = record.hint ?? ''; hint.hidden = !record.hint;
    inputLabel.textContent = labels.value; clearButton.textContent = labels.clear; closeButton.textContent = labels.close; fillButton.textContent = busy ? labels.saving : labels.fill;
    const shape = INPUT[record.kind];
    input.type = shape?.type ?? 'text'; if (shape?.inputmode) input.setAttribute('inputmode', shape.inputmode); else input.removeAttribute('inputmode');
    input.setAttribute('autocomplete', shape?.autocomplete ?? 'off');
    if (reset) { input.value = record.value; together.checked = record.linked && count > 0; }
    togetherRow.hidden = count === 0;
    togetherLabel.textContent = template(labels.together, { count }); togetherRow.title = together.checked ? '' : labels.apart;
    note.textContent = message; note.hidden = !message;
    const disabled = busy || options.readOnly === true || entry.place.state !== 'ok';
    input.disabled = disabled; together.disabled = disabled; fillButton.disabled = disabled; clearButton.disabled = disabled || record.value === '';
    if (entry.place.state !== 'ok') { note.textContent = labels.lost; note.hidden = false; }
  }
  function position(entry: Entry): void {
    const rect = entry.range?.getBoundingClientRect?.() ?? entry.block?.getBoundingClientRect?.();
    const width = Math.min(320, win.innerWidth - 16), size = popover.getBoundingClientRect();
    const left = Math.max(8, Math.min((rect?.left ?? 8), win.innerWidth - width - 8));
    let top = (rect?.bottom ?? 8) + 8;
    if (top + size.height > win.innerHeight - 8) top = Math.max(8, (rect?.top ?? win.innerHeight) - size.height - 8);
    popover.style.width = `${width}px`; popover.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
  }
  function open(id: string, focus: boolean): boolean {
    const entry = entryOf(id);
    if (!entry || (!entry.range && !entry.block)) return false;
    const changed = openId !== id;
    openId = id; if (changed) message = '';
    (entry.range?.startContainer?.parentElement ?? entry.block)?.scrollIntoView?.({ block: 'center', inline: 'nearest' });
    popover.hidden = false; showBox(entry, changed); position(entry); paint(); renderDock();
    if (focus) input.focus();
    return true;
  }
  function close(): void {
    if (openId === null) return;
    const returnTo = doc.activeElement && popover.contains(doc.activeElement) ? dockButtons.get(openId) : null;
    openId = null; message = ''; popover.hidden = true; paint(); renderDock();
    returnTo?.focus?.();
  }

  async function submit(clearing: boolean): Promise<void> {
    const entry = entryOf(openId);
    if (!entry || busy || options.readOnly) return;
    const { record } = entry, value = clearing ? '' : input.value, wants = together.checked, hasGroup = record.group !== undefined;
    busy = true; message = ''; showBox(entry, false);
    let result;
    if (hasGroup && !record.linked && wants) result = await box.link([record.id], options.actor, { linked: true, value });
    else if (hasGroup && record.linked && !wants) result = await box.fill([{ fieldId: record.id, value, alone: true }], options.actor);
    else result = await box.fill([{ fieldId: record.id, value }], options.actor);
    busy = false;
    if (!result.ok) { message = result.issues.map(issue => issue.message).join(' '); options.onError?.(result.issues); const now = entryOf(openId); if (now) showBox(now, false); return; }
    options.onWrite?.(result.value);
    const skipped = result.value.skipped.map(skip => `${skip.label}: ${skip.reason}`);
    message = skipped.length ? skipped.join(' ') : '';
    refresh();
    const after = entryOf(openId);
    if (after && message) { showBox(after, true); position(after); } else close();
  }
  form.addEventListener('submit', event => { event.preventDefault(); void submit(false); });
  clearButton.addEventListener('click', () => void submit(true));
  closeButton.addEventListener('click', close);
  together.addEventListener('change', () => { const entry = entryOf(openId); if (entry) showBox(entry, false); });
  popover.addEventListener('keydown', event => { if (event.key === 'Escape') { event.stopPropagation(); close(); } });

  // Clicking a blank on the page opens it. A click that selects text, or lands anywhere else, is left alone.
  const onClick = (event: MouseEvent): void => {
    if (event.defaultPrevented || event.button !== 0 || !(event.target instanceof Node) || !root.contains(event.target)) return;
    const selection = win.getSelection?.();
    if (selection && !selection.isCollapsed) return;
    const hit = entries.find(entry => entry.range && [...(entry.range.getClientRects?.() ?? [])].some(rect => event.clientX >= rect.left - 1 && event.clientX <= rect.right + 1 && event.clientY >= rect.top - 1 && event.clientY <= rect.bottom + 1));
    if (hit) { event.preventDefault(); open(hit.record.id, true); }
  };
  root.addEventListener('click', onClick);
  const onDocumentPointer = (event: Event): void => { if (openId !== null && event.target instanceof Node && !popover.contains(event.target) && !root.contains(event.target) && !dock?.contains(event.target)) close(); };
  doc.addEventListener('pointerdown', onDocumentPointer, true);

  // ------------------------------------------------------------------------------------------------ the list of blanks
  const dockHost = options.dock && typeof options.dock === 'object' ? options.dock : null;
  const dock: HTMLElement | null = options.dock === false ? null : dockHost ?? element(doc, 'div', undefined, 'se-field-dock');
  const dockButtons = new Map<string, HTMLButtonElement>();
  let list: HTMLElement | null = null, summary: HTMLButtonElement | null = null, expanded = false;
  if (dock) {
    // A host's own element takes the look of the page around it (`super-editor` carries the colors) and sits where the host put it.
    dock.classList.add('se-field-dock'); dock.setAttribute('role', 'region');
    if (dockHost) dock.classList.add('super-editor', 'se-field-dock--inline');
    summary = element(doc, 'button', undefined, 'se-field-summary'); summary.type = 'button'; summary.setAttribute('aria-expanded', 'false');
    list = element(doc, 'ul', undefined, 'se-field-list'); list.hidden = true;
    dock.append(summary, list);
    if (!dockHost) wrapper.append(dock);
    summary.addEventListener('click', () => { expanded = !expanded; renderDock(); });
  }
  function renderDock(): void {
    if (!dock || !list || !summary) return;
    const total = entries.length, filled = entries.filter(entry => entry.record.value !== '').length;
    dock.hidden = total === 0 && !dockHost; dock.setAttribute('aria-label', labels.dock);
    summary.textContent = total === 0 ? labels.empty : template(labels.progress, { filled, total });
    summary.setAttribute('aria-expanded', String(expanded)); list.hidden = !expanded || total === 0;
    const stale = new Set(dockButtons.keys());
    entries.forEach((entry, at) => {
      const { record } = entry; stale.delete(record.id);
      let button = dockButtons.get(record.id);
      if (!button) {
        const item = element(doc, 'li', undefined, 'se-field-item'); button = element(doc, 'button', undefined, 'se-field-open'); button.type = 'button';
        button.addEventListener('click', () => { open(record.id, true); });
        item.append(button); dockButtons.set(record.id, button);
      }
      const item = button.parentElement!, state = entry.place.state !== 'ok' ? labels.lost : record.value === '' ? labels.notFilled : record.value;
      button.textContent = template(labels.item, { label: record.label, value: state });
      button.dataset.state = entry.place.state !== 'ok' ? 'lost' : record.value === '' ? 'empty' : 'filled';
      if (record.id === openId) button.setAttribute('aria-current', 'true'); else button.removeAttribute('aria-current');
      if (list!.children[at] !== item) list!.insertBefore(item, list!.children[at] ?? null);
    });
    for (const id of stale) { dockButtons.get(id)?.parentElement?.remove(); dockButtons.delete(id); }
  }

  // ------------------------------------------------------------------------------------------------ keeping up
  let frame = 0, pending = false;
  const flush = (): void => {
    frame = 0;
    if (destroyed || !root.isConnected) return;
    if (pending) {
      pending = false; gather(); paint(); renderDock();
      const entry = entryOf(openId);
      if (openId !== null) { if (!entry || (!entry.range && !entry.block)) close(); else if (!busy) { showBox(entry, false); position(entry); } }
    } else { const entry = entryOf(openId); if (entry) position(entry); }
  };
  const raf = (callback: () => void): number => (win.requestAnimationFrame ?? ((fn: FrameRequestCallback) => win.setTimeout(fn, 16)))(callback) as number;
  const schedule = (full: boolean): void => { if (full) pending = true; if (!frame) frame = raf(flush); };
  const observer = typeof MutationObserver === 'undefined' ? null : new MutationObserver(() => schedule(true));
  observer?.observe(root, { childList: true, subtree: true, characterData: true });
  const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => schedule(false));
  resize?.observe(root);
  const onMove = (): void => schedule(false);
  win.addEventListener('scroll', onMove, true); win.addEventListener('resize', onMove);
  const unsubscribe = box.subscribe(() => schedule(true));

  function refresh(): void { pending = true; if (frame) { (win.cancelAnimationFrame ?? win.clearTimeout)(frame); frame = 0; } flush(); }
  refresh();
  return {
    open: id => open(id, true),
    close,
    refresh,
    destroy() {
      destroyed = true;
      observer?.disconnect(); resize?.disconnect(); unsubscribe(); stopTheme();
      root.removeEventListener('click', onClick); doc.removeEventListener('pointerdown', onDocumentPointer, true);
      win.removeEventListener('scroll', onMove, true); win.removeEventListener('resize', onMove);
      if (frame) (win.cancelAnimationFrame ?? win.clearTimeout)(frame);
      published.delete(identity); publish();
      if (dockHost) dock?.replaceChildren();
      wrapper.remove();
    },
  };
}
