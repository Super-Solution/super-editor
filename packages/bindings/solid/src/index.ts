// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
/** Super Editor for Solid 2: thin components over the DOM layer in `@supersolutions/super-editor-ui`. They draw in the browser only. */
import { createEffect, createSignal, onCleanup, type Accessor } from 'solid-js';
import type { AnnotationBox, AnnotationRecord, Editor, FieldBox, FieldRecord, ResearchDocument } from '@supersolutions/super-editor-core';
import {
  reportEditorComponent, reportViewComponent, outlineComponent, findReplaceComponent, statusBarComponent, saveIndicatorComponent, revisionHistoryComponent, proposalReviewComponent, documentHeaderComponent, emptyStateComponent, emptyDocumentStateComponent, citationComponent, toastsComponent,
  type ComponentInstance, type ComponentMount,
  type CitationOptions, type DocumentHeaderOptions, type EmptyDocumentOptions, type EmptyStateOptions, type FindReplaceOptions, type OutlineOptions, type PanelHandle, type ProposalReviewOptions, type ReportEditorComponentProps, type ReportEditorHandle, type ReportViewComponentProps, type ReportViewHandle, type RevisionHistoryOptions, type SaveOptions, type StatusBarOptions, type Toaster, type ToasterOptions,
} from '@supersolutions/super-editor-ui';

export type {
  AnnotationsConfig, CitationOptions, ComponentMount, DocumentHeaderOptions, DocumentViewOptions, EditorControlsContext, EmptyDocumentOptions, EmptyStateAction, EmptyStateOptions,
  FieldsConfig, FindHighlight, FindReplaceOptions, InteractionLabels, OutlineOptions, PanelHandle, PartialLabels, ProposalReviewOptions, QuickStartKind, ReportEditorComponentProps,
  ReportEditorHandle, ReportViewComponentProps, ReportViewHandle, RevisionEntry, RevisionHistoryOptions, SaveOptions, SaveState, StatusBarOptions, SuggestionsConfig, Toast, ToastInput,
  Toaster, ToasterOptions,
} from '@supersolutions/super-editor-ui';
export { zhTW, defaultInteractionLabels, mergeInteractionLabels, toastFromApplyResult } from '@supersolutions/super-editor-ui';

export type ElementProps<H> = {
  class?: string | undefined;
  /** CSS text, or properties by their CSS names: `{ height: '320px' }`. */
  style?: string | Record<string, string> | undefined;
  /** Called with the handle once mounted, and with `null` when it goes. */
  ref?: ((handle: H | null) => void) | undefined;
};

function component<P extends object, H> (mount: ComponentMount<P, H>): (props: P & ElementProps<H>) => HTMLElement | null {
  return (props) => {
    if (typeof document === 'undefined') return null;
    const host = document.createElement('div');
    let instance: ComponentInstance<P, H> | undefined, given: H | undefined, receive: ElementProps<H>['ref'], styled: string[] = [];
    createEffect(
      // Every prop is read here, so a change to any of them is seen.
      () => ({ ...props }) as P & ElementProps<H>,
      (all) => {
        const { ref, class: name, style, ...rest } = all as ElementProps<H> & Record<string, unknown>;
        host.className = name ?? '';
        for (const key of styled) host.style.removeProperty(key);
        styled = [];
        if (typeof style === 'string') host.style.cssText = style;
        else for (const [key, value] of Object.entries(style ?? {})) { host.style.setProperty(key, value); styled.push(key); }
        receive = ref;
        if (instance) instance.update(rest as P); else instance = mount(host, rest as P);
        if (instance.handle !== given) { given = instance.handle; receive?.(given); }
      },
    );
    onCleanup(() => { instance?.destroy(); instance = undefined; receive?.(null); });
    return host;
  };
}

/** The interactive editor: in-place editing, "/" menu, drag and drop, selection, shortcuts, toolbar and history. */
export const ReportEditor = /* @__PURE__ */ component<ReportEditorComponentProps, ReportEditorHandle>(reportEditorComponent);
/** A read-only document that stays in step as `document` changes. */
export const ReportView = /* @__PURE__ */ component<ReportViewComponentProps, ReportViewHandle>(reportViewComponent);
/** Sections and headings, following the scroll position. */
export const Outline = /* @__PURE__ */ component<OutlineOptions, PanelHandle<OutlineOptions>>(outlineComponent);
/** Find and replace (Mod+F, Mod+H). */
export const FindReplace = /* @__PURE__ */ component<FindReplaceOptions, PanelHandle<FindReplaceOptions>>(findReplaceComponent);
/** Words, reading time, revision and save state. */
export const StatusBar = /* @__PURE__ */ component<StatusBarOptions, PanelHandle<StatusBarOptions>>(statusBarComponent);
/** Saved, saving, unsaved, failed, offline or in conflict. */
export const SaveIndicator = /* @__PURE__ */ component<SaveOptions, PanelHandle<SaveOptions>>(saveIndicatorComponent);
/** Revisions with Restore and Compare. */
export const RevisionHistory = /* @__PURE__ */ component<RevisionHistoryOptions, PanelHandle<RevisionHistoryOptions>>(revisionHistoryComponent);
/** Accept or reject an agent's proposed change. */
export const ProposalReview = /* @__PURE__ */ component<ProposalReviewOptions, PanelHandle<ProposalReviewOptions>>(proposalReviewComponent);
/** Editable title with revision, time and length. */
export const DocumentHeader = /* @__PURE__ */ component<DocumentHeaderOptions, PanelHandle<DocumentHeaderOptions>>(documentHeaderComponent);
/** A centred "nothing here yet" message. */
export const EmptyState = /* @__PURE__ */ component<EmptyStateOptions, PanelHandle<EmptyStateOptions>>(emptyStateComponent);
/** Quick-start buttons for an empty document. */
export const EmptyDocumentState = /* @__PURE__ */ component<EmptyDocumentOptions, PanelHandle<EmptyDocumentOptions>>(emptyDocumentStateComponent);
/** An inline citation marker with a hover card. */
export const Citation = /* @__PURE__ */ component<CitationOptions, PanelHandle<CitationOptions>>(citationComponent);
/** A stack of notices; call the handle to show one. */
export const Toasts = /* @__PURE__ */ component<ToasterOptions, Toaster>(toastsComponent);

function live<S extends { subscribe (listener: () => void): () => void }, T extends object> (source: S, read: (source: S) => T): Accessor<T> {
  const [value, setValue] = createSignal<{ current: T }>({ current: read(source) }, { ownedWrite: true });
  onCleanup(source.subscribe(() => { setValue({ current: read(source) }); }));
  return () => value().current;
}
/** The editor's document as a signal. */
export function useEditor (editor: Editor): Accessor<ResearchDocument> {
  return live(editor, (value) => value.getSnapshot());
}
/** The annotations of a box as a signal, for a side panel or a count of your own. */
export function useAnnotations (box: AnnotationBox): Accessor<readonly AnnotationRecord[]> {
  return live(box, (value) => value.snapshot());
}
/** The fillable fields of a box as a signal. */
export function useFields (box: FieldBox): Accessor<readonly FieldRecord[]> {
  return live(box, (value) => value.snapshot());
}
