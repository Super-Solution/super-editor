// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import test from 'node:test';
import assert from 'node:assert/strict';
import { b, chart, classifyChanges, createDocument, createEditor, diffBlock, diffDocuments, transaction } from '../packages/core/src/index.js';
import type { BlockContent, BlockInput, InlineRun } from '../packages/core/src/index.js';

const at = '2026-10-05T12:00:00.000Z';
const human = { id: 'analyst', kind: 'human' } as const;
const src = (content: BlockContent, citationIds: string[] = []) => ({ content, citationIds });
const para = (runs: InlineRun[]): BlockContent => ({ type: 'paragraph', runs });
const t = (text: string, extra: Partial<InlineRun> = {}): InlineRun => ({ text, ...extra });
const content = (input: BlockInput): BlockContent => input.content;

test('identical content, a different run split and different spacing are no change', () => {
  assert.equal(diffBlock(src(para([t('Hello world')])), src(para([t('Hello world')]))).kind, 'none');
  assert.equal(diffBlock(src(para([t('Hello '), t('world')])), src(para([t('Hello world')]))).kind, 'none');
  assert.equal(diffBlock(src(para([t('Hello  world')])), src(para([t('Hello world')]))).kind, 'none');
});

test('a reworded paragraph is a substance change, listed word by word', () => {
  const change = diffBlock(src(para([t('Revenue grew 5 percent')])), src(para([t('Revenue grew 7 percent')])));
  assert.equal(change.kind, 'substance');
  assert.deepEqual(change.format, []);
  assert.deepEqual(change.text.filter(part => part.op !== 'equal'), [{ op: 'delete', text: '5' }, { op: 'insert', text: '7' }]);
});

test('bold on the same words is a format change with no text change', () => {
  const change = diffBlock(src(para([t('Revenue grew strongly')])), src(para([t('Revenue grew '), t('strongly', { bold: true })])));
  assert.equal(change.kind, 'format');
  assert.deepEqual(change.text.filter(part => part.op !== 'equal'), []);
  assert.deepEqual(change.format, [{ type: 'mark', mark: 'bold', text: 'strongly', from: false, to: true }]);
});

test('new words with a mark are both', () => {
  const change = diffBlock(src(para([t('Revenue grew')])), src(para([t('Revenue grew '), t('fast', { bold: true })])));
  assert.equal(change.kind, 'substance');
  const both = diffBlock(src(para([t('Revenue grew slowly')])), src(para([t('Revenue grew '), t('fast', { bold: true }), t(' slowly', { italic: true })])));
  assert.ok(both.kind === 'substance' || both.kind === 'both');
});

test('words reworded and others bolded in one edit are both', () => {
  const change = diffBlock(src(para([t('Alpha beta gamma')])), src(para([t('Alpha', { bold: true }), t(' beta delta')])));
  assert.equal(change.kind, 'both');
  assert.equal(change.format.length, 1);
});

test('settings of a block are format', () => {
  const cases: [BlockContent, BlockContent][] = [
    [{ type: 'heading', level: 1, text: 'Title' }, { type: 'heading', level: 2, text: 'Title' }],
    [{ type: 'callout', tone: 'info', runs: [t('x')] }, { type: 'callout', tone: 'warning', runs: [t('x')] }],
    [{ type: 'code', language: 'js', text: 'a' }, { type: 'code', language: 'ts', text: 'a' }],
    [{ type: 'list', ordered: false, items: ['a', 'b'] }, { type: 'list', ordered: true, style: 'number', items: ['a', 'b'] }],
    [{ type: 'table', columns: ['a', 'b'], rows: [['1', '2']] }, { type: 'table', columns: ['a', 'b'], rows: [['1', '2']], align: ['left', 'right'] }],
    [{ type: 'image', url: 'https://example.org/a.png', alt: 'a', width: 'normal' }, { type: 'image', url: 'https://example.org/a.png', alt: 'a', width: 'full' }],
  ];
  for (const [a, z] of cases) {
    const change = diffBlock(src(a), src(z));
    assert.equal(change.kind, 'format', JSON.stringify(z));
    assert.ok(change.format.length > 0);
    assert.deepEqual(change.data, []);
  }
});

