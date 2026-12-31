// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
/**
 * The interactive editor as plain DOM: in-place editing, the "/" menu, hover gutter, drag and drop, block selection, shortcuts,
 * formatting toolbar and history. `ReportEditor` of the Vue, Svelte and Solid packages and `<super-editor mode="edit">` are this.
 */
import type { Actor, BlockContent, Editor, InlineRun, ResearchDocument } from '@supersolutions/super-editor-core';
import { createInteraction, type Interaction, type InteractionOptions } from '../interaction/interaction.js';
import { mergeInteractionLabels, type InteractionLabels } from '../interaction/labels.js';
import { getSelectionOffsets, setSelectionOffsets } from '../interaction/inline-dom.js';
import { attachInteraction, type SurfaceOptions } from '../interaction/surface.js';
import { resolveLabels, type Labels } from '../render/labels.js';
import { feedbackToToast } from '../panels/models.js';
import { mountToasts, type Toaster } from '../panels/toasts.js';
import { h, keepFocus, type PortalContainer } from './dom.js';
import { editableBlock, structureKey, visibleContent } from './editable-blocks.js';
import { createOverlays, type InteractionParts } from './overlays.js';
import { createDocumentView, type BlockOverride, type DocumentViewOptions } from './view.js';

export type EditorControlsContext = { editor: Editor; document: Document; report: ResearchDocument; actor: Actor; interaction: Interaction };

/** Options of `mountReportEditor`. All optional: the defaults give a Notion-style editor. */
export type ReportEditorOptions = DocumentViewOptions & InteractionParts & {
  actor?: { id: string } | undefined;
  readOnly?: boolean | undefined;
  /** The undo, redo, font, page and help bar. `false` hides it; a function draws your own and is called again after each change. */
  controls?: false | ((context: EditorControlsContext) => HTMLElement) | undefined;
  /** Strings of the menus, toolbars and placeholders. Rendering strings use `labels`. */
  interactionLabels?: Partial<InteractionLabels> | undefined;
  // Read once, when the editor is mounted (as `ReportEditor` in React does).
  shortcuts?: InteractionOptions['shortcuts'] | undefined;
  slashItems?: InteractionOptions['slashItems'] | undefined;
  slashLabels?: InteractionOptions['slashLabels'] | undefined;
  /** Translations of the interaction layer's own strings, keyed by the English text. */
  messages?: InteractionOptions['messages'] | undefined;
  /** Stores a pasted or dropped image and returns its https address; without it image files are refused with a notice. */
  uploadImage?: InteractionOptions['uploadImage'] | undefined;
  maxImageBytes?: number | undefined;
  commitDelayMs?: number | undefined;
  linkSchemes?: InteractionOptions['linkSchemes'] | undefined;
  /** Pointer and layout tuning (gutter width, long-press time, drag threshold, drop options). */
  surface?: SurfaceOptions | undefined;
  // Read whenever they are needed, so `update` can change them.
  /** Called when an edit lost a race with another writer (an agent, another tab). */
  onConflict?: InteractionOptions['onConflict'] | undefined;
  /** Every outcome worth telling the user about. Supplying it replaces the built-in toasts, unless `feedback` is true. */
  onFeedback?: InteractionOptions['onFeedback'] | undefined;
  /** The "Reload" action on a conflict toast. Omit it when the editor holds the live document. */
  onReload?: (() => void) | undefined;
  /** Show the built-in toasts. Default: on unless `onFeedback` is given. */
  feedback?: boolean | undefined;
  /** Where the shortcut dialog and toasts are mounted: `document.body` by default, an element, or `false` to keep them inside. */
  portalContainer?: PortalContainer;
};

export type ReportEditorHandle = {
  /** The editor's outer element. */
  readonly element: HTMLElement;
  /** The interaction layer: selection, commands, slash menu, shortcuts. */
  readonly interaction: Interaction;
  /** Changes options. What is given replaces that option; `undefined` puts it back to its default. */
  update(options: ReportEditorOptions): void;
  destroy(): void;
};

