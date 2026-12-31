// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
/**
 * A document that stays on the page while it changes. Blocks are kept by id and only the ones that changed are replaced, so an agent
 * editing one paragraph does not redraw the rest, card mounts keep running and a field someone is typing in keeps its caret.
 */
import { blockText, previewSuggestions } from '@supersolutions/super-editor-core';
import type { AnnotationBox, Block, FieldBox, ResearchDocument, SuggestionInput, SuggestionPlacement } from '@supersolutions/super-editor-core';
import { attachAnnotations, type AnnotationsHandle, type AttachAnnotationsOptions } from '../annotations/attach.js';
import { attachFields, type AttachFieldsOptions, type FieldsHandle } from '../fields/attach.js';
import { releaseCards, renderDefaultBlock } from '../render/blocks.js';
import { applyDocumentAttributes, blockContent, blockSources, blockWrapper, childSlot, diffMark, labelsSection, renderCitations } from '../render/document.js';
import { element, timeElement } from '../render/dom.js';
import { resolveLabels, template, type Labels } from '../render/labels.js';
import { citationsKey, dependsOnDocument, outlineKey, renderRoots } from '../render/models.js';
import type { RenderContext, RenderOptions } from '../render/types.js';
import { attachSuggestions, type AttachSuggestionsOptions, type SuggestionsHandle } from '../suggestions/attach.js';
import { documentSkeleton } from '../panels/empty.js';
import { h, slot } from './dom.js';

/** The `annotations` option: the box, and how the layer behaves (see `attachAnnotations`). */
export type AnnotationsConfig = Omit<AttachAnnotationsOptions, 'getDocument' | 'container'> & {
  /** Receives the layer's controls (open a thread, start a comment) once it is attached, and null when it is removed. */
  handleRef?: (handle: AnnotationsHandle | null) => void;
};
/** The `suggestions` option: the changes, and how the layer behaves (see `attachSuggestions`). */
export type SuggestionsConfig = Omit<AttachSuggestionsOptions, 'placements' | 'container'> & {
  /** The changes to show. Give a new array when one is accepted, rejected or added. */
  items: readonly SuggestionInput[];
  /** Told where each change ended up, including the ones that could not be shown and why (`status`). */
  onPlacements?: (placements: readonly SuggestionPlacement[]) => void;
};
/** The `fields` option: the box of fillable blanks, and how the layer behaves (see `attachFields`). */
export type FieldsConfig = Omit<AttachFieldsOptions, 'getDocument' | 'container'> & { handleRef?: (handle: FieldsHandle | null) => void };

export type DocumentViewOptions = RenderOptions & {
  /** Show a skeleton instead of the blocks. */
  loading?: boolean | undefined;
  /** The "nothing here yet" note of a document with no blocks. Default true. */
  emptyState?: boolean | undefined;
  /** Announce new revisions to screen readers. Default true. */
  announce?: boolean | undefined;
  /** Extra UI after each block (edit buttons, comment markers). A new function redraws every block. */
  renderBlockActions?: ((block: Block) => Node | null | undefined) | undefined;
  /** Who made the last change, for the announcement. */
  lastActor?: 'agent' | 'human' | 'system' | undefined;
  annotations?: AnnotationsConfig | undefined;
  suggestions?: SuggestionsConfig | undefined;
  fields?: FieldsConfig | undefined;
};

/** What the interactive editor puts in a block's place. `mount` runs once the node is on the page. */
export type BlockView = { node: HTMLElement; mount?(): void; refresh?(): void; destroy?(): void };
export type BlockOverride = (block: Block, context: RenderContext) => { key: string; create(): BlockView } | null;

type Entry = { wrapper: HTMLElement; view: BlockView; key: string; sources: HTMLElement | null; actions: Node | null; type: string };

export type DocumentView = { readonly node: HTMLElement; render(document: ResearchDocument): void; destroy(): void };

