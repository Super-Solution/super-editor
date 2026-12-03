// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import { ANNOTATION_LIMITS, locateAnnotation, type Actor, type AnnotationBox, type AnnotationPartInput, type AnnotationRecord, type LocatedPart, type ResearchDocument } from '@supersolutions/super-editor-core';
import { watchTheme } from '../charts/live.js';
import { element } from '../render/dom.js';
import { template } from '../render/labels.js';
import { mapPage, partsFromRange, placeAt, placeOnPage, type PageMap } from './anchors.js';
import { resolveAnnotationLabels, type AnnotationLabels } from './labels.js';
import { blockOf } from './text-index.js';

export type AttachAnnotationsOptions = {
  box: AnnotationBox;
  /** The document as it is now: an editor's `getSnapshot`, or the last one a view was given. */
  getDocument(): ResearchDocument;
  /** Who comments through this surface. Default `{ id: 'local-human', kind: 'human' }`; the kind is always `human`. */
  actor?: { id: string };
  labels?: Partial<AnnotationLabels>;
  /** Offer the ways to start an annotation: the "Comment" bubble on a selection and comment mode. Threads can still be read and answered. Default true. */
  canAdd?: boolean;
  /** Show the dock (count, list, comment mode) at the bottom right of the window. Default true. */
  dock?: boolean;
  /** Paint the commented words (the CSS Custom Highlight API; browsers without it show the pins only). Default true. */
  highlight?: boolean;
  /** Where the floating layer is added. Default the page's `<body>`, so nothing in the host's layout can clip it. */
  container?: HTMLElement;
  locale?: string;
  timeZone?: string;
  /** What to call an author. Default their `id`. */
  authorName?: (actor: Actor) => string;
  /** Called after a person added an annotation. */
  onAdd?: (annotation: AnnotationRecord) => void;
};
export type AnnotationsHandle = {
  /** Read the box and the page again. The layer does this itself on every change; call it after something it cannot see. */
  refresh(): void;
  /** Open an annotation's thread and bring its place into view. */
  open(id: string): void;
  close(): void;
  /** Start a comment on these places (a quote needs the block's words). Without places, on the current selection. */
  startComment(parts?: readonly AnnotationPartInput[]): boolean;
  setCommentMode(on: boolean): void;
  readonly commentMode: boolean;
  destroy(): void;
};

type Entry = { record: AnnotationRecord; located: LocatedPart[]; ranges: Range[]; elements: HTMLElement[]; element: HTMLElement | null };
type Draft = { parts: AnnotationPartInput[]; text: string; range: Range | null; at: { x: number; y: number } | null };

// ---------------------------------------------------------------------------------------------------- highlights
// One registry name per kind of highlight, shared by every attached layer on the page: each layer publishes its ranges and the
// highlight is rebuilt from all of them, so two documents on one page do not erase each other's.
type HighlightApi = { set(name: string, highlight: unknown): void; delete(name: string): void };
const highlightApi = (): HighlightApi | null => (globalThis as { CSS?: { highlights?: HighlightApi } }).CSS?.highlights ?? null;
const HighlightCtor = (): (new (...ranges: Range[]) => { priority: number }) | null => (globalThis as { Highlight?: new (...ranges: Range[]) => { priority: number } }).Highlight ?? null;
const KINDS = ['human', 'agent', 'active', 'draft'] as const;
type Kind = (typeof KINDS)[number];
const published = new Map<object, Record<Kind, Range[]>>();
function publish(): void {
  const registry = highlightApi(), Ctor = HighlightCtor();
  if (!registry || !Ctor) return;
  KINDS.forEach((kind, priority) => {
    const ranges = [...published.values()].flatMap(entry => entry[kind]);
    if (!ranges.length) { registry.delete(`se-annotation-${kind}`); return; }
    const highlight = new Ctor(...ranges); highlight.priority = priority;
    registry.set(`se-annotation-${kind}`, highlight);
  });
}

const PIN = 24, GAP = 4;

/**
 * Puts annotations on a rendered document: the commented words painted in the page, a pin in the margin for each annotation, a thread to
 * read, answer and resolve, a "Comment" button beside a text selection, and a comment mode (click a word or block to comment on it).
 * It reads and writes only the `AnnotationBox`; it never changes the document or its DOM, so what a person sees and what is exported
 * stay the document. Works over `renderDocument`, `mountEditor`, the React `ReportView` and `ReportEditor`: it finds blocks by their
 * `data-block-id` and follows the page through a `MutationObserver`.
 */
