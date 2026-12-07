// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createAnnotationBox, createDocument, createEditor, createFieldBox, createReportService,
  type Actor, type BlockContent,
} from '../packages/core/src/index.js';
import {
  annotationAnchors, blockMarks, fieldAnchors, findAnnotationThread, markedRuns, publicAssetUrl, rawRange, readerLabels, readerRows,
} from '../packages/bindings/react-native/src/reader-model.js';

const person: Actor = { id: 'reviewer', kind: 'human' };
const now = () => '2026-12-07T00:00:00.000Z';

function fixture() {
  const editor = createEditor(createDocument({ id: 'native-report', title: 'Mobile report' }, { now }), { now });
  const block = (id: string, parentId: string | null, content: BlockContent) => ({
    type: 'insertBlock' as const, block: { id, parentId, content, citationIds: [] },
  });
  const result = editor.apply({
    id: 'seed', actor: person, baseRevision: 0, operations: [
      block('section', null, { type: 'section', title: 'Review' }),
      block('toggle', 'section', { type: 'toggle', title: 'Details', open: false }),
      block('details', 'toggle', { type: 'paragraph', runs: [{ text: 'Party:  ' }, { text: '___ 😀', bold: true }] }),
      block('rest', null, { type: 'heading', level: 2, text: 'Follow up' }),
    ],
  });
  assert.ok(result.ok);
  return { editor, service: createReportService(editor), document: result.document };
}

test('native rows keep Core block order and hide only descendants of a folded toggle', () => {
  const { document } = fixture();
  assert.deepEqual(readerRows(document, new Map()).map(({ block, depth }) => [block.id, depth]),
    [['section', 0], ['toggle', 1], ['rest', 0]]);
  assert.deepEqual(readerRows(document, new Map([['toggle', true]])).map(({ block, depth }) => [block.id, depth]),
    [['section', 0], ['toggle', 1], ['details', 2], ['rest', 0]]);
});

test('annotation and field highlights use Core positions without altering formatted runs', async () => {
  const { document, service } = fixture();
  const notes = createAnnotationBox(service, { now });
  const fields = createFieldBox(service, { now });
  const note = notes.add(document, { author: person, body: 'Which party is this?', parts: [{ blockId: 'details', quote: '___ 😀' }] });
  assert.ok(note.ok);
  const added = await fields.define([{ blockId: 'details', quote: '___', label: 'Party' }], person);
  assert.ok(added.ok);
  const block = document.blocks.find(candidate => candidate.id === 'details')!;
  assert.equal(block.content.type, 'paragraph');
  if (block.content.type !== 'paragraph') throw new Error('Expected paragraph');
  const marks = blockMarks(block, annotationAnchors(document, notes.snapshot()).get(block.id), fieldAnchors(document, fields.snapshot()).get(block.id));
  const spans = markedRuns(block.content.runs, marks, 0);
  assert.deepEqual(spans.map(({ run, mark }) => [run.text, run.bold, mark]), [
    ['Party:  ', undefined, undefined], ['___', true, 'field'], [' 😀', true, 'annotation'],
  ]);
  assert.deepEqual(rawRange('A \n  😀 B', 2, 4), { start: 5, end: 7 });
  assert.equal(service.read().revision, document.revision);
});

test('annotation pins and open threads follow moved and orphaned anchors', () => {
  const { document, service } = fixture();
  const box = createAnnotationBox(service, { now });
  const note = box.add(document, { author: person, body: 'Keep this context', parts: [{ blockId: 'details', quote: '___ 😀' }] });
  assert.ok(note.ok);
  const target = document.blocks.find(block => block.id === 'details')!;
  const rest = document.blocks.find(block => block.id === 'rest')!;
  const moved = { ...document, blocks: document.blocks.filter(block => block !== target)
    .map(block => block === rest ? { ...rest, content: target.content } : block) };
  const movedAnchors = annotationAnchors(moved, box.snapshot());
  assert.equal(movedAnchors.get('rest')?.[0]?.parts[0]?.state, 'moved');
  assert.equal(findAnnotationThread(movedAnchors, 'details', note.value.id)?.parts[0]?.state, 'moved');
  const absent = { ...moved, blocks: moved.blocks.filter(block => block.id !== 'rest') };
  const absentAnchors = annotationAnchors(absent, box.snapshot());
  assert.equal(absentAnchors.get(null)?.[0]?.parts[0]?.state, 'orphaned');
  assert.equal(findAnnotationThread(absentAnchors, 'details', note.value.id)?.parts[0]?.state, 'orphaned');
  assert.equal(findAnnotationThread(absentAnchors, 'details', 'removed'), undefined);
});

test('native asset policy requires credential-free HTTPS hostnames and keeps text alternatives available', () => {
  assert.equal(publicAssetUrl('https://assets.example.com/chart.png'), 'https://assets.example.com/chart.png');
  for (const url of [
    'http://assets.example.com/chart.png', 'https://user@assets.example.com/chart.png',
    'https://127.1/path', 'https://0x7f000001/path', 'https://0x7f.0x1/path', 'https://[::1]/path',
    'https://printer.local/path', 'https://printer.local./path', 'https://localhost/path', 'file:///chart.png',
  ]) assert.equal(publicAssetUrl(url), null, url);
  assert.equal(readerLabels('zh-Hant-TW').annotations, '留言');
  assert.equal(readerLabels('en', { annotations: 'Notes' }).annotations, 'Notes');
});
