// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import assert from 'node:assert/strict';
import test from 'node:test';
import { createAnnotationBox, createDocument, createEditor, createFieldBox, createReportService, createSidecarSync } from '@supersolutions/super-editor-core';
import type { AnnotationRecord, SidecarPage, SidecarStore, SidecarSyncFailure, SidecarTimers } from '@supersolutions/super-editor-core';

const person = { id: 'p', kind: 'human' as const };
const at = (second: number): string => `2026-01-01T00:00:${String(second).padStart(2, '0')}.000Z`;

function setup() {
  const editor = createEditor(createDocument({ id: 'doc', title: 'T' }));
  assert.equal(editor.apply({ id: 'seed', actor: person, baseRevision: 0, operations: [{ type: 'insertBlock', block: { id: 'b', parentId: null, citationIds: [], content: { type: 'paragraph', runs: [{ text: 'Fee: ___ per month' }] } } }] }).ok, true);
  let second = 0, counter = 0;
  const box = createAnnotationBox(createReportService(editor), { now: () => at(++second), newId: () => `a${++counter}` });
  const add = (body: string) => { const result = box.add(editor.getSnapshot(), { parts: [{ blockId: 'b' }], body, author: person }); assert.ok(result.ok); return result.value; };
  return { editor, box, add };
}

function memory(initial: AnnotationRecord[] = []) {
  const records = new Map(initial.map((record) => [record.id, record]));
  const calls: string[] = [];
  let failure: { status?: number } | null = null;
  const fail = (): void => { if (failure) throw Object.assign(new Error('failed'), failure); };
  const store: SidecarStore<AnnotationRecord> = {
    async list() { calls.push('list'); fail(); return structuredClone([...records.values()]); },
    async put(record) { calls.push(`put ${record.id}`); fail(); records.set(record.id, structuredClone(record)); return structuredClone(record); },
    async remove(id) { calls.push(`remove ${id}`); fail(); records.delete(id); },
  };
  return { records, calls, store, failWith(status: { status?: number } | null) { failure = status; }, writes: () => calls.filter((call) => call !== 'list') };
}

function clock() {
  const timeouts = new Map<number, () => void>(), intervals = new Map<number, () => void>();
  let id = 0;
  const timers: SidecarTimers = {
    setTimeout(run) { timeouts.set(++id, run); return id; }, clearTimeout(handle) { timeouts.delete(handle as number); },
    setInterval(run) { intervals.set(++id, run); return id; }, clearInterval(handle) { intervals.delete(handle as number); },
  };
  const settle = async (): Promise<void> => { for (let n = 0; n < 20; n++) await new Promise((resolve) => setImmediate(resolve)); };
  return {
    timers, timeouts, intervals, settle,
    async debounce() { for (const [key, run] of [...timeouts]) { timeouts.delete(key); run(); } await settle(); },
    async poll() { for (const run of intervals.values()) run(); await settle(); },
  };
}

test('what is added, changed and removed here reaches the store once', async () => {
  const { box, add } = setup(), remote = memory(), time = clock();
  const sync = createSidecarSync(box, remote.store, { timers: time.timers, page: null });
  sync.start(); await time.settle();
  const first = add('one');
  assert.deepEqual(remote.writes(), [], 'waits for the debounce');
  await time.debounce();
  await time.poll();
  assert.deepEqual(remote.writes(), ['put a1']);
  box.setQueued(first.id, false);
  await time.debounce();
  assert.deepEqual(remote.writes(), ['put a1'], 'page-only state sends nothing');
  box.edit(first.id, person, 'one, reworded');
  await time.debounce();
  box.remove(first.id, person);
  await time.debounce();
  assert.deepEqual(remote.writes(), ['put a1', 'put a1', 'remove a1']);
  assert.equal(remote.records.size, 0);
  await sync.stop();
});

test('what changes elsewhere is taken in, and removals elsewhere are followed', async () => {
  const source = setup(), made = source.add('from the server');
  const { box, add } = setup(), remote = memory([{ ...made, id: 'server-1' }]), time = clock();
  const before = add('written before the first read');
  const sync = createSidecarSync(box, remote.store, { timers: time.timers, page: null });
  sync.start(); await time.settle(); await time.debounce();
  assert.deepEqual(box.list().map((record) => record.id).sort(), [before.id, 'server-1'].sort());
  assert.deepEqual(remote.writes(), [`put ${before.id}`]);
  remote.records.delete('server-1');
  await time.poll(); await time.debounce();
  assert.deepEqual(box.list().map((record) => record.id), [before.id]);
  assert.deepEqual(remote.writes(), [`put ${before.id}`], 'a removal elsewhere is not sent back');
  await sync.stop();
});

