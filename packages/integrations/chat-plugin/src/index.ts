// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import { LIMITS, createAnnotationBox, createEditor, createFieldBox, createReportService, dropClip, isPromiseLike, markClipSent, pendingAnnotationClip, validateDocument, type Actor, type AnnotationBox, type AnnotationClipLike, type AnnotationRecord, type AsyncReportService, type FieldBox, type FieldRecord, type ReportService, type ResearchDocument } from '@supersolutions/super-editor-core';
import { attachAnnotations, attachFields, mountEditor, releaseCards, renderDocument, type AnnotationLabels, type AnnotationsHandle, type FieldLabels, type FieldsHandle, type PartialLabels } from '@supersolutions/super-editor-ui';
import {
  EDITOR_CARD_KIND,
  editorCardKind,
  readHostTheme,
  validateEditorCardSpec,
  type CardMount,
  type CardMountContext,
  type ChatPlugin,
  type EditorCardSpec,
  type HostTheme,
  type ThemeToken,
} from '@supersolutions/super-protocol';
import { judgeServiceUrl, normalizeOrigins } from './service-policy.js';
import { createEditorTools, type EditorToolTarget } from './tools.js';

export type EditorChatPluginOptions = {
  /** Documents the agent's tools can reach by id without a card on screen, such as ones kept in the host's database. */
  resolveDocument?: (documentId: string) => ReportService | AsyncReportService | undefined | Promise<ReportService | AsyncReportService | undefined>;
  /** Recorded on every revision the agent's tools create. Default `{ id: 'chat-agent', kind: 'agent' }`. */
  agentActor?: Actor;
  /** Called when the user edits an inline document in the chat, so the host can persist it. */
  onChange?: (document: ResearchDocument, spec: EditorCardSpec) => void;
  /** Where a `service` reference is read from. Default: `${baseUrl}/documents/${documentId}/document`. */
  resolveServiceUrl?: (service: NonNullable<EditorCardSpec['service']>) => string;
  /**
   * Extra request headers (authentication) for service reads. A card is content from the conversation, so the service address it
   * names is not trusted and no setup is needed to be safe: the headers go only to an address on the page's own origin, to an origin
   * in `allowedServiceOrigins`, or to a URL you build with `resolveServiceUrl`. Any other public `https` address is read anonymously.
   */
  headers?: () => Record<string, string> | Promise<Record<string, string>>;
  /**
   * Optional. Extra origins (for example `https://editor.example.com`) a card may name: they receive `headers`, and may be plain `http` or
   * a private address (an internal editor service, a local development server). Leave it out when the service is on the page's own origin
   * or on a public `https` host. A value that is not an origin throws when the plugin is created.
   */
  allowedServiceOrigins?: readonly string[];
  fetch?: typeof fetch;
  /** Who edits in the chat. Default `{ id: 'chat-user' }`; the kind is always human. */
  actor?: { id: string };
  /** Texts the plugin shows itself, for translation. The editor's own strings are `labels`. */
  messages?: { loading?: string; writing?: string; invalid?: string; loadFailed?: string };
  /** UI strings of the rendered document and the classic editor controls (see `Labels` in the UI package). */
  labels?: PartialLabels;
  /**
   * Draws `card` blocks inside the document, by card kind: pass other chat plugins' `mounts` (Super Chart, Super Plot) as they
   * are, for example `{ ...chartPlugin.mounts, ...plotPlugin.mounts }`. Without a mount a card shows its title and alt text.
   */
  cardMounts?: Readonly<Record<string, CardMount>>;
  /**
   * Comments pinned on documents, by people (select text, or comment mode) and by the agent (the `editor_*_annotation` tools). They are
   * not part of the document: an export never has them. `false` turns annotations off (no layer on the cards, no tools). See docs/ANNOTATIONS.md.
   */
  annotations?: false | {
    /** One box per document. Default: an in-memory box, which a reload forgets; use `initial` and `onChange` to keep them. */
    box?: (documentId: string, service: ReportService | AsyncReportService) => AnnotationBox;
    /** Records a document's box starts with (what `onChange` saved). Ignored when `box` is given. */
    initial?: (documentId: string) => readonly AnnotationRecord[] | undefined;
    /** Called after every change to a document's annotations, with all of them, for the host to save. */
    onChange?: (documentId: string, records: AnnotationRecord[]) => void;
    /** Strings of the annotation layer, for translation. */
    labels?: Partial<AnnotationLabels>;
  };
  /**
   * Blanks to fill in ("定作人：___", "[Client name]"): a person clicks one to fill it in, linked blanks fill together, and the agent
   * finds, names, links, fills and unlinks them with the `editor_*_fields` and `editor_find_blanks` tools. The blanks are not part of the
   * document (a box beside it), but filling writes the value into the text, so every export carries it. `false` turns it off (no layer,
   * no tools). See docs/FIELDS.md.
   */
  fields?: false | {
    /** One box per document. Default: an in-memory box, which a reload forgets; use `initial` and `onChange` to keep them. */
    box?: (documentId: string, service: ReportService | AsyncReportService) => FieldBox;
    /** Records a document's box starts with (what `onChange` saved). Ignored when `box` is given. */
    initial?: (documentId: string) => readonly FieldRecord[] | undefined;
    /** Called after every change to a document's fields, with all of them, for the host to save. */
    onChange?: (documentId: string, records: FieldRecord[]) => void;
    /** Strings of the field layer, for translation. */
    labels?: Partial<FieldLabels>;
  };
  /** Waits this long after the last edit before calling `onChange` (trailing; a pending call is flushed when the card is removed). Default 0: every revision. */
  debounceMs?: number;
};