export function attachAnnotations(root: HTMLElement, options: AttachAnnotationsOptions): AnnotationsHandle {
  const doc = root.ownerDocument, win = doc.defaultView ?? (globalThis as unknown as Window);
  const box = options.box, labels = resolveAnnotationLabels(options.labels), me: Actor = { id: options.actor?.id ?? 'local-human', kind: 'human' };
  const canAdd = options.canAdd !== false, name = (actor: Actor): string => options.authorName?.(actor) ?? actor.id;
  const when = (at: string): string => {
    // People read these, so always formatted (the document's own timestamps stay ISO unless asked): the page's language, medium date, short time.
    try { return new Intl.DateTimeFormat(options.locale, { dateStyle: 'medium', timeStyle: 'short', ...(options.timeZone ? { timeZone: options.timeZone } : {}) }).format(new Date(at)); } catch { return at; }
  };
  let destroyed = false, showResolved = false, listOpen = false, mode = false;
  let openId: string | null = null, draft: Draft | null = null, entries: Entry[] = [], page: PageMap | null = null, failure = '';
  const drafts = new Map<string, string>();
  const identity = {};

  // ------------------------------------------------------------------------------------------------ the layer
  const wrapper = element(doc, 'div', undefined, 'super-editor se-portal se-ann-portal');
  const layer = element(doc, 'div', undefined, 'se-ann-layer');
  const pins = element(doc, 'div', undefined, 'se-ann-pins'), popover = element(doc, 'div', undefined, 'se-ann-pop');
  popover.hidden = true; popover.setAttribute('aria-label', labels.thread);
  const bubble = element(doc, 'div', undefined, 'se-ann-bubble'); bubble.hidden = true; bubble.setAttribute('role', 'toolbar'); bubble.setAttribute('aria-label', labels.comment);
  const dock = element(doc, 'div', undefined, 'se-ann-dock'); dock.setAttribute('role', 'complementary'); dock.setAttribute('aria-label', labels.list);
  layer.append(pins, bubble, popover);
  if (options.dock !== false) layer.append(dock);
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
  const visible = (record: AnnotationRecord): boolean => record.status === 'open' || showResolved || record.id === openId;
  function gather(): void {
    const document = options.getDocument();
    page = mapPage(root);
    entries = box.list().filter(visible).map((record): Entry => {
      const located = locateAnnotation(document, record), ranges: Range[] = [], elements: HTMLElement[] = [];
      for (const part of located) {
        const place = placeOnPage(page!, part);
        if (place.range) ranges.push(place.range);
        if (place.element) elements.push(place.element);
      }
      return { record, located, ranges, elements, element: elements[0] ?? null };
    });
  }
  function paint(): void {
    if (options.highlight === false) return;
    const set: Record<Kind, Range[]> = { human: [], agent: [], active: [], draft: draft?.range ? [draft.range] : [] };
    for (const entry of entries) {
      if (entry.record.status === 'resolved' && entry.record.id !== openId) continue;
      (entry.record.id === openId ? set.active : entry.record.author.kind === 'human' ? set.human : set.agent).push(...entry.ranges);
    }
    published.set(identity, set); publish();
  }
  const firstRect = (entry: Entry): DOMRect | null => {
    const range = entry.ranges[0];
    if (range) { const rect = range.getClientRects()[0] ?? range.getBoundingClientRect(); if (rect && (rect.width || rect.height)) return rect; }
    return entry.element?.getBoundingClientRect() ?? null;
  };

  // ------------------------------------------------------------------------------------------------ pins
  const pinFor = new Map<string, HTMLButtonElement>();
  function renderPins(): void {
    const stale = new Set(pinFor.keys());
    for (const entry of entries) {
      const id = entry.record.id;
      stale.delete(id);
      let pin = pinFor.get(id);
      if (!pin) { pin = element(doc, 'button', undefined, 'se-ann-pin'); pin.type = 'button'; pin.addEventListener('click', () => (openId === id ? close() : open(id))); pinFor.set(id, pin); pins.append(pin); }
      const { record } = entry, count = 1 + record.replies.length, resolved = record.status === 'resolved';
      pin.textContent = String(count);
      pin.dataset.kind = record.author.kind; pin.dataset.state = resolved ? 'resolved' : 'open'; pin.dataset.place = entry.located.some(part => part.state === 'orphaned') ? 'orphaned' : entry.located.some(part => part.state === 'edited') ? 'edited' : 'ok';
      pin.setAttribute('aria-label', template(resolved ? labels.pinResolved : labels.pin, { author: name(record.author), text: record.body.slice(0, 80) }));
      pin.setAttribute('aria-expanded', String(openId === id));
      pin.dataset.annotationId = id; pin.dataset.active = openId === id ? 'true' : 'false';
    }
    for (const id of stale) { pinFor.get(id)?.remove(); pinFor.delete(id); }
  }
  function placePins(): void {
    if (!root.isConnected) return;
    const rootRect = root.getBoundingClientRect(), x = Math.max(4, Math.min(rootRect.right + 8, win.innerWidth - PIN - 4));
    const items = entries.flatMap(entry => { const rect = firstRect(entry), pin = pinFor.get(entry.record.id); return rect && pin ? [{ pin, top: rect.top + Math.max(0, (Math.min(rect.height, 28) - PIN) / 2), entry }] : []; }).sort((a, b) => a.top - b.top);
    let floor = -Infinity;
    for (const item of items) {
      const top = Math.max(item.top, floor);
      floor = top + PIN + GAP;
      item.pin.hidden = top < -PIN || top > win.innerHeight;
      item.pin.style.transform = `translate(${Math.round(x)}px, ${Math.round(top)}px)`;
    }
    for (const entry of entries) if (!items.some(item => item.entry === entry)) { const pin = pinFor.get(entry.record.id); if (pin) pin.hidden = true; }
    placePopover();
  }

  // ------------------------------------------------------------------------------------------------ the popover
  const button = (text: string, onClick: () => void, className = 'se-ann-button'): HTMLButtonElement => { const node = element(doc, 'button', text, className); node.type = 'button'; node.addEventListener('click', onClick); return node; };
  const badge = (actor: Actor): HTMLElement => element(doc, 'span', actor.kind === 'agent' ? labels.agent : actor.kind === 'human' && actor.id === me.id ? labels.you : actor.kind === 'human' ? labels.person : actor.id, 'se-ann-badge');
  const message = (actor: Actor, at: string, text: string): HTMLElement => {
    const row = element(doc, 'div', undefined, 'se-ann-message'); row.dataset.kind = actor.kind;
    const head = element(doc, 'div', undefined, 'se-ann-head');
    head.append(element(doc, 'strong', name(actor)), badge(actor), element(doc, 'time', when(at), 'se-ann-time'));
    row.append(head, element(doc, 'p', text, 'se-ann-text'));
    return row;
  };
  function note(text: string, className = 'se-ann-note'): HTMLElement { return element(doc, 'p', text, className); }
  function textarea(placeholder: string, value: string, label: string): HTMLTextAreaElement {
    const node = element(doc, 'textarea', undefined, 'se-ann-input'); node.rows = 3; node.placeholder = placeholder; node.value = value; node.setAttribute('aria-label', label); node.maxLength = ANNOTATION_LIMITS.body;
    return node;
  }
  const fieldKey = (id: string): string => `reply:${id}`;

  function renderThread(entry: Entry): void {
    const { record } = entry, hadFocus = popover.contains(doc.activeElement) && (doc.activeElement as HTMLElement | null)?.tagName === 'TEXTAREA';
    const nodes: Node[] = [];
    const first = entry.located[0], quote = record.parts.map(part => part.quote).filter(Boolean).join(' … ');
    if (quote) { const blockquote = element(doc, 'blockquote', quote.length > 160 ? `${quote.slice(0, 159)}…` : quote, 'se-ann-quote'); blockquote.title = labels.quoteLabel; nodes.push(blockquote); }
    else if (first?.blockId) nodes.push(note(template(labels.onBlock, { block: blockLabel(first.blockId) }), 'se-ann-note se-ann-where'));
    if (entry.located.some(part => part.state === 'orphaned')) nodes.push(note(labels.orphaned, 'se-ann-note se-ann-warn'));
    else if (entry.located.some(part => part.state === 'edited')) nodes.push(note(labels.edited, 'se-ann-note se-ann-warn'));
    else if (entry.located.some(part => part.state === 'moved')) nodes.push(note(labels.moved));
    nodes.push(message(record.author, record.createdAt, record.body));
    for (const reply of record.replies) nodes.push(message(reply.author, reply.createdAt, reply.text));
    if (record.status === 'resolved' && record.resolved) nodes.push(note(`${labels.resolved} · ${name(record.resolved.by)} · ${when(record.resolved.at)}`, 'se-ann-note se-ann-resolved'));
    if (record.author.kind === 'human') {
      const label = element(doc, 'label', undefined, 'se-ann-check'), box_ = element(doc, 'input'); box_.type = 'checkbox'; box_.checked = record.queued && record.sentAt === undefined;
      box_.addEventListener('change', () => { box.setQueued(record.id, box_.checked); });
      label.append(box_, doc.createTextNode(` ${labels.sendWithNext}`));
      if (record.sentAt) label.append(element(doc, 'small', ` · ${labels.sentWithMessage}`));
      nodes.push(label);
    }
    const reply = textarea(labels.replyPlaceholder, drafts.get(fieldKey(record.id)) ?? '', labels.reply);
    reply.addEventListener('input', () => { drafts.set(fieldKey(record.id), reply.value); send.disabled = !reply.value.trim(); });
    const send = button(labels.reply, () => { void submitReply(record.id, reply.value); }, 'se-ann-button se-ann-primary'); send.disabled = !reply.value.trim();
    reply.addEventListener('keydown', event => { if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && reply.value.trim()) { event.preventDefault(); void submitReply(record.id, reply.value); } });
    const actions = element(doc, 'div', undefined, 'se-ann-actions');
    actions.append(send, button(record.status === 'open' ? labels.resolve : labels.reopen, () => { report(box.setResolved(record.id, me, record.status === 'open')); if (record.status === 'open') close(); }));
    actions.append(button(labels.delete, () => { report(box.remove(record.id, me)); close(); }, 'se-ann-button se-ann-danger'));
    nodes.push(reply, actions);
    if (failure) nodes.push(note(failure, 'se-ann-note se-ann-error'));
    popover.replaceChildren(closeButton(), ...nodes);
    if (hadFocus) reply.focus({ preventScroll: true });
  }
  function closeButton(): HTMLElement { const node = button('×', () => close(), 'se-ann-close'); node.setAttribute('aria-label', labels.close); return node; }
  const blockLabel = (id: string): string => { const text = page?.index(id)?.text.trim() ?? ''; return text ? (text.length > 40 ? `${text.slice(0, 39)}…` : text) : id; };
  function report<T>(result: { ok: true; value: T } | { ok: false; issues: { message: string }[] }): boolean {
    failure = result.ok ? '' : template(labels.failed, { reason: result.issues[0]?.message ?? '' });
    if (!result.ok) renderPopover();
    return result.ok;
  }
  async function submitReply(id: string, text: string): Promise<void> {
    if (!text.trim()) return;
    if (report(box.reply(id, me, text))) { drafts.delete(fieldKey(id)); failure = ''; }
  }

  function renderComposer(current: Draft): void {
    const nodes: Node[] = [];
    const quote = current.text;
    if (quote) nodes.push(element(doc, 'blockquote', quote.length > 160 ? `${quote.slice(0, 159)}…` : quote, 'se-ann-quote'));
    const input = textarea(labels.commentPlaceholder, drafts.get('new') ?? '', labels.comment);
    const add = button(labels.add, () => submitNew(input.value), 'se-ann-button se-ann-primary'); add.disabled = !input.value.trim();
    input.addEventListener('input', () => { drafts.set('new', input.value); add.disabled = !input.value.trim(); });
    input.addEventListener('keydown', event => { if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && input.value.trim()) { event.preventDefault(); submitNew(input.value); } });
    const actions = element(doc, 'div', undefined, 'se-ann-actions'); actions.append(add, button(labels.cancel, () => close()));
    nodes.push(input, actions);
    if (failure) nodes.push(note(failure, 'se-ann-note se-ann-error'));
    popover.replaceChildren(closeButton(), ...nodes);
    popover.setAttribute('aria-label', labels.commentOn);
    queueMicrotask(() => input.focus({ preventScroll: true }));
  }
  function submitNew(text: string): void {
    if (!draft || !text.trim()) return;
    const document = options.getDocument();
    let result = box.add(document, { parts: draft.parts, body: text, author: me });
    // A quote the page shows but the document's text does not have (a renderer that adds words) cannot be anchored by words:
    // the comment goes on the block instead of being lost.
    if (!result.ok && result.issues.some(issue => issue.path?.endsWith('.quote'))) result = box.add(document, { parts: draft.parts.map(part => ({ blockId: part.blockId })), body: text, author: me });
    if (!result.ok) { failure = template(labels.failed, { reason: result.issues[0]?.message ?? '' }); renderPopover(); return; }
    drafts.delete('new'); failure = ''; draft = null;
    openId = result.value.id; mode = false; syncMode();
    options.onAdd?.(result.value);
    refresh();
  }
  function renderPopover(): void {
    if (draft) { popover.hidden = false; popover.setAttribute('role', 'dialog'); renderComposer(draft); placePopover(); return; }
    const entry = openId ? entries.find(item => item.record.id === openId) : undefined;
    if (!entry) { popover.hidden = true; popover.removeAttribute('role'); popover.replaceChildren(); return; }
    popover.hidden = false; popover.setAttribute('role', 'dialog'); popover.setAttribute('aria-label', labels.thread); renderThread(entry); placePopover();
  }
  function placePopover(): void {
    if (popover.hidden) return;
    const width = Math.min(340, win.innerWidth - 16);
    let anchor: { left: number; top: number; bottom: number } | null = null;
    if (draft) {
      const rect = draft.range?.getBoundingClientRect();
      anchor = rect && (rect.width || rect.height) ? rect : draft.at ? { left: draft.at.x, top: draft.at.y, bottom: draft.at.y + 18 } : null;
    } else {
      const pin = openId ? pinFor.get(openId) : undefined, rect = pin && !pin.hidden ? pin.getBoundingClientRect() : null;
      anchor = rect ? { left: rect.right - width, top: rect.top, bottom: rect.bottom } : null;
    }
    if (!anchor) return;
    popover.style.width = `${width}px`;
    const height = popover.offsetHeight || 200;
    const left = Math.max(8, Math.min(anchor.left, win.innerWidth - width - 8));
    const below = anchor.bottom + 8 + height <= win.innerHeight - 8, top = below ? anchor.bottom + 8 : Math.max(8, anchor.top - height - 8);
    popover.style.transform = `translate(${Math.round(left)}px, ${Math.round(Math.min(top, win.innerHeight - 40))}px)`;
  }

  // ------------------------------------------------------------------------------------------------ the dock
  function renderDock(): void {
    if (options.dock === false) return;
    const openCount = box.list({ status: 'open' }).length;
    const count = button('', () => { listOpen = !listOpen; renderDock(); }, 'se-ann-dock-button');
    count.append(element(doc, 'span', openCount === 1 ? labels.annotationsOne : template(labels.annotations, { count: openCount })));
    count.setAttribute('aria-expanded', String(listOpen)); count.setAttribute('aria-haspopup', 'true');
    const nodes: Node[] = [count];
    if (canAdd) {
      const toggle = button(labels.commentMode, () => setCommentMode(!mode), 'se-ann-dock-button'); toggle.setAttribute('aria-pressed', String(mode)); toggle.title = labels.commentModeHint;
      nodes.push(toggle);
    }
    if (listOpen) {
      const list = element(doc, 'div', undefined, 'se-ann-list'); list.setAttribute('role', 'list'); list.setAttribute('aria-label', labels.list);
      const all = box.list().filter(record => record.status === 'open' || showResolved);
      if (!all.length) list.append(note(labels.noAnnotations, 'se-ann-note'));
      for (const record of all) {
        const row = button('', () => { listOpen = false; open(record.id); renderDock(); }, 'se-ann-row'); row.setAttribute('role', 'listitem'); row.dataset.state = record.status;
        row.append(element(doc, 'strong', name(record.author)), element(doc, 'span', record.body.length > 90 ? `${record.body.slice(0, 89)}…` : record.body));
        list.append(row);
      }
      const resolvedCount = box.list({ status: 'resolved' }).length;
      if (resolvedCount) list.append(button(showResolved ? labels.hideResolved : `${labels.showResolved} (${resolvedCount})`, () => { showResolved = !showResolved; refresh(); renderDock(); }, 'se-ann-button se-ann-link'));
      nodes.unshift(list);
    }
    dock.replaceChildren(...nodes);
  }

  // ------------------------------------------------------------------------------------------------ actions
  function open(id: string): void {
    if (!box.get(id)) return;
    draft = null; failure = ''; openId = id;
    gather(); renderPins(); paint(); renderPopover(); placePins();
    const entry = entries.find(item => item.record.id === id);
    entry?.element?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
    pinFor.get(id)?.focus({ preventScroll: true });
  }
  function close(): void {
    const had = openId ?? (draft ? 'new' : null);
    const pin = openId ? pinFor.get(openId) : undefined;
    openId = null; draft = null; failure = '';
    popover.hidden = true; popover.removeAttribute('role'); popover.replaceChildren();
    if (!root.isConnected) return;
    gather(); renderPins(); paint(); placePins();
    if (had && pin?.isConnected && !pin.hidden && popover.contains(doc.activeElement) === false && doc.activeElement === doc.body) pin.focus({ preventScroll: true });
  }
  function beginDraft(parts: AnnotationPartInput[], text: string, range: Range | null, at: { x: number; y: number } | null): void {
    openId = null; failure = ''; draft = { parts, text, range: range ? range.cloneRange() : null, at };
    hideBubble(); gather(); renderPins(); paint(); renderPopover(); placePins();
  }
  function startComment(parts?: readonly AnnotationPartInput[]): boolean {
    if (!canAdd) return false;
    if (parts?.length) { beginDraft([...parts], parts.map(part => part.quote ?? '').filter(Boolean).join(' … '), null, null); return true; }
    const selection = win.getSelection?.();
    if (!selection || selection.isCollapsed || selection.rangeCount === 0) return false;
    const range = selection.getRangeAt(0);
    if (!root.contains(range.commonAncestorContainer)) return false;
    const result = partsFromRange(root, range);
    if (!result.ok) { failure = result.reason === 'too-many' ? labels.tooMany : ''; return false; }
    beginDraft(result.parts, result.text, range, null);
    return true;
  }
  function syncMode(): void { if (mode) root.dataset.seAnnotating = ''; else delete root.dataset.seAnnotating; renderDock(); }
  function setCommentMode(on: boolean): void {
    if (!canAdd || mode === on) return;
    mode = on; syncMode();
    if (on) { win.getSelection?.()?.removeAllRanges(); hideBubble(); }
  }

  // ------------------------------------------------------------------------------------------------ the selection bubble
  function hideBubble(): void { bubble.hidden = true; }
  function updateBubble(): void {
    if (!canAdd || destroyed || draft) return hideBubble();
    const selection = win.getSelection?.();
    if (!selection || selection.isCollapsed || selection.rangeCount === 0) return hideBubble();
    const range = selection.getRangeAt(0), start = range.startContainer instanceof Element ? range.startContainer : range.startContainer.parentElement;
    if (!root.contains(range.commonAncestorContainer) || start?.closest('textarea, input, [data-se-annotation-ignore], .se-ann-layer')) return hideBubble();
    if (!blockOf(range.startContainer) && !blockOf(range.endContainer) && !range.commonAncestorContainer.parentElement?.querySelector('[data-block-id]')) return hideBubble();
    const result = partsFromRange(root, range);
    if (!result.ok) return hideBubble();
    const rects = range.getClientRects(), last = rects[rects.length - 1] ?? range.getBoundingClientRect();
    if (!last || (!last.width && !last.height)) return hideBubble();
    if (!bubble.firstChild) {
      const ask = button(labels.comment, () => { startComment(); }, 'se-ann-bubble-button'); ask.title = labels.commentOnSelection; ask.setAttribute('aria-label', labels.commentOnSelection);
      // Pressing the button must not move or clear the selection it is about.
      ask.addEventListener('mousedown', event => event.preventDefault()); ask.addEventListener('pointerdown', event => event.preventDefault());
      bubble.append(ask);
    }
    bubble.hidden = false;
    const left = Math.max(8, Math.min(last.right - 20, win.innerWidth - 120)), coarse = typeof win.matchMedia === 'function' && win.matchMedia('(pointer: coarse)').matches;
    bubble.style.transform = `translate(${Math.round(left)}px, ${Math.round(last.bottom + (coarse ? 22 : 8))}px)`;
  }

  // ------------------------------------------------------------------------------------------------ events
  let frame = 0, pendingRefresh = false;
  const flush = (): void => {
    frame = 0;
    if (destroyed) return;
    if (!root.isConnected) return;
    if (pendingRefresh) { pendingRefresh = false; gather(); renderPins(); paint(); renderPopover(); renderDock(); }
    placePins();
  };
  const schedule = (full: boolean): void => {
    if (full) pendingRefresh = true;
    if (!frame) frame = (win.requestAnimationFrame ?? ((callback: FrameRequestCallback) => win.setTimeout(callback, 16)))(flush) as number;
  };
  function refresh(): void { pendingRefresh = true; if (frame) { (win.cancelAnimationFrame ?? win.clearTimeout)(frame); frame = 0; } flush(); }

  const unsubscribe = box.subscribe(() => schedule(true));
  const observer = typeof MutationObserver === 'undefined' ? null : new MutationObserver(() => schedule(true));
  observer?.observe(root, { childList: true, subtree: true, characterData: true });
  const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => schedule(false));
  resize?.observe(root);
  const onMove = (): void => { schedule(false); if (!bubble.hidden) updateBubble(); };
  win.addEventListener('scroll', onMove, true); win.addEventListener('resize', onMove);
  let selectionFrame = 0, pointerDown = false;
  const onSelection = (): void => {
    if (pointerDown) return;
    (win.cancelAnimationFrame ?? win.clearTimeout)(selectionFrame);
    selectionFrame = (win.requestAnimationFrame ?? ((callback: FrameRequestCallback) => win.setTimeout(callback, 16)))(() => updateBubble()) as number;
  };
  doc.addEventListener('selectionchange', onSelection);
  const onPointerDown = (event: PointerEvent): void => {
    const target = event.target as Node | null;
    if (target && layer.contains(target)) return;
    pointerDown = true; hideBubble();
    if (openId && !draft) close();
  };
  const onPointerUp = (): void => { if (!pointerDown) return; pointerDown = false; setTimeout(() => updateBubble(), 0); };
  doc.addEventListener('pointerdown', onPointerDown, true); doc.addEventListener('pointerup', onPointerUp, true); doc.addEventListener('pointercancel', onPointerUp, true);
  const onKey = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') {
      if (openId || draft) { event.preventDefault(); close(); }
      else if (mode) { event.preventDefault(); setCommentMode(false); }
      else if (!bubble.hidden) hideBubble();
    } else if (event.altKey && event.key.toLowerCase() === 'm' && !bubble.hidden) { event.preventDefault(); startComment(); }
  };
  doc.addEventListener('keydown', onKey);
  // Comment mode: a click means "comment here", so the document underneath (an editor placing its caret) must not also get it.
  const swallow = (event: Event): void => { if (!mode) return; if ((event.target as Element | null)?.closest('.se-ann-layer')) return; event.preventDefault(); event.stopPropagation(); };
  const onClick = (event: MouseEvent): void => {
    if (!mode) return;
    swallow(event);
    const place = placeAt(root, doc, event.clientX, event.clientY, event.target, options.locale);
    if (!place) return;
    beginDraft(place.parts, place.text, null, { x: event.clientX, y: event.clientY });
    mode = false; syncMode();
  };
  for (const type of ['pointerdown', 'mousedown', 'mouseup', 'dblclick', 'touchstart'] as const) root.addEventListener(type, swallow, true);
  root.addEventListener('click', onClick, true);

  refresh();
  return {
    refresh, open, close, startComment, setCommentMode,
    get commentMode() { return mode; },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      unsubscribe(); observer?.disconnect(); resize?.disconnect(); stopTheme();
      win.removeEventListener('scroll', onMove, true); win.removeEventListener('resize', onMove);
      doc.removeEventListener('selectionchange', onSelection); doc.removeEventListener('pointerdown', onPointerDown, true); doc.removeEventListener('pointerup', onPointerUp, true); doc.removeEventListener('pointercancel', onPointerUp, true); doc.removeEventListener('keydown', onKey);
      for (const type of ['pointerdown', 'mousedown', 'mouseup', 'dblclick', 'touchstart'] as const) root.removeEventListener(type, swallow, true);
      root.removeEventListener('click', onClick, true);
      if (frame) (win.cancelAnimationFrame ?? win.clearTimeout)(frame);
      delete root.dataset.seAnnotating;
      published.delete(identity); publish();
      wrapper.remove();
    },
  };
}
