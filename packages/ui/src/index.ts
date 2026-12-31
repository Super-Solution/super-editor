// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import type { Actor, Block, BlockContent, Editor, ResearchDocument, ApplyResult, Operation } from '@supersolutions/super-editor-core';
import { contentWithText, editableText, localId } from './presentation.js';
import { releaseCards } from './render/blocks.js';
import { renderDocument } from './render/document.js';
import { element } from './render/dom.js';
import { resolveLabels, template } from './render/labels.js';
import type { RenderOptions } from './render/types.js';

export type ControlsContext = { editor: Editor; report: ResearchDocument; document: Document; applyResult(result: ApplyResult): void };
export type MountOptions = RenderOptions & { actor?: Actor; controls?: false | ((context: ControlsContext) => HTMLElement) };

type Draft = { text: string; baseRevision: number; version: number; block: Block };

/** A small local editing surface. Drafts retain their original guards until explicitly discarded. */
export function mountEditor(container: HTMLElement, editor: Editor, options: MountOptions = {}): { destroy(): void } {
  const document = options.document ?? container.ownerDocument;
  const actor = options.actor ?? { id: 'local-human', kind: 'human' as const };
  const drafts = new Map<string, Draft>();
  const c = resolveLabels(options.labels).classic;
  let error = '', destroyed = false;
  // Every change redraws the whole surface, which would drop keyboard focus (and a caret in a draft) each time. The focused control is
  // found again by what it is and what it is called; a draft just opened by its button takes focus, since the button is gone.
  let focusDraft: string | null = null, focusEdit: string | null = null;
  const controlKey = (node: Element): string => `${node.tagName}|${node.getAttribute('aria-label') ?? node.textContent ?? ''}`;
  const root = element(document, 'div'); root.className = 'super-editor'; container.append(root);
  const result = (outcome: ApplyResult): void => { error = outcome.ok ? '' : outcome.issues.map((issue) => issue.message).join(' '); render(); };
  const button = (label: string, action: () => void): HTMLButtonElement => {
    const node = element(document, 'button', label); node.type = 'button'; node.addEventListener('click', action); return node;
  };
  const apply = (operations: Operation[], baseRevision = editor.getSnapshot().revision): ApplyResult => editor.apply({ id: localId('human'), actor, baseRevision, operations });
  const defaultControls = (report: ResearchDocument): HTMLElement => {
    const controls = element(document, 'div'); controls.className = 'super-editor-controls'; controls.setAttribute('role', 'toolbar'); controls.setAttribute('aria-label', c.controls);
    controls.append(button(c.undo, () => result(editor.undo(actor, editor.getSnapshot().revision))), button(c.redo, () => result(editor.redo(actor, editor.getSnapshot().revision))));
    const blockType = element(document, 'select'); blockType.setAttribute('aria-label', c.newBlockType);
    [['paragraph', c.paragraph], ['heading2', c.heading2], ['heading3', c.heading3], ['section', c.section]].forEach(([value, label]) => { const option = element(document, 'option', label!); option.value = value!; blockType.append(option); });
    const parent = element(document, 'select'); parent.setAttribute('aria-label', c.newBlockSection);
    const top = element(document, 'option', c.documentRoot); top.value = ''; parent.append(top);
    report.blocks.filter((block) => block.content.type === 'section').forEach((block) => { const option = element(document, 'option', (block.content as Extract<BlockContent, { type: 'section' }>).title); option.value = block.id; parent.append(option); });
    controls.append(blockType, parent, button(c.addBlock, () => {
      const content: BlockContent = blockType.value === 'paragraph' ? { type: 'paragraph', runs: [{ text: c.newParagraph }] } : blockType.value === 'section' ? { type: 'section', title: c.newSection } : { type: 'heading', level: blockType.value === 'heading3' ? 3 : 2, text: c.newHeading };
      const current = editor.getSnapshot();
      const siblings = current.blocks.filter((block) => block.parentId === (parent.value || null));
      result(apply([{ type: 'insertBlock', block: { id: localId('block'), parentId: parent.value || null, citationIds: [], content }, afterId: siblings.at(-1)?.id ?? null }], current.revision));
    }));
    for (const key of ['font', 'page'] as const) {
      const select = element(document, 'select'); select.setAttribute('aria-label', key === 'font' ? c.font : c.page);
      const choices = key === 'font' ? ['sans', 'serif', 'mono'] : ['screen', 'A4', 'letter'];
      choices.forEach((value) => { const option = element(document, 'option', value); option.value = value; select.append(option); }); select.value = report.format[key];
      select.addEventListener('change', () => { const current = editor.getSnapshot(); result(apply([{ type: 'setFormat', format: { ...current.format, [key]: select.value } as ResearchDocument['format'] }], current.revision)); });
      controls.append(select);
    }
    return controls;
  };
  const render = (): void => {
    if (destroyed) return;
    const active = document.activeElement;
    const kept = active && root.contains(active) && active !== root ? { key: controlKey(active), start: (active as HTMLTextAreaElement).selectionStart ?? null, end: (active as HTMLTextAreaElement).selectionEnd ?? null } : null;
    const report = editor.getSnapshot();
    const nodes: Node[] = [];
    if (options.controls !== false) nodes.push(typeof options.controls === 'function' ? options.controls({ editor, report, document, applyResult: result }) : defaultControls(report));
    if (error) { const message = element(document, 'p', error); message.className = 'super-editor-error'; message.setAttribute('role', 'alert'); nodes.push(message); }
    const article = renderDocument(report, { ...options, document });
    for (const block of report.blocks) {
      const draft = drafts.get(block.id);
      if (!draft && editableText(block) === null) continue;
      const wrapper = Array.from(article.querySelectorAll<HTMLElement>('[data-block-id]')).find((node) => node.dataset.blockId === block.id);
      if (!wrapper) continue;
      if (!draft) {
        const open = button(template(c.editBlock, { type: block.content.type }), () => { drafts.set(block.id, { text: editableText(block)!, baseRevision: report.revision, version: block.version, block }); focusDraft = block.id; render(); });
        open.dataset.editFor = block.id; wrapper.append(open);
        continue;
      }
      const edit = element(document, 'div'); edit.className = 'super-editor-block-edit';
      const textarea = element(document, 'textarea'); textarea.setAttribute('aria-label', template(c.editBlockLabel, { id: block.id })); textarea.value = draft.text; textarea.dataset.draftFor = block.id;
      textarea.addEventListener('input', () => { draft.text = textarea.value; });
      edit.append(textarea, element(document, 'small', c.plainTextNote));
      if (draft.version !== block.version || draft.baseRevision !== report.revision) edit.append(element(document, 'p', template(c.staleDraft, { revision: draft.baseRevision })));
      edit.append(button(c.saveBlock, () => {
        const outcome = apply([{ type: 'updateBlock', blockId: block.id, expectedVersion: draft.version, content: contentWithText(draft.block, draft.text) }], draft.baseRevision);
        if (outcome.ok) { drafts.delete(block.id); focusEdit = block.id; }
        result(outcome);
      }), button(c.discardDraft, () => { drafts.delete(block.id); error = ''; focusEdit = block.id; render(); }));
      wrapper.append(edit);
    }
    const deletedDrafts = [...drafts].filter(([id]) => !report.blocks.some((block) => block.id === id));
    for (const [id, draft] of deletedDrafts) {
      const recovery = element(document, 'div'); recovery.className = 'super-editor-block-edit';
      recovery.append(element(document, 'p', template(c.deletedDraft, { id })));
      const textarea = element(document, 'textarea'); textarea.setAttribute('aria-label', template(c.deletedDraftLabel, { id })); textarea.value = draft.text; textarea.readOnly = true;
      recovery.append(textarea, button(c.discardDraft, () => { drafts.delete(id); render(); })); nodes.push(recovery);
    }
    releaseCards(root);
    nodes.push(article); root.replaceChildren(...nodes);
    const opened = focusDraft, closed = focusEdit; focusDraft = null; focusEdit = null;
    const target = opened !== null
      ? Array.from(root.querySelectorAll<HTMLTextAreaElement>('textarea[data-draft-for]')).find((node) => node.dataset.draftFor === opened)
      : closed !== null ? Array.from(root.querySelectorAll<HTMLElement>('button[data-edit-for]')).find((node) => node.dataset.editFor === closed)
      : kept ? Array.from(root.querySelectorAll<HTMLElement>('button, select, textarea')).find((node) => controlKey(node) === kept.key) : undefined;
    if (target) {
      target.focus({ preventScroll: true });
      const area = target as HTMLTextAreaElement;
      if (opened !== null && target.tagName === 'TEXTAREA') area.setSelectionRange(area.value.length, area.value.length);
      else if (kept && target.tagName === 'TEXTAREA' && kept.start !== null && kept.end !== null) area.setSelectionRange(kept.start, kept.end);
    }
  };
  const unsubscribe = editor.subscribe(render);
  render();
  return { destroy() { if (destroyed) return; destroyed = true; unsubscribe(); drafts.clear(); releaseCards(root); root.remove(); } };
}

export { getChartModel, contentWithText, editableText, localId, type ChartModel, type ChartShape } from './presentation.js';
export * from './render/index.js';
export * from './charts/index.js';
export * from './interaction/index.js';
export * from './annotations/index.js';
export * from './suggestions/index.js';
export * from './fields/index.js';
export * from './panels/index.js';
export * from './editor/index.js';
export * from './components.js';
export { zhTW } from './locales/zh-tw.js';