const defaultServiceUrl = (s: NonNullable<EditorCardSpec['service']>): string =>
  `${s.baseUrl.replace(/\/+$/, '')}/documents/${encodeURIComponent(s.documentId)}/document`;

/** Reads a JSON body of at most `limit` characters, so a service cannot make the page buffer an unbounded response. */
async function readJson(response: Response, limit: number): Promise<unknown> {
  const declared = Number(response.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > limit) throw new Error('The editor service answered with a document that is too large.');
  const reader = response.body?.getReader();
  let text = '';
  if (reader) {
    const decoder = new TextDecoder();
    for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
      text += decoder.decode(chunk.value, { stream: true });
      if (text.length > limit) { await reader.cancel().catch(() => undefined); throw new Error('The editor service answered with a document that is too large.'); }
    }
    text += decoder.decode();
  } else text = await response.text();
  if (text.length > limit) throw new Error('The editor service answered with a document that is too large.');
  try { return JSON.parse(text) as unknown; } catch { throw new Error('The editor service did not answer with JSON.'); }
}

function note(container: HTMLElement, text: string, role?: string): void {
  const p = container.ownerDocument.createElement('p');
  p.className = 'super-editor-error';
  if (role) p.setAttribute('role', role);
  p.textContent = text;
  container.replaceChildren(p);
}

const MAX_KEPT_EDITORS = 64;

const THEME_VARIABLES: Readonly<Record<string, ThemeToken>> = {
  '--se-bg': 'background', '--se-surface': 'surface', '--se-subtle': 'surface-raised', '--se-hover': 'surface-raised', '--se-code-bg': 'surface-raised',
  '--se-text': 'text', '--se-muted': 'text-muted', '--se-border': 'border', '--se-border-strong': 'border',
  '--se-accent': 'accent', '--se-accent-contrast': 'accent-contrast', '--se-link': 'accent', '--se-focus': 'accent',
  '--se-up': 'positive', '--se-tone-success': 'positive', '--se-down': 'negative', '--se-error': 'negative', '--se-tone-danger': 'negative',
  '--se-tone-warning': 'warning', '--se-tone-info': 'info', '--se-font-sans': 'font-sans', '--se-font-mono': 'font-mono', '--se-radius': 'radius',
};

/** Puts the host's look on the card's own container, where the document inherits it. Returns how to take it off again. */
function applyHostTheme(container: HTMLElement, theme: HostTheme): () => void {
  container.dataset.seTheme = theme.mode;
  const set: string[] = [];
  for (const [variable, token] of Object.entries(THEME_VARIABLES)) {
    const value = theme.tokens[token];
    if (value !== undefined) { container.style.setProperty(variable, value); set.push(variable); }
  }
  return () => { delete container.dataset.seTheme; for (const variable of set) container.style.removeProperty(variable); };
}

/** The chat plugin for `super-editor.document` cards and the tools an agent edits them with. License: GPL-3.0-or-later. */
/**
 * The card kind with the document's own checking added. The protocol checks the card (a document or a service, a mode); only
 * the Editor knows whether an inline document is one. Without it a model that sends a block with a misspelled property is
 * told `ok: true` while the reader sees "Required property is missing." in place of the document; with it the tool answers
 * `ok: false` with the path and the hint, and the model corrects the document.
 */
