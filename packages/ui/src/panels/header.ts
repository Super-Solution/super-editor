// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import { LIMITS, stats } from '@supersolutions/super-editor-core';
import type { Actor, ApplyResult, Editor, ResearchDocument } from '@supersolutions/super-editor-core';
import { h } from '../editor/dom.js';
import { localId } from '../presentation.js';
import { plural, resolveLabels, template, type PartialLabels } from '../render/labels.js';
import { absoluteTime, relativeTime } from './models.js';
import { panelWrapper, type PanelHandle } from './panel.js';

export type DocumentHeaderOptions = {
  document: ResearchDocument;
  /** When set, committing a new title applies a `setTitle` transaction through this editor. */
  editor?: Editor | undefined;
  actor?: Actor | undefined;
  /** Called after the title is committed (or instead of an editor, for hosts that save elsewhere). */
  onTitleChange?: ((title: string) => void) | undefined;
  /** Called with the apply result when the editor path is used, so the host can toast conflicts. */
  onResult?: ((result: ApplyResult) => void) | undefined;
  /** Force read-only. Default: editable when an `editor` or `onTitleChange` is given. */
  editable?: boolean | undefined;
  /** Extra meta items after revision, update time and word count. */
  meta?: readonly Node[] | undefined;
  /** Right-aligned actions (export, share). */
  actions?: readonly Node[] | undefined;
  now?: number | undefined;
  locale?: string | undefined;
  labels?: PartialLabels | undefined;
  className?: string | undefined;
};

/** Editable title (Enter saves, Esc reverts) and a meta line with revision, time and length. */
export function mountDocumentHeader(host: HTMLElement, options: DocumentHeaderOptions): PanelHandle<DocumentHeaderOptions> {
  const dom = host.ownerDocument, wrapper = panelWrapper(host);
  let current = options, cancelled = false, destroyed = false;
  // The field is kept for as long as the header is editable, so typing is never interrupted by a new revision.
  const field = h(dom, 'textarea', { class: 'se-doc-title-input', rows: 1, maxlength: LIMITS.title, spellcheck: 'true' });
  const grow = (): void => {
    const css = dom.defaultView?.CSS;
    if (css?.supports?.('field-sizing', 'content')) return;
    field.style.height = 'auto';
    field.style.height = `${field.scrollHeight}px`;
  };
  const commit = (): void => {
    // Escape blurs the field; that blur must not save the half-typed draft.
    if (cancelled) { cancelled = false; field.value = current.document.title; return; }
    const title = field.value.trim().slice(0, LIMITS.title);
    if (!title || title === current.document.title) { field.value = current.document.title; return; }
    const editor = current.editor;
    if (editor) {
      const snapshot = editor.getSnapshot();
      const result = editor.apply({ id: localId('human'), actor: current.actor ?? { id: 'local-human', kind: 'human' }, baseRevision: snapshot.revision, operations: [{ type: 'setTitle', title }] });
      current.onResult?.(result);
      if (!result.ok) field.value = current.document.title;
    }
    current.onTitleChange?.(title);
  };
  field.addEventListener('input', () => { const flat = field.value.replace(/\s+/g, (run) => (/[\r\n]/.test(run) ? ' ' : run)); if (flat !== field.value) field.value = flat; grow(); });
  field.addEventListener('blur', commit);
  field.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') { event.preventDefault(); field.blur(); }
    else if (event.key === 'Escape') { cancelled = true; field.value = current.document.title; field.blur(); cancelled = false; }
  });
  const title = h(dom, 'h1', { class: 'se-doc-title' });
  const meta = h(dom, 'p', { class: 'se-doc-meta' });
  const actions = h(dom, 'div', { class: 'se-doc-actions' });
  const main = h(dom, 'div', { class: 'se-doc-header-main' }, title, meta);
  const header = h(dom, 'header', {}, main);
  wrapper.append(header);
  function render(): void {
    if (destroyed) return;
    const labels = resolveLabels(current.labels), report = current.document, now = current.now ?? Date.now();
    const editable = current.editable ?? (current.editor !== undefined || current.onTitleChange !== undefined);
    header.className = `se-doc-header${current.className ? ` ${current.className}` : ''}`;
    field.setAttribute('placeholder', labels.header.titlePlaceholder);
    field.setAttribute('aria-label', labels.header.titleLabel);
    if (editable) {
      if (field.parentNode !== title) title.replaceChildren(field);
      if (dom.activeElement !== field) field.value = report.title;
      grow();
    } else title.textContent = report.title || labels.header.titlePlaceholder;
    meta.replaceChildren(
      h(dom, 'span', {}, template(labels.header.revision, { revision: report.revision })),
      h(dom, 'span', {}, h(dom, 'time', { datetime: report.updatedAt, title: absoluteTime(report.updatedAt, current.locale) }, template(labels.header.updated, { time: relativeTime(report.updatedAt, now, labels.save.justNow, current.locale) }))),
      h(dom, 'span', {}, plural(stats(report).words, labels.status.word, labels.status.words)),
      ...(current.meta ?? []));
    if (current.actions?.length) { actions.replaceChildren(...current.actions); header.append(actions); } else actions.remove();
  }
  render();
  const timer = setInterval(() => { if (current.now === undefined) render(); }, 60_000);
  return {
    element: wrapper,
    update(next) { current = { ...current, ...next }; render(); },
    destroy() { if (destroyed) return; destroyed = true; clearInterval(timer); wrapper.remove(); },
  };
}
