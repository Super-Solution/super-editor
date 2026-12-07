// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import { findQuote, normalizeQuoteText, type SuggestionPlacement } from '@supersolutions/super-editor-core';
import { watchTheme } from '../charts/live.js';
import { mapPage, type PageMap } from '../annotations/anchors.js';
import { rangeOf, type TextIndex } from '../annotations/text-index.js';
import { element } from '../render/dom.js';
import { template } from '../render/labels.js';
import { resolveSuggestionLabels, type SuggestionLabels } from './labels.js';

export type AttachSuggestionsOptions = {
  /** What `previewSuggestions` returned for the document the page shows. More can be given later with `set`. */
  placements?: readonly SuggestionPlacement[];
  /** The person pressed ✓ on a change. The layer does not change the document: apply it, then `set` the placements again (a preview of the new document). */
  onAccept(id: string): void;
  /** The person pressed ✗. Same: the host decides what rejecting means, then `set`s again. */
  onReject(id: string): void;
  /** Ids the host is working on (a save in progress): their buttons are disabled. */
  busy?: ReadonlySet<string> | undefined;
  /** A sentence about a change (why it is suggested), shown as the tooltip of its buttons. */
  describe?(id: string): string | undefined;
  labels?: Partial<SuggestionLabels>;
  /** Paint the struck and the added words (the CSS Custom Highlight API; the preview's own strike and highlight marks show either way). Default true. */
  highlight?: boolean | undefined;
  /** Where the floating layer is added. Default the page's `<body>`, so nothing in the host's layout can clip it. */
  container?: HTMLElement;
};
export type SuggestionsHandle = {
  /** Show these changes instead of the ones before. */
  set(placements: readonly SuggestionPlacement[]): void;
  /** Look at the page again. The layer does this itself when the page changes; call it after something it cannot see. */
  refresh(): void;
  destroy(): void;
};

// One registry name per kind, shared by every layer on the page (the same arrangement as the annotation layer).
type HighlightApi = { set(name: string, highlight: unknown): void; delete(name: string): void };
const highlightApi = (): HighlightApi | null => (globalThis as { CSS?: { highlights?: HighlightApi } }).CSS?.highlights ?? null;
const HighlightCtor = (): (new (...ranges: Range[]) => { priority: number }) | null => (globalThis as { Highlight?: new (...ranges: Range[]) => { priority: number } }).Highlight ?? null;
const KINDS = ['del', 'ins', 'active'] as const;
type Kind = (typeof KINDS)[number];
const published = new Map<object, Record<Kind, Range[]>>();
function publish(): void {
  const registry = highlightApi(), Ctor = HighlightCtor();
  if (!registry || !Ctor) return;
  KINDS.forEach((kind, priority) => {
    const ranges = [...published.values()].flatMap(entry => entry[kind]);
    if (!ranges.length) { registry.delete(`se-suggestion-${kind}`); return; }
    const highlight = new Ctor(...ranges); highlight.priority = priority;
    registry.set(`se-suggestion-${kind}`, highlight);
  });
}

type Entry = { placement: SuggestionPlacement; deleted: Range | null; inserted: Range | null };

/**
 * Puts suggested changes on a rendered document, next to the words they change: a ✓ and a ✗ beside each, and the struck and added
 * words painted. The page is the preview `previewSuggestions` made (struck words and highlighted added words are in the document that is
 * rendered); this layer adds what a preview cannot: the buttons, and the paint that survives where the page's own marks do not show.
 * It never changes the document or its DOM. Works over `renderDocument`, the React `ReportView` and anything that renders blocks with
 * `data-block-id`, and follows the page through a `MutationObserver`. Where the buttons stand: in the margin to the right of the page,
 * level with the line the change is on, hidden when that line is scrolled out of the view it is in.
 */