const editorCardKindChecked: typeof editorCardKind = {
  ...editorCardKind,
  validate(spec) {
    const shallow = editorCardKind.validate(spec);
    if (!shallow.ok) return shallow;
    const document = (spec as { document?: unknown }).document;
    if (document === undefined || document === null) return shallow;
    const checked = validateDocument(document as ResearchDocument);
    if (checked.ok) return shallow;
    const lines = checked.issues.slice(0, 5).map((issue) => `${issue.path}: ${issue.message}${issue.hint ? ` ${issue.hint}` : ''}`);
    return { ok: false, error: `The document is not valid. ${lines.join(' ')}${checked.issues.length > 5 ? ` (${checked.issues.length - 5} more)` : ''}` };
  },
};

/**
 * What a chat host needs to carry people's annotations into their next message. `clips()` are the pinned comments waiting to go (one
 * clip per document, in Super Chat's `AnnotationClip` shape); `subscribe` tells you when they change; `remove` is the person taking the
 * chip off the composer, `sent` is the message going out. See docs/ANNOTATIONS.md for the few lines that connect it to Super Chat.
 */
export type EditorAnnotations = {
  box(documentId: string): AnnotationBox | undefined;
  clips(): AnnotationClipLike[];
  subscribe(listener: () => void): () => void;
  remove(clipId: string): void;
  sent(clips: readonly AnnotationClipLike[]): void;
};
/** The field boxes the plugin keeps, for a host that saves them or shows a progress count of its own. */
export type EditorFields = { box(documentId: string): FieldBox | undefined };
export type EditorChatPlugin = ChatPlugin & { annotations: EditorAnnotations; fields: EditorFields };

