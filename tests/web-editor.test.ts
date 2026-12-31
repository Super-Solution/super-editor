// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { b, createDocument, createEditor } from '@supersolutions/super-editor-core';
import type { BlockInput, Editor } from '@supersolutions/super-editor-core';
import {
  mountDocumentHeader, mountEmptyDocumentState, mountFindReplace, mountOutline, mountProposalReview, mountReportEditor, mountReportView,
  mountRevisionHistory, mountStatusBar, mountToasts, reportEditorComponent, outlineComponent,
} from '@supersolutions/super-editor-ui';

const at = '2026-10-05T12:00:00.000Z';
let counter = 0;
function seed(blocks: BlockInput[] = sample()): Editor {
  const editor = createEditor(createDocument({ id: 'doc', title: 'Doc' }, { now: () => at }), { now: () => at });
  const result = editor.apply({ id: `web-seed-${++counter}`, actor: { id: 'h', kind: 'human' }, baseRevision: 0, operations: blocks.map((block) => ({ type: 'insertBlock' as const, block })) });
  assert.equal(result.ok, true, JSON.stringify(result));
  return editor;
}
function sample(): BlockInput[] {
  return [b.heading('h', 2, 'Summary'), b.paragraph('p1', 'alpha beta'), b.list('todo', ['one', 'two'], { style: 'todo', checked: [false, false] }), b.toggle('tg', 'More', { open: true }), b.paragraph('inner', 'nested', { parentId: 'tg' }), b.table('t', ['A', 'B'], [['1', '2']])];
}
function page() {
  const dom = new JSDOM('<!doctype html><body><div id="app"></div></body>', { pretendToBeVisual: true });
  const host = dom.window.document.getElementById('app')!;
  const block = (id: string): HTMLElement => host.querySelector<HTMLElement>(`[data-block-id="${id}"]`)!;
  const click = (node: Element): void => { node.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true })); };
  const button = (name: string): HTMLButtonElement => [...host.querySelectorAll('button')].find((entry) => entry.textContent === name || entry.getAttribute('aria-label') === name)!;
  return { dom, window: dom.window, document: dom.window.document, host, block, click, button, close: () => dom.window.close() };
}
const edit = (editor: Editor, text: string): void => {
  const report = editor.getSnapshot(), block = report.blocks.find((entry) => entry.id === 'p1')!;
  assert.equal(editor.apply({ id: `agent-${++counter}`, actor: { id: 'a', kind: 'agent' }, baseRevision: report.revision, operations: [{ type: 'updateBlock', blockId: 'p1', expectedVersion: block.version, content: { type: 'paragraph', runs: [{ text }] } }] }).ok, true);
};

test('mountReportView keeps unchanged blocks and replaces changed ones', () => {
  const { host, block, close } = page();
  const editor = seed();
  const view = mountReportView(host, editor.getSnapshot());
  const heading = block('h').firstElementChild;
  edit(editor, 'changed');
  view.update(editor.getSnapshot());
  assert.match(block('p1').textContent!, /changed/);
  assert.equal(block('h').firstElementChild, heading, 'an untouched block is not redrawn');
  view.update(editor.getSnapshot(), { renderBlockActions: (entry) => { const node = host.ownerDocument.createElement('button'); node.textContent = `Act ${entry.id}`; return node; } });
  assert.ok(block('p1').textContent!.includes('Act p1'));
  view.destroy();
  assert.equal(host.childElementCount, 0);
  close();
});

test('mountReportEditor: click to edit, commands, agent edits, read only and destroy', () => {
  const { host, block, click, button, close } = page();
  const editor = seed();
  const handle = mountReportEditor(host, editor, { portalContainer: false });
  assert.ok(host.querySelector('.se-editor .se-surface .super-editor-document'));
  assert.ok(button('Undo'));

  click(block('p1'));
  assert.equal(handle.interaction.getState().editing?.blockId, 'p1');
  assert.equal(block('p1').querySelectorAll('[contenteditable="true"]').length, 1);

  handle.interaction.commands.setChecked('todo', 0, true);
  assert.equal(block('todo').querySelector('input')!.checked, true);
  handle.interaction.commands.setOpen('tg', false);
  assert.equal(block('tg').querySelector('[aria-expanded]')!.getAttribute('aria-expanded'), 'false');

  handle.interaction.edit.stop();
  edit(editor, 'from the agent');
  assert.match(block('p1').textContent!, /from the agent/);

  handle.update({ readOnly: true });
  assert.ok(host.querySelector('.se-editor[data-se-readonly]'));
  assert.equal(button('Undo').disabled, true);
  click(block('p1'));
  assert.equal(host.querySelector('[contenteditable="true"]'), null);
  handle.update({ readOnly: false, controls: false, theme: 'dark' });
  assert.equal(host.querySelector('.se-controls'), null);
  assert.ok(host.querySelector('.se-editor[data-se-theme="dark"]'));

  handle.destroy();
  assert.equal(host.childElementCount, 0);
  edit(editor, 'after destroy');
  assert.equal(host.childElementCount, 0, 'a destroyed editor stops listening');
  close();
});