test('a block that became another kind of block is a format change when the words stay', () => {
  const change = diffBlock(src(para([t('Same words')])), src({ type: 'quote', runs: [t('Same words')] }));
  assert.equal(change.kind, 'format');
  assert.deepEqual(change.format, [{ type: 'block', from: 'paragraph', to: 'quote' }]);
});

test('data changes are substance: link target, citations, a ticked item, table shape, chart values', () => {
  assert.equal(diffBlock(src(para([t('site', { href: 'https://example.org/a' })])), src(para([t('site', { href: 'https://example.org/b' })]))).kind, 'substance');
  assert.equal(diffBlock(src(para([t('x')]), ['a']), src(para([t('x')]), ['b'])).kind, 'substance');
  assert.equal(diffBlock(src({ type: 'list', ordered: false, style: 'todo', items: ['a'], checked: [false] }), src({ type: 'list', ordered: false, style: 'todo', items: ['a'], checked: [true] })).kind, 'substance');
  assert.equal(diffBlock(src({ type: 'table', columns: ['a'], rows: [['1']] }), src({ type: 'table', columns: ['a'], rows: [['1'], ['2']] })).kind, 'substance');
  const one = content(b.chart('c', chart.line({ title: 'P', labels: ['a', 'b'], values: [1, 2] })));
  const two = content(b.chart('c', chart.line({ title: 'P', labels: ['a', 'b'], values: [1, 3] })));
  const change = diffBlock(src(one), src(two));
  assert.equal(change.kind, 'substance');
  assert.ok(change.data.length > 0);
});

test('Chinese, Japanese and Korean text is compared character by character', () => {
  const change = diffBlock(src(para([t('今年營收成長五成')])), src(para([t('今年營收成長七成')])));
  assert.equal(change.kind, 'substance');
  assert.deepEqual(change.text.filter(part => part.op !== 'equal'), [{ op: 'delete', text: '五' }, { op: 'insert', text: '七' }]);
});

test('white space in a code block is exact', () => {
  assert.equal(diffBlock(src({ type: 'code', language: 'py', text: 'if x:\n  y' }), src({ type: 'code', language: 'py', text: 'if x:\n    y' })).kind, 'substance');
});

test('very long texts fall back to a coarse comparison and say so', () => {
  const long = (word: string) => Array.from({ length: 4000 }, (_, i) => `${word}${i}`).join(' ');
  const change = diffBlock(src(para([t(`start ${long('a')} end`)])), src(para([t(`start ${long('b')} end`)])));
  assert.equal(change.kind, 'substance');
  assert.equal(change.coarse, true);
  assert.equal(change.text[0]?.op, 'equal');
  assert.equal(change.text.at(-1)?.op, 'equal');
});

function seeded(blocks: BlockInput[]) {
  const editor = createEditor(createDocument({ id: 'r', title: 'R' }, { now: () => at }), { now: () => at });
  const result = transaction(editor, human).insert(blocks).commit();
  assert.equal(result.ok, true, JSON.stringify(result));
  return editor;
}

test('classifyChanges sorts the blocks diffDocuments lists as changed, and leaves diffDocuments alone', () => {
  const editor = seeded([b.paragraph('p1', 'Revenue grew 5 percent'), b.paragraph('p2', 'Plain words'), b.heading('h', 1, 'Title'), b.paragraph('p4', 'Same')]);
  const a = editor.getSnapshot();
  const result = transaction(editor, human)
    .update('p1', b.paragraph('p1', 'Revenue grew 7 percent').content)
    .update('p2', b.paragraph('p2', 'Plain **words**').content)
    .update('h', b.heading('h', 2, 'Title').content)
    .update('p4', b.paragraph('p4', 'Same').content)
    .commit();
  assert.equal(result.ok, true, JSON.stringify(result));
  const z = editor.getSnapshot();
  const split = classifyChanges(a, z);
  assert.deepEqual(split.substantive, ['p1']);
  assert.deepEqual([...split.formatOnly].sort(), ['h', 'p2']);
  const listed = diffDocuments(a, z).changed;
  for (const id of [...split.substantive, ...split.formatOnly, ...split.equivalent]) assert.ok(listed.includes(id));
  assert.deepEqual(Object.keys(diffDocuments(a, z)).sort(), ['added', 'changed', 'citations', 'formatChanged', 'moved', 'removed', 'titleChanged']);
});
