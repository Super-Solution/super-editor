// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
/** The data behind the panels, with no DOM: shared by the DOM panels here and the React panels. */
import { stats, summarizeRevision } from '@supersolutions/super-editor-core';
import type { ApplyResult, DocumentDiff, ResearchDocument, Revision } from '@supersolutions/super-editor-core';
import type { FeedbackEvent } from '../interaction/types.js';
import { defaultLabels, plural, template, type Labels } from '../render/labels.js';
import type { DiffMarks } from '../render/types.js';

export type ToastTone = 'success' | 'error' | 'info' | 'warning' | 'conflict';
export type ToastAction = { label: string; onClick: () => void };
export type ToastInput = {
  tone?: ToastTone;
  title?: string;
  message: string;
  /** Milliseconds before it dismisses itself. Errors and conflicts stay until dismissed unless you set this. */
  duration?: number;
  action?: ToastAction;
  /** A stable key: a toast with the same key replaces the previous one instead of stacking. */
  key?: string;
};
export type Toast = ToastInput & { id: string; tone: ToastTone };

/** The toast a failed apply result should produce, or null when it succeeded. Pure, so hosts can reuse it. */
export function toastFromApplyResult(result: ApplyResult, labels: Labels = defaultLabels, options: { onReload?: (() => void) | undefined } = {}): ToastInput | null {
  if (result.ok) return null;
  const conflict = result.issues.find((issue) => issue.code === 'conflict');
  if (conflict) return { tone: 'conflict', key: 'conflict', title: labels.toasts.conflictTitle, message: labels.toasts.conflictBody, ...(options.onReload ? { action: { label: labels.toasts.reload, onClick: options.onReload } } : {}) };
  const first = result.issues[0];
  const message = first ? `${first.message}${first.hint ? ` ${first.hint}` : ''}` : labels.toasts.error;
  return { tone: 'error', title: labels.toasts.error, message };
}

/**
 * Turns an interaction feedback event into a toast. A refused edit goes through `toastFromApplyResult`, so conflicts and errors read
 * the same everywhere.
 */
export function feedbackToToast(event: FeedbackEvent, labels?: Labels, options: { onReload?: (() => void) | undefined } = {}): ToastInput {
  if (event.result) {
    const toast = toastFromApplyResult(event.result, labels, options);
    if (toast) return event.kind === 'conflict' || toast.tone === 'conflict' ? { ...toast, message: event.message } : toast;
  }
  return {
    tone: event.kind === 'conflict' ? 'conflict' : event.kind,
    message: event.message,
    ...(event.kind === 'conflict' ? { key: 'conflict' } : {}),
    ...(event.action ? { action: { label: event.action.label, onClick: event.action.run } } : {}),
  };
}

/** One row of history. The Trading API returns this shape; `revisionEntries` builds it from an editor's own revisions. */
export type RevisionEntry = { revision: number; at: string; actorKind: 'human' | 'agent' | 'system'; summary: string; actorId?: string };
const isRevision = (value: Revision | RevisionEntry): value is Revision => 'number' in value;
export function revisionEntry(value: Revision | RevisionEntry): RevisionEntry {
  return isRevision(value) ? { revision: value.number, at: value.at, actorKind: value.actor.kind, actorId: value.actor.id, summary: summarizeRevision(value) } : value;
}
/** Newest first, with a human sentence per revision from core's `summarizeRevision`. */
export function revisionEntries(revisions: readonly Revision[]): RevisionEntry[] {
  return revisions.map(revisionEntry).reverse();
}
/** Ids to highlight in a document view for a diff, so a compare view shows what an agent changed. */
export function diffMarks(diff: DocumentDiff | null | undefined): DiffMarks | undefined {
  return diff ? { added: diff.added, changed: diff.changed, moved: diff.moved } : undefined;
}

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [['year', 31_536_000], ['month', 2_592_000], ['week', 604_800], ['day', 86_400], ['hour', 3_600], ['minute', 60]];
/** "2 minutes ago" / "in 3 days" for an ISO string or timestamp. Under a minute returns `justNow`. */
export function relativeTime(at: string | number | Date, now: number, justNow: string, locale?: string): string {
  const time = at instanceof Date ? at.getTime() : typeof at === 'number' ? at : Date.parse(at);
  if (!Number.isFinite(time)) return '';
  const seconds = Math.round((time - now) / 1000);
  if (Math.abs(seconds) < 60) return justNow;
  const formatter = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  for (const [unit, size] of UNITS) if (Math.abs(seconds) >= size) return formatter.format(Math.trunc(seconds / size), unit);
  return justNow;
}
/** Absolute local time for tooltips. */
export function absoluteTime(at: string | number | Date, locale?: string): string {
  const date = at instanceof Date ? at : new Date(at);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });
}

/** Words, reading time, blocks and charts for a document, in the labels' language. Pure; used by the status bar and exports. */
export function documentCounts(document: ResearchDocument, labels: Labels): { words: string; reading: string; blocks: string; charts: string; revision: string } {
  const summary = stats(document);
  return {
    words: plural(summary.words, labels.status.word, labels.status.words),
    reading: summary.readingMinutes === 0 ? '' : summary.readingMinutes < 1 ? labels.status.readingShort : template(labels.status.readingTime, { minutes: summary.readingMinutes }),
    blocks: plural(summary.blocks, labels.status.block, labels.status.blocks),
    charts: summary.charts ? plural(summary.charts, labels.status.chart, labels.status.charts) : '',
    revision: template(labels.status.revision, { revision: document.revision }),
  };
}
