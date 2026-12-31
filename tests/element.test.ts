// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { createDocument, createEditor } from '@supersolutions/super-editor-core';
import { defineSuperEditor, type SuperEditorElement } from '@supersolutions/super-editor-element';

const at = '2026-10-05T12:00:00.000Z';
function report(text: string) {
  const editor = createEditor(createDocument({ id: 'doc', title: 'Doc' }, { now: () => at }), { now: () => at });
  const result = editor.apply({ id: 'seed', actor: { id: 'h', kind: 'human' }, baseRevision: 0, operations: [{ type: 'insertBlock', block: { id: 'p1', parentId: null, citationIds: [], content: { type: 'paragraph', runs: [{ text }] } } }] });
  assert.equal(result.ok, true);
  return editor.getSnapshot();
}
function page() {
  const dom = new JSDOM('<!doctype html><body></body>', { pretendToBeVisual: true });
  const { window } = dom;
  defineSuperEditor({ registry: window.customElements, base: window.HTMLElement as unknown as typeof HTMLElement, warn: false });
  const el = window.document.createElement('super-editor') as unknown as SuperEditorElement;
  window.document.body.append(el);
  return { window, el, close: () => window.close() };
}

/** Read through a function, so an earlier assertion does not narrow the property. */
const interactionOf = (element: SuperEditorElement) => element.interactive!.interaction;

test('defineSuperEditor registers once and returns the same class', () => {
  const { window, close } = page();
  const again = defineSuperEditor({ registry: window.customElements, base: window.HTMLElement as unknown as typeof HTMLElement });
  assert.equal(window.customElements.get('super-editor'), again);
  close();
});

test('load renders the document in view mode and rejects an invalid one without losing the current document', () => {
  const { el, close } = page();
  const errors: string[] = [];
  el.addEventListener('error', (e) => errors.push((e as unknown as CustomEvent<{ message: string }>).detail.message));
  assert.equal(el.editor, null);
  assert.equal(el.load(report('Hello element')), true);
  assert.match(el.textContent ?? '', /Hello element/);
  assert.equal(el.querySelector('button'), null, 'view mode has no controls');
  assert.equal(el.load({ schemaVersion: 1, nonsense: true }), false);
  assert.equal(errors.length, 1);
  assert.match(el.textContent ?? '', /Hello element/);
  assert.equal(el.document?.revision, 1);
  close();
});

test('edit mode shows controls and a change reaches the host as an event; view mode re-renders on external edits', () => {
  const { el, close } = page();
  const changes: number[] = [];
  el.addEventListener('change', (e) => changes.push((e as CustomEvent<{ revision: number }>).detail.revision));
  el.load(report('First'));
  el.setAttribute('editor', 'basic');
  el.mode = 'edit';
  const add = [...el.querySelectorAll('button')].find((b) => b.textContent === 'Add block');
  assert.ok(add, 'the basic editor renders the default controls');
  (add as HTMLButtonElement).click();
  assert.deepEqual(changes, [2]);
  assert.equal(el.document?.revision, 2);

  el.mode = 'view';
  const editor = el.editor!;
  const outcome = editor.apply({ id: 'ext', actor: { id: 'a', kind: 'agent' }, baseRevision: 2, operations: [{ type: 'updateBlock', blockId: 'p1', expectedVersion: 1, content: { type: 'paragraph', runs: [{ text: 'Changed by agent' }] } }] });
  assert.equal(outcome.ok, true);
  assert.match(el.textContent ?? '', /Changed by agent/);
  assert.deepEqual(changes, [2, 3]);
  close();
});

test('mode only accepts view or edit, and disconnecting tears the view down', () => {
  const { window, el, close } = page();
  assert.throws(() => { el.mode = 'write' as never; }, RangeError);
  el.load(report('Bye'));
  assert.ok(el.childElementCount > 0);
  el.remove();
  assert.equal(el.childElementCount, 0);
  window.document.body.append(el);
  assert.match(el.textContent ?? '', /Bye/, 'reconnecting renders again');
  close();
});

test('theme attribute reaches the rendered document', () => {
  const { el, close } = page();
  el.setAttribute('theme', 'dark');
  el.load(report('Dark'));
  assert.ok(el.querySelector('[data-se-theme="dark"]'));
  close();
});

