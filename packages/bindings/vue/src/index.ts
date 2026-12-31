// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
/** Super Editor for Vue 3: thin components over the DOM layer in `@supersolutions/super-editor-ui`. */
import {
  camelize, defineComponent, getCurrentScope, h, isProxy, onBeforeUnmount, onMounted, onScopeDispose, onUpdated, shallowRef, toRaw, toValue, useTemplateRef, watch,
  type DefineSetupFnComponent, type HTMLAttributes, type MaybeRefOrGetter, type ShallowRef,
} from 'vue';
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

/** What a template ref on any of these components gives you. `handle` is null until mounted. */
export type SuperEditorExposed<H> = { readonly handle: H | null };
type ElementAttributes = Pick<HTMLAttributes, 'class' | 'style' | 'id'>;

/** Props that are on when written without a value: `<ReportEditor read-only />`. */
const FLAGS: ReadonlySet<string> = new Set(['readOnly', 'showHeader', 'showSources', 'chartActions', 'loading', 'emptyState', 'announce', 'feedback', 'gutter', 'hoverOutline', 'selectionOverlay', 'dropIndicator', 'slashMenu',
  'formattingToolbar', 'selectionToolbar', 'blockMenu', 'linkEditor', 'shortcutHelp', 'chartEditor', 'conflictNotice', 'preview', 'editable', 'open', 'defaultOpen', 'defaultReplace', 'shortcuts']);
const ON_ELEMENT = /^(class|style|id|data-.*|aria-.*)$/;

