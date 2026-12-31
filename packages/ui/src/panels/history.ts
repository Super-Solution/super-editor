// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import type { DocumentDiff, Revision } from '@supersolutions/super-editor-core';
import { h } from '../editor/dom.js';
import { resolveLabels, template, type PartialLabels } from '../render/labels.js';
import { absoluteTime, relativeTime, revisionEntry, type RevisionEntry } from './models.js';
import { panel, type PanelHandle } from './panel.js';

export type RevisionHistoryOptions = {
  /** Core revisions, or entries from an API. Order does not matter; the list shows newest first. */
  revisions: readonly (Revision | RevisionEntry)[];
  /** The revision that is on screen now; it is marked "Current" and cannot be restored. */
  currentRevision?: number | undefined;
  selected?: number | null | undefined;
  onSelect?: ((entry: RevisionEntry) => void) | undefined;
  /** Shows the Restore button for the selected revision. */
  onRestore?: ((entry: RevisionEntry) => void) | undefined;
  /** Shows the Compare button; load the old revision and pass the result as `diff`. */
  onCompare?: ((entry: RevisionEntry) => void) | undefined;
  /** Result of comparing the selected revision with the current document. */
  diff?: DocumentDiff | null | undefined;
  loading?: boolean | undefined;
  /** Fixed clock for tests and server rendering. */
  now?: number | undefined;
  locale?: string | undefined;
  labels?: PartialLabels | undefined;
  className?: string | undefined;
};

/** A list of revisions with who and what, a selected state, Restore and Compare. Arrows move, Enter selects. */
export function mountRevisionHistory(host: HTMLElement, options: RevisionHistoryOptions): PanelHandle<RevisionHistoryOptions> {
  return panel(host, options, (current, dom) => {
    const labels = resolveLabels(current.labels), now = current.now ?? Date.now();
    const entries = current.revisions.map(revisionEntry).sort((a, b) => b.revision - a.revision);
    const onScreen = current.currentRevision ?? entries[0]?.revision;
    const chosen = entries.find((entry) => entry.revision === current.selected);
    const actor = (kind: RevisionEntry['actorKind']): string => kind === 'agent' ? labels.history.agent : kind === 'human' ? labels.history.human : labels.history.system;
    const move = (event: KeyboardEvent): void => {
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
      const buttons = Array.from((event.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>('button.se-history-item'));
      const index = buttons.indexOf(event.target as HTMLButtonElement);
      if (index < 0) return;
      event.preventDefault();
      buttons[event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : Math.max(0, Math.min(buttons.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1)))]?.focus();
    };
    const diff = current.diff;
    return h(dom, 'section', { class: `se-panel se-history${current.className ? ` ${current.className}` : ''}`, 'aria-label': labels.history.title, 'aria-busy': current.loading ? 'true' : undefined },
      h(dom, 'h2', { class: 'se-panel-title' }, labels.history.title),
      entries.length === 0 ? h(dom, 'p', { class: 'se-panel-empty' }, labels.history.empty) : h(dom, 'ul', { class: 'se-history-list', 'aria-label': labels.history.list, onkeydown: move },
        ...entries.map((entry) => {
          const isCurrent = entry.revision === onScreen, isSelected = entry.revision === current.selected;
          return h(dom, 'li', {}, h(dom, 'button', { type: 'button', class: 'se-history-item', 'data-se-key': entry.revision, 'data-kind': entry.actorKind, 'data-selected': isSelected, 'aria-current': isCurrent ? 'true' : undefined, 'aria-pressed': current.onSelect ? String(isSelected) : undefined, onclick: () => current.onSelect?.(entry) },
            h(dom, 'span', { class: 'se-history-head' },
              h(dom, 'span', { class: 'se-badge', 'data-kind': entry.actorKind }, actor(entry.actorKind)),
              h(dom, 'span', { class: 'se-history-revision' }, template(labels.history.revision, { revision: entry.revision })),
              isCurrent ? h(dom, 'span', { class: 'se-history-current' }, labels.history.current) : null),
            h(dom, 'span', { class: 'se-history-summary' }, entry.summary),
            h(dom, 'time', { class: 'se-history-time', datetime: entry.at, title: absoluteTime(entry.at, current.locale) }, relativeTime(entry.at, now, labels.save.justNow, current.locale))));
        })),
      chosen && (current.onRestore || current.onCompare) ? h(dom, 'div', { class: 'se-history-actions' },
        current.onCompare ? h(dom, 'button', { type: 'button', class: 'se-button', onclick: () => current.onCompare!(chosen) }, labels.history.compare) : null,
        current.onRestore ? h(dom, 'button', { type: 'button', class: 'se-button', 'data-primary': true, disabled: chosen.revision === onScreen, onclick: () => current.onRestore!(chosen) }, labels.history.restore) : null) : null,
      chosen && diff !== undefined ? h(dom, 'p', { class: 'se-history-diff', role: 'status' }, diff && diff.added.length + diff.changed.length + diff.removed.length + diff.moved.length > 0
        ? template(labels.history.diffSummary, { added: diff.added.length, changed: diff.changed.length, removed: diff.removed.length, moved: diff.moved.length })
        : labels.history.diffNone) : null);
  }, (current, render) => {
    const timer = setInterval(() => { if (current().now === undefined) render(); }, 60_000);
    return () => clearInterval(timer);
  });
}
