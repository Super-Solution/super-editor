// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
/** Super Editor for Svelte 5: thin components over the DOM layer in `@supersolutions/super-editor-ui`. */
export { default as ReportEditor } from './ReportEditor.svelte';
export { default as ReportView } from './ReportView.svelte';
export { default as Outline } from './Outline.svelte';
export { default as FindReplace } from './FindReplace.svelte';
export { default as StatusBar } from './StatusBar.svelte';
export { default as SaveIndicator } from './SaveIndicator.svelte';
export { default as RevisionHistory } from './RevisionHistory.svelte';
export { default as ProposalReview } from './ProposalReview.svelte';
export { default as DocumentHeader } from './DocumentHeader.svelte';
export { default as EmptyState } from './EmptyState.svelte';
export { default as EmptyDocumentState } from './EmptyDocumentState.svelte';
export { default as Citation } from './Citation.svelte';
export { default as Toasts } from './Toasts.svelte';
export { useEditor, useAnnotations, useFields } from './stores.js';
export type {
  AnnotationsConfig, CitationOptions, ComponentMount, DocumentHeaderOptions, DocumentViewOptions, EditorControlsContext, EmptyDocumentOptions, EmptyStateAction, EmptyStateOptions,
  FieldsConfig, FindHighlight, FindReplaceOptions, InteractionLabels, OutlineOptions, PanelHandle, PartialLabels, ProposalReviewOptions, QuickStartKind, ReportEditorComponentProps,
  ReportEditorHandle, ReportViewComponentProps, ReportViewHandle, RevisionEntry, RevisionHistoryOptions, SaveOptions, SaveState, StatusBarOptions, SuggestionsConfig, Toast, ToastInput,
  Toaster, ToasterOptions,
} from '@supersolutions/super-editor-ui';
export { zhTW, defaultInteractionLabels, mergeInteractionLabels, toastFromApplyResult } from '@supersolutions/super-editor-ui';