export function attachSuggestions(root: HTMLElement, options: AttachSuggestionsOptions): SuggestionsHandle {
  const doc = root.ownerDocument, win = doc.defaultView ?? (globalThis as unknown as Window), labels = resolveSuggestionLabels(options.labels);
  let destroyed = false, placements: readonly SuggestionPlacement[] = options.placements ?? [], entries: Entry[] = [], activeId: string | null = null;
  const identity = {}, groups = new Map<string, HTMLElement>();

  const wrapper = element(doc, 'div', undefined, 'super-editor se-portal se-sug-portal');
  const layer = element(doc, 'div', undefined, 'se-sug-layer');
  wrapper.append(layer);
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
  /** The words on the page: where core says they are when the page shows those words there, else found by the words and what is around them. */
  function locate(page: PageMap, blockId: string, words: string, at: { start: number; end: number } | undefined, before: string): Range | null {
    const index: TextIndex | null = page.index(blockId);
    const wanted = normalizeQuoteText(words);
    if (!index || !wanted) return null;
    if (at && index.text.slice(at.start, at.end) === wanted) return rangeOf(index, at.start, at.end);
    const found = findQuote(index.text, wanted, before);
    return found ? rangeOf(index, found.start, found.end) : null;
  }
  function gather(): void {
    const page = mapPage(root);
    entries = placements.filter(placement => placement.status === 'shown' && placement.blockId).map((placement): Entry => ({
      placement,
      deleted: placement.deleted ? locate(page, placement.blockId!, placement.deleted, placement.deletedAt, '') : null,
      inserted: placement.inserted ? locate(page, placement.blockId!, placement.inserted, placement.insertedAt, placement.deleted ?? '') : null,
    }));
  }
  function paint(): void {
    if (options.highlight === false) return;
    const set: Record<Kind, Range[]> = { del: [], ins: [], active: [] };
    for (const entry of entries) {
      for (const [kind, range] of [['del', entry.deleted], ['ins', entry.inserted]] as const) if (range) (entry.placement.id === activeId ? set.active : set[kind]).push(range);
    }
    published.set(identity, set); publish();
  }

  // ------------------------------------------------------------------------------------------------ the buttons
  const words = (placement: SuggestionPlacement): string => {
    const text = (placement.inserted || placement.deleted || '').trim();
    return text.length > 60 ? `${text.slice(0, 59)}…` : text;
  };
  function renderGroups(): void {
    const stale = new Set(groups.keys());
    for (const { placement } of entries) {
      const id = placement.id; stale.delete(id);
      let group = groups.get(id);
      if (!group) {
        group = element(doc, 'div', undefined, 'se-sug'); group.setAttribute('role', 'group'); group.dataset.suggestionId = id;
        const accept = element(doc, 'button', '✓', 'se-sug-button se-sug-accept'), reject = element(doc, 'button', '✗', 'se-sug-button se-sug-reject');
        accept.type = 'button'; reject.type = 'button';
        accept.addEventListener('click', () => options.onAccept(id)); reject.addEventListener('click', () => options.onReject(id));
        const on = (): void => { activeId = id; paint(); }, off = (): void => { if (activeId === id) { activeId = null; paint(); } };
        for (const node of [group]) { node.addEventListener('pointerenter', on); node.addEventListener('pointerleave', off); node.addEventListener('focusin', on); node.addEventListener('focusout', off); }
        group.append(accept, reject);
        groups.set(id, group); layer.append(group);
      }
      const text = words(placement), why = options.describe?.(id), busy = options.busy?.has(id) ?? false;
      group.setAttribute('aria-label', template(labels.group, { text }));
      const [accept, reject] = group.querySelectorAll<HTMLButtonElement>('button') as unknown as [HTMLButtonElement, HTMLButtonElement];
      accept.setAttribute('aria-label', template(labels.acceptChange, { text })); reject.setAttribute('aria-label', template(labels.rejectChange, { text }));
      accept.title = why ? `${labels.accept} — ${why}` : labels.accept; reject.title = why ? `${labels.reject} — ${why}` : labels.reject;
      accept.disabled = busy; reject.disabled = busy;
    }
    for (const id of stale) { groups.get(id)?.remove(); groups.delete(id); }
  }
  /** What clips the page: the scrolling boxes it sits in and the window. A change on a line scrolled out of them is not shown. */
  function visibleArea(): { top: number; bottom: number } {
    let top = 0, bottom = win.innerHeight;
    for (let node: HTMLElement | null = root; node; node = node.parentElement) {
      const overflow = win.getComputedStyle(node).overflowY;
      if (node !== root && (overflow === 'auto' || overflow === 'scroll' || overflow === 'hidden' || overflow === 'clip')) { const rect = node.getBoundingClientRect(); top = Math.max(top, rect.top); bottom = Math.min(bottom, rect.bottom); }
    }
    return { top, bottom };
  }
  function place(): void {
    if (!root.isConnected) return;
    const rootRect = root.getBoundingClientRect(), area = visibleArea(), width = 52, x = Math.max(4, Math.min(rootRect.right + 8, win.innerWidth - width - 4));
    const items = entries.flatMap(entry => {
      const range = entry.inserted ?? entry.deleted, group = groups.get(entry.placement.id), rects = range?.getClientRects?.();
      const rect = rects && rects.length ? rects[rects.length - 1]! : range?.getBoundingClientRect?.();
      return rect && group && (rect.width || rect.height) ? [{ group, top: rect.top + Math.max(0, (rect.height - 26) / 2) }] : [];
    }).sort((a, b) => a.top - b.top);
    let floor = -Infinity;
    const shown = new Set<HTMLElement>();
    for (const item of items) {
      const top = Math.max(item.top, floor);
      floor = top + 26 + 3;
      item.group.hidden = item.top + 26 < area.top || item.top > area.bottom;
      item.group.style.transform = `translate(${Math.round(x)}px, ${Math.round(top)}px)`;
      shown.add(item.group);
    }
    for (const group of groups.values()) if (!shown.has(group)) group.hidden = true;
  }

  // ------------------------------------------------------------------------------------------------ keeping up with the page
  let frame = 0, pending = false;
  const flush = (): void => {
    frame = 0;
    if (destroyed || !root.isConnected) return;
    if (pending) { pending = false; gather(); renderGroups(); paint(); }
    place();
  };
  const raf = (callback: () => void): number => (win.requestAnimationFrame ?? ((fn: FrameRequestCallback) => win.setTimeout(fn, 16)))(callback) as number;
  const schedule = (full: boolean): void => { if (full) pending = true; if (!frame) frame = raf(flush); };
  const observer = typeof MutationObserver === 'undefined' ? null : new MutationObserver(() => schedule(true));
  observer?.observe(root, { childList: true, subtree: true, characterData: true });
  const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => schedule(false));
  resize?.observe(root);
  const onMove = (): void => schedule(false);
  win.addEventListener('scroll', onMove, true); win.addEventListener('resize', onMove);

  function refresh(): void { pending = true; if (frame) { (win.cancelAnimationFrame ?? win.clearTimeout)(frame); frame = 0; } flush(); }
  refresh();
  return {
    set(next) { placements = next; refresh(); },
    refresh,
    destroy() {
      destroyed = true;
      observer?.disconnect(); resize?.disconnect(); stopTheme();
      win.removeEventListener('scroll', onMove, true); win.removeEventListener('resize', onMove);
      if (frame) (win.cancelAnimationFrame ?? win.clearTimeout)(frame);
      published.delete(identity); publish();
      wrapper.remove();
    },
  };
}
