// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import { h } from '../editor/dom.js';
import { resolveLabels, type Labels, type PartialLabels } from '../render/labels.js';
import { panel, type PanelHandle } from './panel.js';

export type SkeletonOptions = {
  /** `text` draws that many lines; `block` one rectangle; `circle` a round avatar. */
  shape?: 'text' | 'block' | 'circle';
  lines?: number;
  width?: string;
  height?: string;
  className?: string;
};
/** A shimmering placeholder. Purely visual: wrap groups in `role="status"` (see `documentSkeleton`). */
export function skeleton(dom: Document, { shape = 'text', lines = 1, width, height, className }: SkeletonOptions = {}): HTMLElement {
  if (shape === 'text' && lines > 1) {
    return h(dom, 'span', { class: `se-skeleton-lines${className ? ` ${className}` : ''}`, 'aria-hidden': 'true' },
      ...Array.from({ length: lines }, (_, index) => h(dom, 'span', { class: 'se-skeleton', 'data-shape': 'text', style: { width: index === lines - 1 ? '62%' : width ?? '100%' } })));
  }
  return h(dom, 'span', { class: `se-skeleton${className ? ` ${className}` : ''}`, 'data-shape': shape, 'aria-hidden': 'true', style: { width, height } });
}
/** A document-shaped loading placeholder: title, paragraphs and a chart. Announces "Loading" once to assistive tech. */
export function documentSkeleton(dom: Document, labels: Labels, blocks = 3): HTMLElement {
  return h(dom, 'div', { class: 'se-skeleton-document', role: 'status', 'aria-live': 'polite', 'aria-busy': 'true' },
    h(dom, 'span', { class: 'se-sr' }, labels.skeleton.loading),
    skeleton(dom, { shape: 'block', width: '55%', height: '2rem' }),
    ...Array.from({ length: blocks }, (_, index) => skeleton(dom, { lines: index === 1 ? 5 : 3 })),
    skeleton(dom, { shape: 'block', height: '14rem' }),
    skeleton(dom, { lines: 2 }));
}

export type EmptyStateAction = { label: string; onClick: () => void; primary?: boolean };
export type EmptyStateOptions = {
  title: string;
  description?: string | undefined;
  actions?: readonly EmptyStateAction[] | undefined;
  icon?: Node | undefined;
  className?: string | undefined;
};
function emptyState(dom: Document, { title, description, actions = [], icon, className }: EmptyStateOptions): HTMLElement {
  return h(dom, 'section', { class: `se-empty-state${className ? ` ${className}` : ''}`, 'aria-label': title },
    icon ? h(dom, 'div', { class: 'se-empty-icon', 'aria-hidden': 'true' }, icon) : null,
    h(dom, 'h2', { class: 'se-empty-title' }, title),
    description ? h(dom, 'p', { class: 'se-empty-description' }, description) : null,
    actions.length ? h(dom, 'div', { class: 'se-empty-actions' }, ...actions.map((action) => h(dom, 'button', { type: 'button', class: 'se-button', 'data-primary': action.primary, onclick: () => action.onClick() }, action.label))) : null);
}
/** A centred "nothing here yet" message with up to a few clear next steps. */
export function mountEmptyState(host: HTMLElement, options: EmptyStateOptions): PanelHandle<EmptyStateOptions> {
  return panel(host, options, (current, dom) => emptyState(dom, current));
}

export type QuickStartKind = 'heading' | 'paragraph' | 'list' | 'table' | 'chart' | 'callout';
export type EmptyDocumentOptions = {
  /** Called with the kind the reader picked; insert the matching block. */
  onInsert: (kind: QuickStartKind) => void;
  /** Adds a "Use a template" action. */
  onTemplate?: (() => void) | undefined;
  kinds?: readonly QuickStartKind[] | undefined;
  labels?: PartialLabels | undefined;
  className?: string | undefined;
};
const ALL_KINDS: readonly QuickStartKind[] = ['heading', 'paragraph', 'list', 'table', 'chart', 'callout'];
/** The quick start for a document with no blocks: one button per starting block. */
export function mountEmptyDocumentState(host: HTMLElement, options: EmptyDocumentOptions): PanelHandle<EmptyDocumentOptions> {
  return panel(host, options, (current, dom) => {
    const labels = resolveLabels(current.labels);
    const actions: EmptyStateAction[] = (current.kinds ?? ALL_KINDS).map((kind, index) => ({ label: labels.empty[kind], onClick: () => current.onInsert(kind), primary: index === 0 }));
    if (current.onTemplate) actions.push({ label: labels.empty.template, onClick: current.onTemplate });
    return emptyState(dom, { title: labels.empty.title, description: labels.empty.description, actions, className: current.className });
  });
}