test('a store that reorders keys or rewords a record of the same age is not written to again', async () => {
  const source = setup(), made = source.add('note');
  const reordered = Object.fromEntries(Object.entries(made).reverse()) as AnnotationRecord;
  const { box } = setup(), remote = memory([reordered]), time = clock();
  const sync = createSidecarSync(box, remote.store, { timers: time.timers, page: null });
  sync.start(); await time.settle(); await time.debounce();
  remote.records.set(made.id, { ...reordered, revision: made.revision + 1 });
  await time.poll(); await time.debounce();
  assert.deepEqual(remote.writes(), []);
  await sync.stop();
});

test('a refusal is not repeated, a server error is, and a refused removal comes back', async () => {
  const { box, add } = setup(), remote = memory(), time = clock(), failures: SidecarSyncFailure[] = [];
  const sync = createSidecarSync(box, remote.store, { timers: time.timers, page: null, onError: (failure) => failures.push(failure) });
  sync.start(); await time.settle();
  remote.failWith({ status: 403 });
  const first = add('refused');
  await time.debounce(); await sync.flush();
  assert.deepEqual(remote.writes(), ['put a1']);
  assert.equal(failures[0]?.operation, 'put');
  remote.failWith({ status: 503 });
  box.edit(first.id, person, 'again');
  await time.debounce(); await sync.flush();
  assert.deepEqual(remote.writes(), ['put a1', 'put a1', 'put a1']);
  remote.failWith(null);
  await sync.flush();
  remote.failWith({ status: 403 });
  box.remove(first.id, person);
  await time.debounce();
  remote.failWith(null);
  await time.poll();
  assert.equal(box.get(first.id)?.body, 'again');
  await sync.stop();
});

test('a change made while its request is out is sent afterwards', async () => {
  const { box, add } = setup(), remote = memory(), time = clock();
  let release = (): void => {};
  const put = remote.store.put;
  let held = true;
  remote.store.put = async (record) => { if (held) { held = false; await new Promise<void>((resolve) => { release = resolve; }); } return put(record); };
  const sync = createSidecarSync(box, remote.store, { timers: time.timers, page: null });
  sync.start(); await time.settle();
  const first = add('first words');
  await time.debounce();
  box.edit(first.id, person, 'second words');
  release(); await time.settle(); await time.debounce();
  assert.equal(box.get(first.id)?.body, 'second words');
  assert.equal(remote.records.get(first.id)?.body, 'second words');
  await sync.stop();
});

test('a hidden page does not poll, coming back reads, a gone document ends it, and stop sends the rest', async () => {
  const { box, add } = setup(), remote = memory(), time = clock();
  let listener = (): void => {};
  const page: SidecarPage = { visibilityState: 'hidden', addEventListener: (_type, run) => { listener = run; }, removeEventListener: () => { listener = () => {}; } };
  const sync = createSidecarSync(box, remote.store, { timers: time.timers, page });
  sync.start(); await time.settle();
  await time.poll();
  assert.deepEqual(remote.calls, ['list']);
  page.visibilityState = 'visible'; listener(); await time.settle();
  assert.deepEqual(remote.calls, ['list', 'list']);
  add('unsent at stop');
  await sync.stop();
  assert.deepEqual(remote.writes(), ['put a1']);
  assert.equal(time.intervals.size + time.timeouts.size, 0);
  sync.start(); await time.settle();
  remote.failWith({ status: 404 });
  await time.poll();
  const reads = remote.calls.length;
  await time.poll();
  assert.equal(remote.calls.length, reads);
  await sync.stop();
});

test('the field box syncs the same way', async () => {
  const { editor } = setup();
  const box = createFieldBox(createReportService(editor));
  const saved: string[] = [];
  const time = clock();
  const sync = createSidecarSync(box, { list: async () => [], put: async (record) => { saved.push(record.label); }, remove: async () => {} }, { timers: time.timers, page: null });
  sync.start(); await time.settle();
  const result = await box.define([{ blockId: 'b', label: 'Fee', quote: '___' }], person);
  assert.equal(result.ok, true, JSON.stringify(result));
  await time.debounce();
  assert.deepEqual(saved, ['Fee']);
  await sync.stop();
});