test('the component adapters apply only what changed and start over for another editor', () => {
  const { host, close } = page();
  const first = seed(), second = seed([b.paragraph('other', 'second document')]);
  const component = reportEditorComponent(host, { editor: first, portalContainer: false });
  const before = component.handle;
  component.update({ editor: first, portalContainer: false, theme: 'dark' });
  assert.equal(component.handle, before);
  assert.ok(host.querySelector('.se-editor[data-se-theme="dark"]'));
  component.update({ editor: first, portalContainer: false });
  assert.equal(host.querySelector('.se-editor[data-se-theme]'), null, 'a prop left out goes back to its default');
  component.update({ editor: second, portalContainer: false });
  assert.notEqual(component.handle, before);
  assert.match(host.textContent!, /second document/);
  assert.equal(host.querySelectorAll('.se-editor').length, 1);
  component.destroy();
  assert.equal(host.childElementCount, 0);

  const outline = outlineComponent(host, { document: first.getSnapshot() });
  assert.match(host.textContent!, /Summary/);
  outline.update({ document: second.getSnapshot() });
  assert.doesNotMatch(host.textContent!, /Summary/);
  outline.destroy();
  close();
});

test('panels: outline, status bar, header, find and replace, history, proposal review, toasts and quick start', () => {
  const { dom, window, host, button, click, close } = page();
  const editor = seed();
  const slot = (): HTMLElement => { const node = dom.window.document.createElement('div'); host.append(node); return node; };

  const outline = mountOutline(slot(), { document: editor.getSnapshot() });
  assert.match(outline.element.textContent!, /Summary/);
  const status = mountStatusBar(slot(), { document: editor.getSnapshot(), save: { state: 'saving' } });
  assert.match(status.element.textContent!, /words/);
  assert.ok(status.element.querySelector('.se-save[data-state="saving"]'));

  const header = mountDocumentHeader(slot(), { document: editor.getSnapshot(), editor });
  const title = header.element.querySelector('textarea')!;
  title.value = 'Renamed';
  title.dispatchEvent(new window.FocusEvent('blur'));
  assert.equal(editor.getSnapshot().title, 'Renamed');

  const find = mountFindReplace(slot(), { editor, defaultOpen: true, defaultReplace: true });
  const [query, replacement] = [...find.element.querySelectorAll('input')] as [HTMLInputElement, HTMLInputElement];
  query.value = 'alpha';
  query.dispatchEvent(new window.Event('input', { bubbles: true }));
  replacement.value = 'omega';
  click(button('Replace all'));
  assert.match(JSON.stringify(editor.getSnapshot().blocks), /omega beta/);
  find.destroy();

  const chosen: number[] = [];
  const history = mountRevisionHistory(slot(), { revisions: [{ revision: 1, at, actorId: 'h', actorKind: 'human', summary: 'First' }], currentRevision: 1, onSelect: (entry) => chosen.push(entry.revision) });
  click(history.element.querySelector('button')!);
  assert.deepEqual(chosen, [1]);

  const report = editor.getSnapshot();
  const accepted: string[] = [];
  const proposal = mountProposalReview(slot(), { document: report, editor, preview: true, onAccept: (tx) => accepted.push(tx.id), proposal: { id: 'proposal', actor: { id: 'agent', kind: 'agent' }, baseRevision: report.revision, operations: [{ type: 'setTitle', title: 'By the agent' }] } });
  click(button('Accept'));
  assert.deepEqual(accepted, ['proposal']);
  assert.equal(editor.getSnapshot().title, 'By the agent');
  proposal.update({ document: editor.getSnapshot() });
  assert.equal(proposal.element.querySelector('[data-status]')!.getAttribute('data-status'), 'stale');

  const toasts = mountToasts(slot(), { max: 2 });
  toasts.success('one'); toasts.error('two'); toasts.info('three');
  assert.deepEqual(toasts.toasts.map((toast) => toast.message), ['two', 'three']);
  toasts.clear();
  assert.equal(toasts.toasts.length, 0);

  const inserted: string[] = [];
  mountEmptyDocumentState(slot(), { onInsert: (kind) => inserted.push(kind) });
  click(host.querySelector('.se-empty-actions button')!);
  assert.deepEqual(inserted, ['heading']);

  for (const handle of [outline, status, header, history, proposal, toasts]) handle.destroy();
  close();
});