const EDITABLE = new Set<BlockContent['type']>(['paragraph', 'heading', 'section', 'quote', 'callout', 'code', 'list', 'table', 'toggle']);
/** English names of the block kinds, run through `messages` when spoken. */
const KIND_NAMES: Record<BlockContent['type'], string> = {
  section: 'Section', toggle: 'Toggle', heading: 'Heading', paragraph: 'Paragraph', list: 'List', table: 'Table', chart: 'Chart', embed: 'Embed', timestamp: 'Timestamp', quote: 'Quote', callout: 'Callout',
  code: 'Code block', divider: 'Divider', image: 'Image', metrics: 'Metrics', toc: 'Table of contents', pageBreak: 'Page break', card: 'Card',
};
const preview = (content: BlockContent | undefined): string => {
  if (!content) return '';
  const text = 'runs' in content ? (content.runs as InlineRun[]).map((run) => run.text).join('') : content.type === 'heading' || content.type === 'code' ? content.text : content.type === 'section' || content.type === 'toggle' ? content.title : content.type === 'list' ? content.items.join(' / ') : '';
  return text.length > 140 ? `${text.slice(0, 140)}…` : text;
};

export function mountReportEditor(container: HTMLElement, editor: Editor, options: ReportEditorOptions = {}): ReportEditorHandle {
  const dom = options.document ?? container.ownerDocument, view = dom.defaultView;
  let settings: ReportEditorOptions = { ...options }, destroyed = false;
  let labels: Labels = resolveLabels(settings.labels), words = mergeInteractionLabels(settings.interactionLabels);
  const actor: Actor = { id: options.actor?.id ?? 'local-human', kind: 'human' };

  const interaction = createInteraction(editor, {
    actor: actor as Actor & { kind: 'human' }, readOnly: !!options.readOnly, autoStart: false,
    ...(options.shortcuts === undefined ? {} : { shortcuts: options.shortcuts }), ...(options.slashItems ? { slashItems: options.slashItems } : {}), ...(options.slashLabels ? { slashLabels: options.slashLabels } : {}),
    ...(options.messages ? { messages: options.messages } : {}), ...(options.uploadImage ? { uploadImage: options.uploadImage } : {}), ...(options.maxImageBytes === undefined ? {} : { maxImageBytes: options.maxImageBytes }),
    ...(options.commitDelayMs === undefined ? {} : { commitDelayMs: options.commitDelayMs }), ...(options.linkSchemes ? { linkSchemes: options.linkSchemes } : {}),
    onConflict: (info) => settings.onConflict?.(info),
    onFeedback: (event) => settings.onFeedback?.(event),
    copyText: (text) => view?.navigator?.clipboard?.writeText(text),
  });
  interaction.activate();

  const frame = h(dom, 'div', { class: 'super-editor se-editor' });
  const controlsHost = h(dom, 'div', { style: { display: 'contents' } });
  const hintId = `${interaction.id}-hint`;
  const hintNode = h(dom, 'span', { id: hintId, class: 'se-sr' });
  const announcer = h(dom, 'div', { class: 'se-sr', role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' });
  const conflicts = h(dom, 'div', { class: 'se-conflicts', 'data-se-popup': true });
  const surface = h(dom, 'div', { class: 'se-surface', tabindex: 0, role: 'group', 'aria-describedby': hintId }, hintNode, announcer);

  const override: BlockOverride = (block, context) => {
    if (!EDITABLE.has(block.content.type)) return null;
    const state = interaction.getState();
    const editing = state.editing?.blockId === block.id && !state.readOnly;
    // A toggle's head is always the interactive one: its open state is saved in the document.
    if (!editing && block.content.type !== 'toggle') return null;
    const content = visibleContent(interaction, block);
    return {
      key: `${structureKey(content, editing)}|${state.readOnly}|${words.surface}|${block.content.type === 'toggle' && !editing ? block.version : ''}`,
      create: () => editableBlock({ dom: context.document, interaction, block, labels: words }, editing),
    };
  };
  const todo = (block: { id: string }, index: number, checked: boolean): void => {
    if (settings.onToggleTodo) settings.onToggleTodo(block as never, index, checked); else interaction.commands.setChecked(block.id, index, checked);
  };
  const documentView = createDocumentView(dom, () => ({ ...settings, document: dom, onToggleTodo: todo }), override);
  surface.append(documentView.node);
  frame.append(controlsHost, surface);
  container.append(frame);

  const binding = attachInteraction(surface, interaction, settings.surface);
  const overlays = createOverlays({
    root: surface, frame, interaction, binding,
    labels: () => words,
    settings: () => ({ ...settings, gutterWidth: settings.surface?.gutterWidth }),
  });

  let toasts: Toaster | null = null;
  function syncToasts(): void {
    const wanted = settings.feedback ?? !settings.onFeedback;
    if (!wanted) { toasts?.destroy(); toasts = null; return; }
    const next = { labels: settings.labels, portalContainer: settings.portalContainer === undefined ? null : settings.portalContainer };
    if (toasts) toasts.update(next); else toasts = mountToasts(frame, next);
  }
  const offFeedback = interaction.subscribeFeedback((event) => { toasts?.show(feedbackToToast(event, labels, { onReload: settings.onReload })); });

  // ---- the bar above the document --------------------------------------------------------------------------------
  let bar: { undo: HTMLButtonElement; redo: HTMLButtonElement; font: HTMLSelectElement; page: HTMLSelectElement; node: HTMLElement; key: string } | null = null;
  function syncControls(report: ResearchDocument): void {
    if (settings.controls === false) { controlsHost.replaceChildren(); bar = null; return; }
    if (settings.controls) { bar = null; controlsHost.replaceChildren(settings.controls({ editor, document: dom, report, actor, interaction })); return; }
    const key = JSON.stringify([words.undo, words.redo, words.documentFont, words.documentPage, words.help, words.surface]);
    if (!bar || bar.key !== key) {
      const undo = h(dom, 'button', { type: 'button', class: 'se-button', onmousedown: keepFocus, onclick: () => interaction.commands.undo() }, words.undo);
      const redo = h(dom, 'button', { type: 'button', class: 'se-button', onmousedown: keepFocus, onclick: () => interaction.commands.redo() }, words.redo);
      const font = h(dom, 'select', { 'aria-label': words.documentFont, onchange: () => interaction.commands.setFormat({ font: font.value as ResearchDocument['format']['font'] }) }, ...['sans', 'serif', 'mono'].map((value) => h(dom, 'option', { value }, words.fontName(value))));
      const page = h(dom, 'select', { 'aria-label': words.documentPage, onchange: () => interaction.commands.setFormat({ page: page.value as ResearchDocument['format']['page'] }) }, ...['screen', 'A4', 'letter'].map((value) => h(dom, 'option', { value }, words.pageName(value))));
      const help = h(dom, 'button', { type: 'button', class: 'se-button', 'aria-haspopup': 'dialog', onclick: () => interaction.toggleHelp() }, words.help);
      const node = h(dom, 'div', { class: 'se-controls super-editor-controls', role: 'toolbar', 'aria-label': words.surface }, undo, redo, font, page, help);
      bar = { undo, redo, font, page, node, key };
      controlsHost.replaceChildren(node);
    }
    const readOnly = interaction.getState().readOnly;
    for (const control of [bar.undo, bar.redo, bar.font, bar.page]) control.disabled = readOnly;
    bar.font.value = report.format.font; bar.page.value = report.format.page;
  }

  // ---- announcements and conflicts ------------------------------------------------------------------------------
  let announced = '';
  function syncAnnouncer(report: ResearchDocument): void {
    const ids = interaction.getState().selection.ids;
    // A selection of several blocks is announced by the selection toolbar's own status.
    const block = ids.length === 1 ? report.blocks.find((entry) => entry.id === ids[0]) : undefined;
    const text = block ? words.blockSelected(interaction.t(KIND_NAMES[block.content.type] ?? 'Block'), preview(block.content).slice(0, 80)) : '';
    if (text !== announced) { announced = text; announcer.textContent = text; }
  }
  let conflictKey = '';
  function syncConflicts(): void {
    const entries = settings.conflictNotice === false ? [] : Object.entries(interaction.getState().conflicts);
    const key = JSON.stringify([entries.map(([id, info]) => [id, preview(info.theirs)]), words.conflictTitle]);
    if (key === conflictKey) return;
    conflictKey = key;
    if (!entries.length) { conflicts.remove(); return; }
    conflicts.replaceChildren(...entries.map(([blockId, info]) => h(dom, 'div', { class: 'se-conflict', role: 'alert', 'data-se-conflict': blockId },
      h(dom, 'div', { class: 'se-conflict-text' }, h(dom, 'strong', {}, words.conflictTitle), info.theirs ? h(dom, 'span', { class: 'se-conflict-preview' }, preview(info.theirs)) : null),
      h(dom, 'div', { class: 'se-popup-actions' },
        h(dom, 'button', { type: 'button', class: 'se-button se-button-primary', onclick: () => interaction.edit.resolveConflict(blockId, 'mine') }, words.conflictKeepMine),
        h(dom, 'button', { type: 'button', class: 'se-button', onclick: () => interaction.edit.resolveConflict(blockId, 'theirs') }, words.conflictUseLatest)))));
    documentView.node.before(conflicts);
  }

  // ---- drawing ---------------------------------------------------------------------------------------------------
  function dressFrame(): void {
    const set = (name: string, value: string | undefined): void => { if (value === undefined) frame.removeAttribute(name); else frame.setAttribute(name, value); };
    set('data-se-readonly', interaction.getState().readOnly ? '' : undefined);
    set('data-se-theme', settings.theme);
    set('data-se-density', settings.density);
    surface.setAttribute('aria-label', words.surface);
    hintNode.textContent = words.surfaceHint;
  }
  let drawing = false, again = false;
  function draw(): void {
    if (destroyed) return;
    // Attaching a field can change the interaction state while we are still drawing: finish, then draw once more.
    if (drawing) { again = true; return; }
    drawing = true;
    try {
      let rounds = 0;
      do {
        again = false;
        const report = editor.getSnapshot();
        const focused = fieldWithFocus();
        dressFrame();
        documentView.render(report);
        restore(focused);
        syncConflicts();
        syncAnnouncer(report);
        binding.invalidate();
        overlays.update();
      } while (again && ++rounds < 4);
    } finally { drawing = false; }
  }

  /** Moving or replacing a block takes the focus from the field inside it; put it back where it was. */
  function fieldWithFocus(): { blockId: string; field: string; start: number; end: number; seq: number } | null {
    const active = dom.activeElement as HTMLElement | null, editing = interaction.getState().editing;
    if (!editing || !active?.hasAttribute('data-se-editable') || !surface.contains(active)) return null;
    const offsets = getSelectionOffsets(active);
    return offsets ? { blockId: active.getAttribute('data-se-block-id')!, field: active.getAttribute('data-field')!, start: offsets.start, end: offsets.end, seq: editing.seq } : null;
  }
  function restore(before: ReturnType<typeof fieldWithFocus>): void {
    const editing = interaction.getState().editing;
    // A new `seq` means the interaction asked for a new caret position, which the field has already taken.
    if (!before || !editing || editing.seq !== before.seq) return;
    const field = [...surface.querySelectorAll<HTMLElement>('[data-se-editable]')].find((node) => node.getAttribute('data-se-block-id') === before.blockId && node.getAttribute('data-field') === before.field);
    if (!field || dom.activeElement === field) return;
    field.focus({ preventScroll: true });
    setSelectionOffsets(field, before.start, before.end);
  }

  // What a state change can alter in the flow of the document; hover, drag and popups only move overlays.
  let flow = '';
  const flowKey = (): string => { const state = interaction.getState(); return `${state.editing?.blockId ?? ''}|${state.editing?.seq ?? ''}|${state.sync?.seq ?? 0}|${state.readOnly}`; };
  const offState = interaction.subscribe(() => {
    if (flowKey() !== flow) { flow = flowKey(); draw(); syncControls(editor.getSnapshot()); return; }
    syncConflicts(); syncAnnouncer(editor.getSnapshot()); overlays.update();
  });
  const offDocument = editor.subscribe(() => { draw(); syncControls(editor.getSnapshot()); });
  const offLayout = binding.subscribe(() => overlays.update());

  syncToasts();
  flow = flowKey();
  draw();
  syncControls(editor.getSnapshot());

  return {
    element: frame,
    interaction,
    update(next) {
      if (destroyed) return;
      settings = { ...settings, ...next };
      labels = resolveLabels(settings.labels); words = mergeInteractionLabels(settings.interactionLabels);
      if ('readOnly' in next && interaction.getState().readOnly !== !!next.readOnly) interaction.setReadOnly(!!next.readOnly);
      syncToasts();
      conflictKey = '';
      draw();
      syncControls(editor.getSnapshot());
    },
    destroy() {
      if (destroyed) return;
      // Commit what is still being typed before the document view lets go of its fields.
      interaction.deactivate();
      destroyed = true;
      offState(); offDocument(); offLayout(); offFeedback();
      overlays.destroy();
      binding.destroy();
      documentView.destroy();
      toasts?.destroy();
      frame.remove();
    },
  };
}
