// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
/**
 * The editor, the view and every panel in one shape, `(element, props) => { update(props), destroy() }`, for framework packages.
 * `@supersolutions/super-editor-vue`, `-svelte` and `-solid` are thin wrappers over these; so can any other framework be.
 */
import type { Editor, ResearchDocument } from '@supersolutions/super-editor-core';
import { mountReportEditor, type ReportEditorHandle, type ReportEditorOptions } from './editor/editor.js';
import { mountReportView, type DocumentViewOptions, type ReportViewHandle } from './editor/view.js';
import { mountCitation, type CitationOptions } from './panels/citation.js';
import { mountEmptyDocumentState, mountEmptyState, type EmptyDocumentOptions, type EmptyStateOptions } from './panels/empty.js';
import { mountFindReplace, type FindReplaceOptions } from './panels/find-replace.js';
import { mountDocumentHeader, type DocumentHeaderOptions } from './panels/header.js';
import { mountRevisionHistory, type RevisionHistoryOptions } from './panels/history.js';
import { mountOutline, type OutlineOptions } from './panels/outline.js';
import type { PanelHandle } from './panels/panel.js';
import { mountProposalReview, type ProposalReviewOptions } from './panels/proposal.js';
import { mountSaveIndicator, mountStatusBar, type SaveOptions, type StatusBarOptions } from './panels/status.js';
import { mountToasts, type Toaster, type ToasterOptions } from './panels/toasts.js';

export type ComponentInstance<P, H = unknown> = {
  /** What the mount function underneath returned (for the editor: `interaction`; for toasts: the toaster). */
  readonly handle: H;
  /** Give every prop each time; only what changed is applied, and a prop left out goes back to its default. */
  update(props: P): void;
  destroy(): void;
};
export type ComponentMount<P, H = unknown> = (element: HTMLElement, props: P) => ComponentInstance<P, H>;

function changes<P extends object>(previous: P, next: P): Partial<P> | null {
  const out: Record<string, unknown> = {};
  let changed = false;
  for (const key of new Set([...Object.keys(previous), ...Object.keys(next)])) {
    const value = (next as Record<string, unknown>)[key];
    if (!Object.is((previous as Record<string, unknown>)[key], value)) { out[key] = value; changed = true; }
  }
  return changed ? out as Partial<P> : null;
}

function fromPanel<P extends object, H extends { update(options: Partial<P>): void; destroy(): void }>(mount: (element: HTMLElement, options: P) => H): ComponentMount<P, H> {
  return (element, props) => {
    const handle = mount(element, props);
    let last = props;
    return {
      handle,
      update(next) { const changed = changes(last, next); last = next; if (changed) handle.update(changed); },
      destroy() { handle.destroy(); },
    };
  };
}

export type ReportEditorComponentProps = Omit<ReportEditorOptions, 'document'> & { editor: Editor };
export const reportEditorComponent: ComponentMount<ReportEditorComponentProps, ReportEditorHandle> = (element, props) => {
  const open = ({ editor, ...options }: ReportEditorComponentProps): ReportEditorHandle => mountReportEditor(element, editor, options);
  let handle = open(props), last = props;
  return {
    get handle() { return handle; },
    update(next) {
      const changed = changes(last, next);
      last = next;
      if (!changed) return;
      // Another editor is another document: start over.
      if ('editor' in changed) { handle.destroy(); handle = open(next); return; }
      handle.update(changed);
    },
    destroy() { handle.destroy(); },
  };
};

export type ReportViewComponentProps = Omit<DocumentViewOptions, 'document'> & { document: ResearchDocument };
export const reportViewComponent: ComponentMount<ReportViewComponentProps, ReportViewHandle> = (element, props) => {
  const { document, ...options } = props;
  const handle = mountReportView(element, document, options);
  let last = props;
  return {
    handle,
    update(next) {
      const changed = changes(last, next);
      last = next;
      if (!changed) return;
      const { document: report, ...rest } = next;
      handle.update(report, rest);
    },
    destroy() { handle.destroy(); },
  };
};

export const outlineComponent: ComponentMount<OutlineOptions, PanelHandle<OutlineOptions>> = fromPanel(mountOutline);
export const findReplaceComponent: ComponentMount<FindReplaceOptions, PanelHandle<FindReplaceOptions>> = fromPanel(mountFindReplace);
export const statusBarComponent: ComponentMount<StatusBarOptions, PanelHandle<StatusBarOptions>> = fromPanel(mountStatusBar);
export const saveIndicatorComponent: ComponentMount<SaveOptions, PanelHandle<SaveOptions>> = fromPanel(mountSaveIndicator);
export const revisionHistoryComponent: ComponentMount<RevisionHistoryOptions, PanelHandle<RevisionHistoryOptions>> = fromPanel(mountRevisionHistory);
export const proposalReviewComponent: ComponentMount<ProposalReviewOptions, PanelHandle<ProposalReviewOptions>> = fromPanel(mountProposalReview);
export const documentHeaderComponent: ComponentMount<DocumentHeaderOptions, PanelHandle<DocumentHeaderOptions>> = fromPanel(mountDocumentHeader);
export const emptyStateComponent: ComponentMount<EmptyStateOptions, PanelHandle<EmptyStateOptions>> = fromPanel(mountEmptyState);
export const emptyDocumentStateComponent: ComponentMount<EmptyDocumentOptions, PanelHandle<EmptyDocumentOptions>> = fromPanel(mountEmptyDocumentState);
export const citationComponent: ComponentMount<CitationOptions, PanelHandle<CitationOptions>> = fromPanel(mountCitation);
export const toastsComponent: ComponentMount<ToasterOptions, Toaster> = fromPanel(mountToasts);