export function createDocumentView(dom: Document, current: () => DocumentViewOptions, override?: BlockOverride): DocumentView {
  const article = h(dom, 'article', { class: 'super-editor-document' });
  const header = slot(article);
  const tail = dom.createComment('');
  article.append(tail);
  const empty = slot(article), skeleton = slot(article), sources = slot(article);
  const announcer = h(dom, 'div', { class: 'se-sr', role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' });
  article.append(announcer);

  const entries = new Map<string, Entry>();
  let epoch = 0, epochFacts: unknown[] = [];
  let seen: { id: string; revision: number } | null = null;
  let latest: ResearchDocument;
  let annotations: { key: string; box: AnnotationBox; handle: AnnotationsHandle; config: AnnotationsConfig } | null = null;
  let fields: { key: string; box: FieldBox; handle: FieldsHandle; config: FieldsConfig } | null = null;
  let suggestions: { key: string; handle: SuggestionsHandle } | null = null;
  let placed: readonly SuggestionPlacement[] | null = null;
  let destroyed = false;

  const remove = (id: string, entry: Entry): void => {
    releaseCards(entry.wrapper);
    entry.view.destroy?.();
    entry.wrapper.remove();
    entries.delete(id);
  };

  /** Everything that changes how every block looks. */
  function epochFor(options: DocumentViewOptions, labels: Labels): number {
    const facts = [options.locale, options.timeZone, options.theme, options.chartActions, options.exportTheme, options.blockRenderers, options.chartRenderers, options.cardMounts, options.renderBlockActions,
      options.embedPolicy ? JSON.stringify(options.embedPolicy) : '', JSON.stringify(labels), !!options.onToggleTodo, !!options.onToggle];
    if (facts.length !== epochFacts.length || facts.some((fact, index) => !Object.is(fact, epochFacts[index]))) { epoch++; epochFacts = facts; }
    return epoch;
  }

  function renderBlocks(report: ResearchDocument, options: DocumentViewOptions, labels: Labels, suggested: Map<string, string>): void {
    const renderOptions: RenderOptions = {
      ...options, document: dom,
      // Read through `current()` so a host that passes a new callback does not need its blocks redrawn.
      onToggleTodo: options.onToggleTodo ? (block, index, checked) => current().onToggleTodo?.(block, index, checked) : undefined,
      onToggle: options.onToggle ? (block, open) => current().onToggle?.(block, open) : undefined,
    };
    const context: RenderContext = { document: dom, report, options: renderOptions, labels, renderDefaultBlock: (block) => renderDefaultBlock(block, context) };
    const marks = { added: new Set(options.diff?.added ?? []), changed: new Set(options.diff?.changed ?? []), moved: new Set(options.diff?.moved ?? []) };
    const { roots, children, orphans } = renderRoots(report);
    const facts = epochFor(options, labels);
    const citations = citationsKey(report), outline = outlineKey(report);
    const find = options.find, needle = find?.query ? (find.caseSensitive ? find.query : find.query.toLowerCase()) : '';
    const findKey = (block: Block): string => {
      if (!needle) return '';
      const text = blockText(block);
      return (find!.caseSensitive ? text : text.toLowerCase()).includes(needle) ? `${needle}|${find!.caseSensitive ? 1 : 0}|${find!.activeBlockId === block.id ? 1 : 0}` : '';
    };

    const order: Block[] = [], listed = new Set<string>();
    const walk = (block: Block): void => { if (listed.has(block.id)) return; listed.add(block.id); order.push(block); (children.get(block.id) ?? []).forEach(walk); };
    [...roots, ...orphans].forEach(walk);
    // Stale blocks go first, so that placing the rest never has to move a block around one that is leaving.
    for (const [id, entry] of [...entries]) if (!listed.has(id)) remove(id, entry);

    const mounts: BlockView[] = [], refreshes: BlockView[] = [];
    for (const block of order) {
      let entry = entries.get(block.id);
      const edit = override?.(block, context) ?? null;
      const dependency = dependsOnDocument(block);
      const key = edit ? `edit|${facts}|${edit.key}`
        : [block.version, block.updatedAt, facts, dependency === 'toc' ? outline : dependency === 'citations' ? citations : '', suggested.get(block.id) ?? '', findKey(block)].join('|');
      if (entry && entry.type !== block.content.type && (entry.type === 'section' || block.content.type === 'section')) { remove(block.id, entry); entry = undefined; }
      const redrawn = !entry || entry.key !== key;
      if (!entry || entry.key !== key) {
        const view = edit ? edit.create() : { node: blockContent(block, context) };
        if (entry) {
          releaseCards(entry.view.node);
          entry.view.destroy?.();
          // Blocks nested in the old content's slot are kept and placed again below.
          entry.view.node.replaceWith(view.node);
          entry.view = view; entry.key = key; entry.type = block.content.type;
        } else {
          const wrapper = blockWrapper(block, dom);
          wrapper.append(view.node);
          entry = { wrapper, view, key, sources: null, actions: null, type: block.content.type };
          entries.set(block.id, entry);
        }
        mounts.push(view);
      } else refreshes.push(entry.view);
      const { wrapper } = entry;
      wrapper.dataset.blockType = block.content.type;
      const mark = diffMark(block, marks);
      if (mark) wrapper.dataset.diff = mark; else delete wrapper.dataset.diff;
      if (labelsSection(block, entry.view.node)) wrapper.setAttribute('aria-labelledby', `${block.id}-title`); else wrapper.removeAttribute('aria-labelledby');
      const references = blockSources(block, report, dom, labels);
      if (references?.textContent !== entry.sources?.textContent) {
        entry.sources?.remove(); entry.sources = references;
        if (references) entry.view.node.after(references);
      } else if (entry.sources && entry.sources.previousSibling !== entry.view.node) entry.view.node.after(entry.sources);
      if (redrawn) {
        (entry.actions as ChildNode | null)?.remove();
        entry.actions = options.renderBlockActions?.(block) ?? null;
        if (entry.actions) (entry.sources ?? entry.view.node).after(entry.actions);
      }
    }

    const placeBlocks = (parent: Element, blocks: readonly Block[], end: Node | null): void => {
      let cursor: ChildNode | null = Array.from(parent.children).find((node) => node.classList.contains('se-block')) ?? end as ChildNode | null;
      for (const block of blocks) {
        const node = entries.get(block.id)!.wrapper;
        if (node === cursor) { cursor = node.nextSibling; continue; }
        parent.insertBefore(node, cursor);
      }
    };
    const placed = new Set<string>();
    const nest = (block: Block): void => {
      if (placed.has(block.id)) return;
      placed.add(block.id);
      const own = children.get(block.id) ?? [];
      if (!own.length) return;
      const entry = entries.get(block.id)!;
      placeBlocks(childSlot(entry.view.node) ?? entry.wrapper, own, null);
      own.forEach(nest);
    };
    placeBlocks(article, [...roots, ...orphans], tail);
    [...roots, ...orphans].forEach(nest);

    for (const view of mounts) view.mount?.();
    for (const view of refreshes) view.refresh?.();
  }

  function syncAttachments(report: ResearchDocument, options: DocumentViewOptions, placements: readonly SuggestionPlacement[]): void {
    const notes = options.annotations;
    const noteKey = notes ? JSON.stringify([notes.actor?.id, notes.canAdd, notes.dock, notes.highlight, notes.locale, notes.timeZone, notes.labels]) : '';
    if (annotations && (!notes || annotations.key !== noteKey || annotations.box !== notes.box)) { annotations.handle.destroy(); annotations.config.handleRef?.(null); annotations = null; }
    if (notes) {
      if (!annotations) {
        const handle = attachAnnotations(article, { ...notes, getDocument: () => latest });
        annotations = { key: noteKey, box: notes.box, handle, config: notes };
        notes.handleRef?.(handle);
      } else annotations.handle.refresh();
    }
    const blanks = options.fields;
    const blankKey = blanks ? JSON.stringify([blanks.actor?.id, blanks.readOnly, blanks.highlight, typeof blanks.dock === 'object' ? 'element' : blanks.dock, blanks.labels]) : '';
    if (fields && (!blanks || fields.key !== blankKey || fields.box !== blanks.box)) { fields.handle.destroy(); fields.config.handleRef?.(null); fields = null; }
    if (blanks) {
      if (!fields) {
        const handle = attachFields(article, { ...blanks, getDocument: () => latest, onWrite: (write) => current().fields?.onWrite?.(write), onError: (issues) => current().fields?.onError?.(issues) });
        fields = { key: blankKey, box: blanks.box, handle, config: blanks };
        blanks.handleRef?.(handle);
      } else fields.handle.refresh();
    }
    const changes = options.suggestions;
    const changeKey = changes ? JSON.stringify([changes.highlight, changes.labels]) : '';
    if (suggestions && (!changes || suggestions.key !== changeKey)) { suggestions.handle.destroy(); suggestions = null; placed = null; }
    if (changes) {
      if (!suggestions) {
        const handle = attachSuggestions(article, {
          placements: [], onAccept: (id) => current().suggestions?.onAccept(id), onReject: (id) => current().suggestions?.onReject(id),
          describe: (id) => current().suggestions?.describe?.(id), highlight: changes.highlight, ...(changes.labels ? { labels: changes.labels } : {}),
          get busy() { return current().suggestions?.busy; },
        });
        suggestions = { key: changeKey, handle };
      }
      suggestions.handle.set(placements);
      if (placed !== placements) { placed = placements; changes.onPlacements?.(placements); }
      suggestions.handle.refresh();
    }
  }

  let previewed: { document: ResearchDocument; items: readonly SuggestionInput[]; result: ReturnType<typeof previewSuggestions> } | null = null;
  const none: readonly SuggestionPlacement[] = [];

  return {
    node: article,
    render(input) {
      if (destroyed) return;
      const options = current(), labels = resolveLabels(options.labels);
      const items = options.suggestions?.items;
      if (items && (previewed?.document !== input || previewed.items !== items)) previewed = { document: input, items, result: previewSuggestions(input, items) };
      const preview = items ? previewed!.result : null;
      const report = preview?.document ?? input;
      latest = input;
      const suggested = new Map<string, string>();
      for (const placement of preview?.placements ?? []) if (placement.status === 'shown' && placement.blockId) suggested.set(placement.blockId, `${suggested.get(placement.blockId) ?? ''}${placement.id}:${placement.deleted}>${placement.inserted};`);

      article.className = `super-editor-document${options.className ? ` ${options.className}` : ''}`;
      for (const name of ['data-se-theme', 'data-se-density', 'data-large', 'aria-busy']) article.removeAttribute(name);
      applyDocumentAttributes(article, report, options);
      if (options.loading) article.setAttribute('aria-busy', 'true');
      const titleId = `${report.id}-title`, title = report.title || labels.document.untitled;
      article.setAttribute('aria-labelledby', titleId);
      header.set(options.showHeader === false
        ? { key: `sr|${titleId}|${title}`, create: () => h(dom, 'h1', { class: 'se-sr', id: titleId }, title) }
        : {
          key: `${titleId}|${title}|${report.revision}|${report.updatedAt}|${options.locale}|${options.timeZone}|${labels.document.updated}|${labels.document.revision}`,
          create: () => h(dom, 'header', { class: 'se-header' }, h(dom, 'h1', { id: titleId }, title),
            h(dom, 'p', { class: 'super-editor-metadata' }, `${template(labels.document.revision, { revision: report.revision })} · `, timeElement(dom, report.updatedAt, labels.document.updated, options.locale, options.timeZone))),
        });

      if (options.loading) {
        for (const [id, entry] of [...entries]) remove(id, entry);
      } else renderBlocks(report, options, labels, suggested);
      skeleton.set(options.loading ? { key: 'loading', create: () => documentSkeleton(dom, labels) } : null);
      empty.set(!options.loading && !report.blocks.length && options.emptyState !== false ? { key: labels.document.empty, create: () => element(dom, 'p', labels.document.empty, 'se-empty-note') } : null);
      sources.set(!options.loading && report.citations.length ? { key: JSON.stringify([report.citations, labels.document]), create: () => renderCitations(report, dom, labels)! } : null);

      if (options.announce !== false && seen && seen.id === report.id && seen.revision !== report.revision) {
        const actor = options.lastActor === 'agent' ? labels.document.actorAgent : options.lastActor === 'human' ? labels.document.actorHuman : options.lastActor === 'system' ? labels.document.actorSystem : null;
        announcer.textContent = actor ? template(labels.document.announceUpdatedBy, { revision: report.revision, actor }) : template(labels.document.announceUpdated, { revision: report.revision });
      }
      seen = { id: report.id, revision: report.revision };
      syncAttachments(report, options, preview?.placements ?? none);
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      annotations?.handle.destroy(); annotations?.config.handleRef?.(null);
      fields?.handle.destroy(); fields?.config.handleRef?.(null);
      suggestions?.handle.destroy();
      for (const [id, entry] of [...entries]) remove(id, entry);
      article.remove();
    },
  };
}

export type ReportViewHandle = { readonly element: HTMLElement; update(document: ResearchDocument, options?: DocumentViewOptions): void; destroy(): void };
/** A read-only document that updates in place. Call `update` with each new document (and new options, which replace the old ones). */
export function mountReportView(container: HTMLElement, document: ResearchDocument, options: DocumentViewOptions = {}): ReportViewHandle {
  let settings = options, report = document;
  const view = createDocumentView(options.document ?? container.ownerDocument, () => settings);
  container.append(view.node);
  view.render(report);
  return {
    element: view.node,
    update(next, nextOptions) { report = next; if (nextOptions) settings = nextOptions; view.render(report); },
    destroy: () => view.destroy(),
  };
}
