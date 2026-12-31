// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import { reviewProposal } from '@supersolutions/super-editor-core';
import type { ApplyResult, Editor, ProposalChange, ResearchDocument, Transaction } from '@supersolutions/super-editor-core';
import { h } from '../editor/dom.js';
import { releaseCards } from '../render/blocks.js';
import { renderDocument } from '../render/document.js';
import { resolveLabels, template, type PartialLabels } from '../render/labels.js';
import { diffMarks } from './models.js';
import { panel, type PanelHandle } from './panel.js';

export type ProposalReviewOptions = {
  /** The document the proposal would change (its current state). */
  document: ResearchDocument;
  /** The agent's transaction, as received (any value: a malformed one is reported, not thrown). */
  proposal: unknown;
  /** Accept applies the proposal through this editor, as the proposal's own actor. Without an editor only `onAccept` is called. */
  editor?: Editor | undefined;
  onAccept?: ((transaction: Transaction) => void) | undefined;
  onReject?: ((transaction: Transaction | null) => void) | undefined;
  /** The apply result when `editor` was used (to toast a conflict). */
  onResult?: ((result: ApplyResult) => void) | undefined;
  /** Offer "Show in document": the document as it would be, with changed blocks marked. */
  preview?: boolean | undefined;
  labels?: PartialLabels | undefined;
  className?: string | undefined;
};

const KINDS: readonly ProposalChange['kind'][] = ['added', 'changed', 'removed', 'moved'];

/**
 * Human review of an agent's proposed change: who proposed it, what it would add, change, remove or move, whether it can still be
 * applied, and Accept / Reject. Nothing is applied until Accept; a stale or invalid proposal cannot be accepted.
 */
export function mountProposalReview(host: HTMLElement, options: ProposalReviewOptions): PanelHandle<ProposalReviewOptions> {
  let showing = false, shown: HTMLElement | null = null, redrawSelf: () => void = () => undefined;
  const handle = panel(host, options, (current, dom) => {
    if (shown) { releaseCards(shown); shown = null; }
    const labels = resolveLabels(current.labels), text = labels.proposal;
    const className = `se-panel se-proposal${current.className ? ` ${current.className}` : ''}`;
    if (current.proposal === undefined || current.proposal === null) return h(dom, 'section', { class: className }, h(dom, 'p', { class: 'se-panel-empty' }, text.empty));
    const review = reviewProposal(current.document, current.proposal), tx = review.transaction, counts = review.citations;
    const accept = (): void => {
      if (review.status !== 'ready' || !tx) return;
      if (current.editor) {
        // Apply first: `onResult?.(apply())` would not apply at all without an `onResult`.
        const result = current.editor.apply(tx);
        current.onResult?.(result);
      }
      current.onAccept?.(tx);
    };
    const citationsChanged = counts.added.length || counts.changed.length || counts.removed.length;
    const marks = diffMarks(review.diff);
    if (current.preview && review.after && showing && review.status === 'ready') shown = h(dom, 'div', { class: 'se-proposal-preview' }, renderDocument(review.after, { document: dom, showHeader: false, chartActions: false, ...(marks ? { diff: marks } : {}), ...(current.labels ? { labels: current.labels } : {}) }));
    return h(dom, 'section', { class: className, 'aria-label': text.title, 'data-status': review.status },
      h(dom, 'h2', { class: 'se-panel-title' }, text.title),
      tx ? h(dom, 'p', { class: 'se-proposal-meta' }, h(dom, 'span', { class: 'se-badge', 'data-kind': tx.actor.kind }, template(text.proposedBy, { actor: tx.actor.id })), ' ', h(dom, 'span', {}, template(text.basedOn, { revision: tx.baseRevision }))) : null,
      h(dom, 'p', { class: 'se-proposal-status', role: 'status', 'data-status': review.status }, review.status === 'ready' ? text.ready : review.status === 'stale' ? text.stale : text.invalid),
      review.summary ? h(dom, 'p', { class: 'se-proposal-summary' }, review.summary) : null,
      review.status === 'stale' ? h(dom, 'p', { class: 'se-proposal-note' }, template(text.staleBody, { current: review.currentRevision, base: review.baseRevision ?? 0 })) : null,
      review.status !== 'ready' ? h(dom, 'ul', { class: 'se-proposal-issues' }, ...review.issues.map((issue) => h(dom, 'li', {}, issue.message, issue.hint ? h(dom, 'small', {}, ` ${issue.hint}`) : null))) : null,
      review.status === 'ready' && !review.changes.length && !review.title && !review.formatChanged && !citationsChanged ? h(dom, 'p', { class: 'se-panel-empty' }, text.noChanges) : null,
      review.status === 'ready' && review.title ? h(dom, 'div', { class: 'se-proposal-change', 'data-kind': 'changed' }, h(dom, 'strong', {}, text.titleChange), h(dom, 'del', {}, review.title.before), h(dom, 'ins', {}, review.title.after)) : null,
      review.status === 'ready' && review.formatChanged ? h(dom, 'p', { class: 'se-proposal-note' }, text.formatChange) : null,
      review.status === 'ready' && citationsChanged ? h(dom, 'p', { class: 'se-proposal-note' }, template(text.citationsChange, { added: counts.added.length, changed: counts.changed.length, removed: counts.removed.length })) : null,
      ...(review.status === 'ready' ? KINDS : []).map((kind) => {
        const list = review.changes.filter((change) => change.kind === kind);
        return list.length ? h(dom, 'div', { class: 'se-proposal-group' }, h(dom, 'h3', { class: 'se-panel-title' }, `${text[kind]} (${list.length})`),
          h(dom, 'ul', { class: 'se-proposal-list' }, ...list.map((change) => h(dom, 'li', { class: 'se-proposal-change', 'data-kind': change.kind },
            h(dom, 'span', { class: 'se-badge' }, change.type),
            change.before !== undefined && change.kind !== 'moved' ? h(dom, 'del', { title: text.before }, change.before || text.unchangedText) : null,
            change.after !== undefined && change.kind !== 'removed' ? h(dom, 'ins', { title: text.after }, change.after || text.unchangedText) : null)))) : null;
      }),
      review.status === 'ready' && current.preview && review.after ? h(dom, 'button', { type: 'button', class: 'se-link-button', 'data-se-key': 'preview', 'aria-expanded': String(showing), onclick: () => { showing = !showing; redrawSelf(); } }, showing ? text.hidePreview : text.showPreview) : null,
      shown,
      h(dom, 'div', { class: 'se-proposal-actions' },
        h(dom, 'button', { type: 'button', class: 'se-button', 'data-primary': true, title: text.acceptHint, disabled: review.status !== 'ready', onclick: accept }, text.accept),
        h(dom, 'button', { type: 'button', class: 'se-button', onclick: () => current.onReject?.(tx) }, text.reject)));
  }, (_current, render) => { redrawSelf = render; });
  return { ...handle, destroy() { if (shown) releaseCards(shown); shown = null; handle.destroy(); } };
}
