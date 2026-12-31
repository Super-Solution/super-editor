// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import type { ResearchDocument } from '@supersolutions/super-editor-core';
import { h } from '../editor/dom.js';
import { resolveLabels, template, type PartialLabels } from '../render/labels.js';
import { absoluteTime, documentCounts, relativeTime } from './models.js';
import { panel, type PanelHandle } from './panel.js';

export type SaveState = 'saved' | 'saving' | 'unsaved' | 'error' | 'offline' | 'conflict';
export type SaveOptions = {
  state: SaveState;
  /** When the last save finished; shown as "Saved 2 minutes ago". */
  savedAt?: string | number | Date | undefined;
  /** Shows a Retry button for `error` and `offline`. */
  onRetry?: (() => void) | undefined;
  /** Fixed clock for tests and server rendering. */
  now?: number | undefined;
  locale?: string | undefined;
  labels?: PartialLabels | undefined;
  className?: string | undefined;
};

function saveIndicator(dom: Document, options: SaveOptions): HTMLElement {
  const labels = resolveLabels(options.labels);
  const when = options.savedAt !== undefined ? relativeTime(options.savedAt, options.now ?? Date.now(), labels.save.justNow, options.locale) : '';
  const { state } = options;
  const text = state === 'saved' ? (when ? template(labels.save.savedAt, { time: when }) : labels.save.saved)
    : state === 'saving' ? labels.save.saving : state === 'unsaved' ? labels.save.unsaved : state === 'error' ? labels.save.error : state === 'offline' ? labels.save.offline : labels.save.conflict;
  return h(dom, 'span', { class: `se-save${options.className ? ` ${options.className}` : ''}`, 'data-state': state, role: 'status', 'aria-live': 'polite', title: options.savedAt !== undefined ? absoluteTime(options.savedAt, options.locale) : undefined },
    h(dom, 'span', { class: 'se-save-dot', 'aria-hidden': 'true' }),
    h(dom, 'span', { class: 'se-save-text' }, text),
    options.onRetry && (state === 'error' || state === 'offline') ? h(dom, 'button', { type: 'button', class: 'se-link-button', onclick: () => options.onRetry!() }, labels.save.retry) : null);
}

/** Redraws every half minute so "2 minutes ago" stays true. */
const ticking = <P extends { now?: number | undefined }>(options: () => P, render: () => void): (() => void) => {
  const timer = setInterval(() => { if (options().now === undefined) render(); }, 30_000);
  return () => clearInterval(timer);
};

/** Where the document stands with the server: saved, saving, unsaved, failed, offline or in conflict. */
export function mountSaveIndicator(host: HTMLElement, options: SaveOptions): PanelHandle<SaveOptions> {
  return panel(host, options, (current, dom) => saveIndicator(dom, current), ticking);
}

export type StatusBarOptions = {
  document: ResearchDocument;
  /** Adds the save indicator. Omit to show only the document counts. */
  save?: Omit<SaveOptions, 'labels' | 'locale'> | undefined;
  /** Extra items (selection count, zoom, collaborators) rendered at the end. */
  items?: readonly Node[] | undefined;
  now?: number | undefined;
  locale?: string | undefined;
  labels?: PartialLabels | undefined;
  className?: string | undefined;
};

/** Footer for an editor: words, reading time, blocks, charts and revision, and the save state. */
export function mountStatusBar(host: HTMLElement, options: StatusBarOptions): PanelHandle<StatusBarOptions> {
  return panel(host, options, (current, dom) => {
    const labels = resolveLabels(current.labels), counts = documentCounts(current.document, labels);
    const items = [counts.words, counts.reading, counts.blocks, counts.charts, counts.revision].filter(Boolean);
    return h(dom, 'div', { class: `se-status-bar${current.className ? ` ${current.className}` : ''}`, role: 'group', 'aria-label': labels.status.region },
      h(dom, 'ul', { class: 'se-status-items' }, ...items.map((item) => h(dom, 'li', {}, item))),
      ...(current.items ?? []),
      current.save ? saveIndicator(dom, { ...current.save, ...(current.locale ? { locale: current.locale } : {}), ...(current.labels ? { labels: current.labels } : {}), ...(current.now === undefined ? {} : { now: current.now }) }) : null);
  }, ticking);
}