const isPlain = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
/** A plain copy of a reactive value. Reading it through the proxy is what makes a deep change redraw. Class instances are kept. */
function plain (value: unknown): unknown {
  const raw = isProxy(value) ? toRaw(value) : value;
  if (Array.isArray(raw)) return (value as unknown[]).map(plain);
  if (isPlain(raw)) return Object.fromEntries(Object.keys(raw).map((key) => [key, plain((value as Record<string, unknown>)[key])]));
  return raw;
}
function same (a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((item, index) => same(item, b[index]));
  if (!isPlain(a) || !isPlain(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => key in b && same(a[key], b[key]));
}

function component<P extends object, H> (name: string, mount: ComponentMount<P, H>) {
  return defineComponent({
    name,
    inheritAttrs: false,
    setup (_props: object, { attrs, expose }) {
      const host = useTemplateRef<HTMLElement>('host');
      const instance = shallowRef<ComponentInstance<P, H> | null>(null);
      // The copies given last time, so an unchanged reactive value stays the same object and nothing is redrawn for it.
      const copies = new Map<string, unknown>();
      let latest = {} as P;
      const read = (): Record<string, unknown> => {
        const props: Record<string, unknown> = {}, element: Record<string, unknown> = {};
        for (const [key, value] of Object.entries(attrs)) {
          if (ON_ELEMENT.test(key)) { element[key] = value; continue; }
          const prop = camelize(key);
          if (value === '' && FLAGS.has(prop)) props[prop] = true;
          // An editor is used as the object it is, never a copy of it.
          else if (prop !== 'editor' && isProxy(value)) {
            const copy = plain(value), before = copies.get(prop);
            props[prop] = before !== undefined && same(before, copy) ? before : copy;
            copies.set(prop, props[prop]);
          } else props[prop] = isProxy(value) ? toRaw(value) : value;
        }
        latest = props as P;
        return element;
      };
      onMounted(() => { instance.value = mount(host.value!, latest); });
      onUpdated(() => instance.value?.update(latest));
      onBeforeUnmount(() => { instance.value?.destroy(); instance.value = null; });
      expose({ get handle () { return instance.value?.handle ?? null; } });
      // Reading the props while rendering is what makes a change to them render, and so update, again.
      return () => h('div', { ...read(), ref: 'host' });
    },
  }) as unknown as DefineSetupFnComponent<P & ElementAttributes>;
}

/** The interactive editor: in-place editing, "/" menu, drag and drop, selection, shortcuts, toolbar and history. */
export const ReportEditor = /* @__PURE__ */ component<ReportEditorComponentProps, ReportEditorHandle>('ReportEditor', reportEditorComponent);
/** A read-only document that stays in step as `document` changes. */
export const ReportView = /* @__PURE__ */ component<ReportViewComponentProps, ReportViewHandle>('ReportView', reportViewComponent);
/** Sections and headings, following the scroll position. */
export const Outline = /* @__PURE__ */ component<OutlineOptions, PanelHandle<OutlineOptions>>('Outline', outlineComponent);
/** Find and replace (Mod+F, Mod+H). */
export const FindReplace = /* @__PURE__ */ component<FindReplaceOptions, PanelHandle<FindReplaceOptions>>('FindReplace', findReplaceComponent);
/** Words, reading time, revision and save state. */
export const StatusBar = /* @__PURE__ */ component<StatusBarOptions, PanelHandle<StatusBarOptions>>('StatusBar', statusBarComponent);
/** Saved, saving, unsaved, failed, offline or in conflict. */
export const SaveIndicator = /* @__PURE__ */ component<SaveOptions, PanelHandle<SaveOptions>>('SaveIndicator', saveIndicatorComponent);
/** Revisions with Restore and Compare. */
export const RevisionHistory = /* @__PURE__ */ component<RevisionHistoryOptions, PanelHandle<RevisionHistoryOptions>>('RevisionHistory', revisionHistoryComponent);
/** Accept or reject an agent's proposed change. */
export const ProposalReview = /* @__PURE__ */ component<ProposalReviewOptions, PanelHandle<ProposalReviewOptions>>('ProposalReview', proposalReviewComponent);
/** Editable title with revision, time and length. */
export const DocumentHeader = /* @__PURE__ */ component<DocumentHeaderOptions, PanelHandle<DocumentHeaderOptions>>('DocumentHeader', documentHeaderComponent);
/** A centred "nothing here yet" message. */
export const EmptyState = /* @__PURE__ */ component<EmptyStateOptions, PanelHandle<EmptyStateOptions>>('EmptyState', emptyStateComponent);
/** Quick-start buttons for an empty document. */
export const EmptyDocumentState = /* @__PURE__ */ component<EmptyDocumentOptions, PanelHandle<EmptyDocumentOptions>>('EmptyDocumentState', emptyDocumentStateComponent);
/** An inline citation marker with a hover card. */
export const Citation = /* @__PURE__ */ component<CitationOptions, PanelHandle<CitationOptions>>('Citation', citationComponent);
/** A stack of notices; call the handle to show one. */
export const Toasts = /* @__PURE__ */ component<ToasterOptions, Toaster>('Toasts', toastsComponent);

/** The editor's document, kept current. Accepts the editor itself, a ref or a getter. */
export function useEditor (editor: MaybeRefOrGetter<Editor>): Readonly<ShallowRef<ResearchDocument>> {
  return live(editor, (value) => value.getSnapshot());
}
/** The annotations of a box, kept current, for a side panel or a count of your own. */
export function useAnnotations (box: MaybeRefOrGetter<AnnotationBox>): Readonly<ShallowRef<readonly AnnotationRecord[]>> {
  return live(box, (value) => value.snapshot());
}
/** The fillable fields of a box, kept current. */
export function useFields (box: MaybeRefOrGetter<FieldBox>): Readonly<ShallowRef<readonly FieldRecord[]>> {
  return live(box, (value) => value.snapshot());
}
function live<S extends { subscribe (listener: () => void): () => void }, T> (source: MaybeRefOrGetter<S>, read: (source: S) => T): Readonly<ShallowRef<T>> {
  const value = shallowRef() as ShallowRef<T>;
  let off: (() => void) | undefined;
  const stop = watch(() => toRaw(toValue(source)), (next) => {
    off?.();
    value.value = read(next);
    off = next.subscribe(() => { value.value = read(next); });
  }, { immediate: true });
  if (getCurrentScope()) onScopeDispose(() => { off?.(); stop(); });
  return value;
}