export function createEditorChatPlugin(options: EditorChatPluginOptions = {}): EditorChatPlugin {
  const annotationConfig = options.annotations === false ? null : options.annotations ?? {};
  const boxes = new Map<string, { owner: object; box: AnnotationBox; stop(): void }>(), byService = new WeakMap<object, AnnotationBox>(), watchers = new Set<() => void>();
  const fieldConfig = options.fields === false ? null : options.fields ?? {};
  const fieldBoxes = new Map<string, { owner: object; box: FieldBox; stop(): void }>(), fieldsByService = new WeakMap<object, FieldBox>();
  const fieldBoxFor = (documentId: string, owner: object, service: ReportService | AsyncReportService): FieldBox | undefined => {
    if (!fieldConfig) return undefined;
    const hit = fieldBoxes.get(documentId);
    if (hit && hit.owner === owner) { fieldsByService.set(service, hit.box); return hit.box; }
    hit?.stop();
    const box = fieldConfig.box?.(documentId, service) ?? createFieldBox(service, { initial: fieldConfig.initial?.(documentId) ?? [] });
    const stop = box.subscribe(() => { fieldConfig.onChange?.(documentId, box.snapshot()); });
    fieldBoxes.delete(documentId);
    fieldBoxes.set(documentId, { owner, box, stop });
    if (fieldBoxes.size > MAX_KEPT_EDITORS) { const [oldest, entry] = fieldBoxes.entries().next().value as [string, { stop(): void }]; entry.stop(); fieldBoxes.delete(oldest); }
    fieldsByService.set(service, box);
    return box;
  };
  const lastSeen = new Map<string, { id: string; title: string; revision: number }>();
  const changed = (): void => { for (const watcher of [...watchers]) { try { watcher(); } catch { /* a watcher cannot break a change */ } } };
  /** The box of a document: kept while the same editor or service shows it, made again when the document is replaced. */
  const boxFor = (documentId: string, owner: object, service: ReportService | AsyncReportService): AnnotationBox | undefined => {
    if (!annotationConfig) return undefined;
    const hit = boxes.get(documentId);
    if (hit && hit.owner === owner) { byService.set(service, hit.box); return hit.box; }
    hit?.stop();
    const box = annotationConfig.box?.(documentId, service) ?? createAnnotationBox(service, { initial: annotationConfig.initial?.(documentId) ?? [] });
    const stop = box.subscribe(() => { annotationConfig.onChange?.(documentId, box.snapshot()); changed(); });
    boxes.delete(documentId);
    boxes.set(documentId, { owner, box, stop });
    if (boxes.size > MAX_KEPT_EDITORS) { const [oldest, entry] = boxes.entries().next().value as [string, { stop(): void }]; entry.stop(); boxes.delete(oldest); }
    byService.set(service, box); changed();
    return box;
  };
  const peek = (documentId: string, box: AnnotationBox): { id: string; title: string; revision: number } => {
    const read = box.service.read();
    if (!isPromiseLike(read)) { const known = { id: read.id, title: read.title, revision: read.revision }; lastSeen.set(documentId, known); return known; }
    return lastSeen.get(documentId) ?? { id: documentId, title: documentId, revision: 0 };
  };
  const annotations: EditorAnnotations = {
    box: (documentId) => boxes.get(documentId)?.box,
    clips: () => [...boxes.entries()].flatMap(([documentId, { box }]) => { const clip = pendingAnnotationClip(box, { ...peek(documentId, box), id: documentId }); return clip ? [clip] : []; }),
    subscribe(listener) { watchers.add(listener); return () => { watchers.delete(listener); }; },
    remove(clipId) { const entry = boxes.get(clipId); if (entry) dropClip(entry.box, { marks: entry.box.pending() }); },
    sent(clips) { for (const clip of clips) { const entry = boxes.get(clip.docId); if (entry) markClipSent(entry.box, clip); } },
  };
  const allowedOrigins = normalizeOrigins(options.allowedServiceOrigins);
  const onScreen = new Map<string, EditorToolTarget>();
  const release = (id: string, target: EditorToolTarget): void => { if (onScreen.get(id) === target) onScreen.delete(id); };
  // A chat host may remount a card at any time (a finished turn does). The editor outlives the mount, so what the user and the
  // agent wrote is still there when the same card comes back. A card with a different document starts fresh.
  const kept = new Map<string, { source: string; editor: ReturnType<typeof createEditor> }>();
  const editorFor = (document: ResearchDocument): ReturnType<typeof createEditor> => {
    const source = JSON.stringify(document);
    const existing = kept.get(document.id);
    const editor = existing?.source === source ? existing.editor : createEditor(document);
    kept.delete(document.id);
    kept.set(document.id, { source, editor });
    if (kept.size > MAX_KEPT_EDITORS) kept.delete(kept.keys().next().value as string);
    return editor;
  };

  const mount: CardMount = (container, initialSpec, initialContext) => {
    let destroyed = false;
    let shownTarget: { id: string; target: EditorToolTarget } | null = null;
    let removeTheme: (() => void) | null = null;
    let themeKey = '';
    let inner: { destroy(): void } | null = null;
    let layer: AnnotationsHandle | null = null;
    let fieldLayer: FieldsHandle | null = null;
    let controller: AbortController | null = null;
    let shown = '';
    let echoKey = '';
    let local: { id: string; editor: ReturnType<typeof createEditor> } | null = null;
    let pending: { document: ResearchDocument; spec: EditorCardSpec } | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const text = { loading: 'Loading document…', writing: 'Document is still being written…', loadFailed: 'The document could not be loaded.', ...options.messages };
    const deliver = (): void => {
      clearTimeout(timer); timer = undefined;
      const call = pending; pending = null;
      if (call) options.onChange?.(call.document, call.spec);
    };

    const clear = (): void => {
      deliver();
      if (shownTarget) release(shownTarget.id, shownTarget.target);
      shownTarget = null;
      local = null;
      controller?.abort();
      controller = null;
      layer?.destroy();
      layer = null;
      fieldLayer?.destroy();
      fieldLayer = null;
      inner?.destroy();
      inner = null;
      releaseCards(container);
      container.replaceChildren();
    };

    const showDocument = (spec: EditorCardSpec, document: unknown, editable: boolean, context: CardMountContext): void => {
      const checked = validateDocument(document as ResearchDocument);
      if (!checked.ok) return note(container, checked.issues[0]?.message ?? 'Invalid document.', 'alert');
      // With a host theme the container carries the look; a theme attribute on the document would override what it inherits.
      const theme = readHostTheme(context.hostTheme) ? undefined : context.theme;
      const doc = container.ownerDocument;
      const expose = (service: ReportService, owner: object): void => {
        const box = boxFor(checked.value.id, owner, service), fields = fieldBoxFor(checked.value.id, owner, service);
        const target = { service, writable: editable, ...(box ? { annotations: box } : {}), ...(fields ? { fields } : {}) };
        // Re-inserted so the newest card is the default target.
        onScreen.delete(checked.value.id);
        onScreen.set(checked.value.id, target);
        shownTarget = { id: checked.value.id, target };
      };
      const attachLayer = (editor: ReturnType<typeof createEditor>, context: CardMountContext): AnnotationsHandle | null => {
        const box = boxes.get(checked.value.id)?.box;
        if (!box) return null;
        // The container, not the document element: the classic editor draws its document again on every change.
        return attachAnnotations(container, {
          box, getDocument: () => editor.getSnapshot(), actor: options.actor ?? { id: 'chat-user' }, dock: false,
          ...(options.annotations && options.annotations.labels ? { labels: options.annotations.labels } : {}), ...(context.locale ? { locale: context.locale } : {}),
        });
      };
      const attachFieldLayer = (editor: ReturnType<typeof createEditor>, context: CardMountContext): FieldsHandle | null => {
        const box = fieldBoxes.get(checked.value.id)?.box;
        if (!box) return null;
        return attachFields(container, {
          box, getDocument: () => editor.getSnapshot(), actor: { id: options.actor?.id ?? 'chat-user', kind: 'human' }, readOnly: !editable, dock: false,
          ...(options.fields && options.fields.labels ? { labels: options.fields.labels } : {}),
        });
      };
      if (editable) {
        const editor = editorFor(checked.value);
        expose(createReportService(editor), editor);
        local = { id: checked.value.id, editor };
        const unsubscribe = editor.subscribe(() => {
          pending = { document: editor.getSnapshot(), spec };
          if (options.debounceMs && options.debounceMs > 0) { clearTimeout(timer); timer = setTimeout(deliver, options.debounceMs); } else deliver();
        });
        const mounted = mountEditor(container, editor, { document: doc, ...(theme ? { theme } : {}), ...(context.locale ? { locale: context.locale } : {}), ...(options.labels ? { labels: options.labels } : {}), ...(options.cardMounts ? { cardMounts: options.cardMounts } : {}), actor: { id: options.actor?.id ?? 'chat-user', kind: 'human' } });
        inner = { destroy: () => { unsubscribe(); mounted.destroy(); } };
        layer = attachLayer(editor, context);
        fieldLayer = attachFieldLayer(editor, context);
      } else {
        const viewer = editorFor(checked.value);
        expose(createReportService(viewer), viewer);
        container.replaceChildren(renderDocument(checked.value, { document: doc, ...(theme ? { theme } : {}), ...(context.locale ? { locale: context.locale } : {}), ...(options.labels ? { labels: options.labels } : {}), ...(options.cardMounts ? { cardMounts: options.cardMounts } : {}) }));
        layer = attachLayer(viewer, context);
        fieldLayer = attachFieldLayer(viewer, context);
      }
    };

    const render = (rawSpec: unknown, context: CardMountContext): void => {
      const hostTheme = readHostTheme(context.hostTheme);
      const nextThemeKey = hostTheme ? JSON.stringify(hostTheme) : '';
      if (nextThemeKey !== themeKey) {
        removeTheme?.();
        removeTheme = hostTheme ? applyHostTheme(container, hostTheme) : null;
      }
      themeKey = nextThemeKey;
      // A host theme lives on the container, so changing it never remounts the document or loses an edit.
      const themeInSignature = hostTheme ? 'host' : context.theme;
      const signature = JSON.stringify([rawSpec, themeInSignature, context.locale ?? null, context.partial === true]);
      if (signature === shown) return;
      // A host that saves `onChange` and feeds the saved document back is echoing what the editor already shows: keep the editor
      // (and the caret) when the incoming copy is not newer than the local one and nothing else about the card changed.
      if (local && !context.partial && rawSpec && typeof rawSpec === 'object') {
        const incoming = (rawSpec as { document?: { id?: unknown; revision?: unknown } }).document;
        if (incoming && incoming.id === local.id && typeof incoming.revision === 'number' && incoming.revision <= local.editor.getSnapshot().revision) {
          const rest = JSON.stringify([{ ...(rawSpec as object), document: null }, themeInSignature, context.locale ?? null, false]);
          if (rest === echoKey) { shown = signature; return; }
        }
      }
      shown = signature;
      const nextRest = JSON.stringify([{ ...(rawSpec && typeof rawSpec === 'object' ? rawSpec as object : {}), document: null }, themeInSignature, context.locale ?? null, false]);
      clear();
      echoKey = nextRest;
      if (context.partial) return note(container, text.writing);
      const valid = validateEditorCardSpec(rawSpec);
      if (!valid.ok) return note(container, options.messages?.invalid ?? valid.error, 'alert');
      const spec = rawSpec as EditorCardSpec;
      if (spec.document) return showDocument(spec, spec.document, spec.mode === 'edit', context);

      // A service reference is read-only: super-protocol rejects `mode: "edit"` with a service, and the plugin never writes to it.
      const service = spec.service!;
      // A URL the host builds itself (`resolveServiceUrl`) is the host's decision. One named by the card is judged first: see service-policy.ts.
      let url: string, trusted: boolean, cardNamed = false;
      if (options.resolveServiceUrl) { url = options.resolveServiceUrl(service); trusted = true; }
      else {
        const verdict = judgeServiceUrl(defaultServiceUrl(service), container.ownerDocument.defaultView?.location.href, allowedOrigins);
        if (!verdict.allowed) return note(container, verdict.reason, 'alert');
        url = verdict.url; trusted = verdict.credentials; cardNamed = true;
      }
      const own = new AbortController();
      controller = own;
      note(container, text.loading);
      void (async () => {
        try {
          const send = options.fetch ?? globalThis.fetch;
          const extra = options.headers && trusted ? await options.headers() : {};
          // A card-named address is requested without cookies or referrer unless it is the page's own origin or listed, and never follows a redirect elsewhere.
          const guard: RequestInit = cardNamed ? { redirect: 'error', referrerPolicy: 'no-referrer', ...(trusted ? {} : { credentials: 'omit' as const }) } : {};
          const response = await send(url, { ...guard, signal: own.signal, headers: { accept: 'application/json', ...extra } });
          if (!response.ok) throw new Error(`The editor service answered ${response.status}.`);
          const body = await readJson(response, LIMITS.json);
          if (destroyed || own.signal.aborted) return;
          showDocument(spec, body, false, context);
        } catch (error) {
          if (destroyed || own.signal.aborted) return;
          note(container, error instanceof Error ? error.message : text.loadFailed, 'alert');
        }
      })();
    };

    render(initialSpec, initialContext);
    return {
      update: render,
      destroy() {
        destroyed = true;
        clear();
        removeTheme?.();
        removeTheme = null;
      },
    };
  };

  const tools = createEditorTools({
    actor: options.agentActor ?? { id: 'chat-agent', kind: 'agent' },
    resolve: async (documentId) => {
      if (documentId === undefined) return [...onScreen.values()].pop();
      const shown = onScreen.get(documentId);
      if (shown) return shown;
      const service = await options.resolveDocument?.(documentId);
      if (!service) return undefined;
      const box = boxFor(documentId, service, service), fields = fieldBoxFor(documentId, service, service);
      return { service, writable: true, ...(box ? { annotations: box } : {}), ...(fields ? { fields } : {}) };
    },
    ...(annotationConfig ? { boxOf: (service: ReportService | AsyncReportService) => byService.get(service) } : {}),
    ...(fieldConfig ? { fieldsOf: (service: ReportService | AsyncReportService) => fieldsByService.get(service) } : {}),
    list: async () => Promise.all([...onScreen.entries()].map(async ([documentId, target]) => {
      const document = await target.service.read();
      return { documentId, title: document.title, revision: document.revision, writable: target.writable };
    })),
  });

  return {
    annotations,
    fields: { box: (documentId) => fieldBoxes.get(documentId)?.box },
    manifest: {
      manifestVersion: 0,
      name: '@supersolutions/super-editor-chat-plugin',
      version: '0.4.0',
      license: 'GPL-3.0-or-later',
      capabilities: [
        { id: 'editor.document', surface: 'card', cardKind: EDITOR_CARD_KIND },
        // A document reads best with room of its own: hosts with a side panel may open it there.
        { id: 'editor.panel', surface: 'panel', cardKind: EDITOR_CARD_KIND },
        ...tools.map((tool) => ({ id: `editor.tool.${tool.name.replace(/^editor_/, '').replace(/_/g, '-')}`, surface: 'tool' as const, toolName: tool.name })),
      ],
    },
    cardKinds: [editorCardKindChecked],
    mounts: { [EDITOR_CARD_KIND]: mount },
    tools,
  };
}