test('src loads a document, readonly forces view, and locale, time-zone, density, actor and labels reach the renderer', async () => {
  const { window, close } = page();
  const original = globalThis.fetch;
  const body = report('From src');
  const requested: string[] = [];
  globalThis.fetch = (async (url: string) => { requested.push(String(url)); return new Response(JSON.stringify(body), { status: 200 }); }) as typeof fetch;
  try {
    const el = window.document.createElement('super-editor') as unknown as SuperEditorElement;
    el.setAttribute('mode', 'edit');
    el.setAttribute('editor', 'basic');
    el.setAttribute('density', 'compact');
    el.setAttribute('locale', 'en-US');
    el.setAttribute('time-zone', 'UTC');
    el.setAttribute('actor', 'ana');
    el.setAttribute('src', 'https://docs.example.com/d.json');
    el.labels = { classic: { addBlock: 'Add a block' } } as never;
    const loaded = new Promise((resolve) => el.addEventListener('load', resolve));
    window.document.body.append(el);
    await loaded;
    assert.deepEqual(requested, ['https://docs.example.com/d.json']);
    assert.match(el.textContent ?? '', /From src/);
    assert.match(el.textContent ?? '', /Updated: Oct 5, 2026/);
    assert.ok([...el.querySelectorAll('button')].some((button) => button.textContent === 'Add a block'));
    assert.ok(el.querySelector('[data-se-density="compact"]'));
    el.setAttribute('readonly', '');
    assert.equal(el.mode, 'view');
    assert.equal(el.querySelector('button'), null);

    globalThis.fetch = (async () => new Response('nope', { status: 500 })) as typeof fetch;
    const failures: string[] = [];
    el.addEventListener('error', (event) => failures.push((event as unknown as CustomEvent<{ message: string }>).detail.message));
    assert.equal(await el.reload(), false);
    assert.match(failures[0] ?? '', /500/);
    assert.match(el.textContent ?? '', /From src/, 'the previous document stays');
  } finally { globalThis.fetch = original; close(); }
});

test('mode="edit" is the interactive editor, editor="basic" the classic one, and data-editor says which', () => {
  const { window, el, close } = page();
  el.load(report('Editors'));
  assert.equal(el.getAttribute('data-editor'), null, 'view mode has no editor attribute');
  assert.equal(el.interactive, null);
  el.mode = 'edit';
  assert.equal(el.getAttribute('data-editor'), 'interactive');
  assert.ok(el.querySelector('.se-editor .se-surface'), 'the editing surface is there');
  assert.ok(interactionOf(el));

  // A changed setting is applied in place: the same editor stays, so typing and focus survive.
  const surface = el.querySelector('.se-surface');
  el.setAttribute('theme', 'dark');
  assert.equal(el.querySelector('.se-surface'), surface);
  assert.equal(el.querySelector('.se-editor')?.getAttribute('data-se-theme'), 'dark');
  el.removeAttribute('theme');
  assert.equal(el.querySelector('.se-editor')?.getAttribute('data-se-theme'), null);

  const changes: number[] = [];
  el.addEventListener('change', (event) => { if (event.target === (el as unknown)) changes.push(event.detail.revision); });
  interactionOf(el).commands.setFormat({ font: 'serif' });
  assert.deepEqual(changes, [2]);

  el.setAttribute('editor', 'basic');
  assert.equal(el.getAttribute('data-editor'), 'basic');
  assert.equal(el.interactive, null);
  assert.equal(el.querySelector('.se-surface'), null);
  el.removeAttribute('editor');
  assert.equal(el.getAttribute('data-editor'), 'interactive');
  el.remove();
  assert.equal(el.childElementCount, 0);
  window.document.body.append(el);
  el.mode = 'view';
  assert.equal(el.getAttribute('data-editor'), null, 'leaving edit mode removes it');
  close();
});

test('hosts get typed events and a typed tag without casts', () => {
  const { el, close } = page();
  const messages: string[] = [];
  const revisions: number[] = [];
  // `change` and `error` carry typed details; other events keep their usual types; any other name is still accepted.
  el.addEventListener('error', (e) => messages.push(e.detail.message));
  el.addEventListener('change', (e) => revisions.push(e.detail.revision));
  el.addEventListener('click', (e) => revisions.push(e.clientX));
  el.addEventListener('my-own-event', () => {});
  assert.equal(el.load({ nonsense: true }), false);
  assert.equal(messages.length, 1);
  assert.deepEqual(revisions, []);
  // The default tag is known to the DOM typings, so a query needs no cast.
  const found: SuperEditorElement | null = el.ownerDocument.querySelector('super-editor');
  assert.equal(found, el);
  close();
});
