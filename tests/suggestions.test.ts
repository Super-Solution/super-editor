// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import assert from 'node:assert/strict';
import test from 'node:test';
import { blockText, createDocument, createEditor, normalizeQuoteText, previewSuggestions, validateDocument, type InlineRun, type ResearchDocument } from '../packages/core/src/index.js';

const at = '2026-12-07T00:00:00.000Z', actor = { id: 'person', kind: 'human' as const };
type Spec = { id: string; runs?: InlineRun[]; text?: string; kind?: 'heading' | 'list' };
function doc(blocks: Spec[]): ResearchDocument {
  const editor = createEditor(createDocument({ id: 'contract', title: 'Contract' }, { now: () => at }), { now: () => at });
  const operations = blocks.map(spec => ({
    type: 'insertBlock' as const,
    block: { id: spec.id, parentId: null, citationIds: [], content: spec.kind === 'heading' ? { type: 'heading' as const, level: 2 as const, text: spec.text! } : spec.kind === 'list' ? { type: 'list' as const, ordered: false, items: [spec.text!] } : { type: 'paragraph' as const, runs: spec.runs ?? [{ text: spec.text! }] } },
  }));
  const result = editor.apply({ id: 'seed', actor, baseRevision: 0, operations });
  assert.equal(result.ok, true, JSON.stringify(result));
  return editor.getSnapshot();
}
const runsOf = (document: ResearchDocument, id: string): InlineRun[] => (document.blocks.find(block => block.id === id)!.content as { runs: InlineRun[] }).runs;

test('a suggestion is shown as struck words followed by highlighted words, and only what really changes is marked', () => {
  const source = doc([{ id: 'p1', text: '承租人逾期給付租金達二個月者，出租人得立即終止契約。' }]);
  const { document, placements } = previewSuggestions(source, [{ id: 'a', quote: '出租人得立即終止契約', replacement: '出租人得定相當期限催告後終止契約' }]);
  assert.deepEqual(runsOf(document, 'p1'), [
    { text: '承租人逾期給付租金達二個月者，出租人得' }, { text: '立即', strike: true }, { text: '定相當期限催告後', highlight: 'green' }, { text: '終止契約。' },
  ]);
  const [one] = placements;
  assert.equal(one!.status, 'shown');
  assert.equal(one!.deleted, '立即');
  assert.equal(one!.inserted, '定相當期限催告後');
  const text = normalizeQuoteText(blockText(document.blocks.find(block => block.id === 'p1')!));
  assert.equal(text.slice(one!.deletedAt!.start, one!.deletedAt!.end), '立即');
  assert.equal(text.slice(one!.insertedAt!.start, one!.insertedAt!.end), '定相當期限催告後');
  assert.equal(validateDocument(document).ok, true, 'the preview is still a valid document');
  assert.equal(blockText(source.blocks[0]!), '承租人逾期給付租金達二個月者，出租人得立即終止契約。', 'the document given is not modified');
});

test('a deletion, an insertion and formatting that crosses the quote', () => {
  const source = doc([{ id: 'p1', runs: [{ text: 'The tenant shall pay ' }, { text: 'rent of NT$30,000', bold: true }, { text: ' monthly and shall keep the premises clean.' }] }]);
  const { document, placements } = previewSuggestions(source, [
    { id: 'del', quote: 'and shall keep the premises clean', replacement: '' },
    { id: 'ins', quote: 'rent of NT$30,000 monthly', replacement: 'rent of NT$30,000 monthly in advance' },
  ]);
  assert.deepEqual(placements.map(placement => placement.status), ['shown', 'shown']);
  assert.equal(placements[0]!.inserted, '');
  assert.equal(placements[0]!.insertedAt, undefined);
  assert.equal(placements[1]!.deleted, '');
  assert.equal(placements[1]!.deletedAt, undefined);
  const runs = runsOf(document, 'p1');
  assert.equal(runs.filter(run => run.strike).map(run => run.text).join(''), 'and shall keep the premises clean');
  const added = runs.find(run => run.highlight === 'green')!;
  assert.equal(added.text, ' in advance');
  assert.equal(added.bold, undefined, 'the added words take the look of the run they follow (here the plain one)');
  assert.equal(runs.find(run => run.text === 'rent of NT$30,000')!.bold, true, 'bold stays where it was');
  const text = normalizeQuoteText(blockText(document.blocks[0]!));
  assert.equal(text.slice(placements[1]!.insertedAt!.start, placements[1]!.insertedAt!.end), ' in advance');
});

test('a Latin word is never cut in two, even when the old and the new word share letters', () => {
  const source = doc([{ id: 'p1', text: 'The tenant shall pay on time.' }]);
  const { placements } = previewSuggestions(source, [{ id: 'a', quote: 'shall pay', replacement: 'will pay' }]);
  assert.equal(placements[0]!.deleted, 'shall');
  assert.equal(placements[0]!.inserted, 'will');
});

test('white space in the quote does not have to match, and offsets stay right after a line break', () => {
  const source = doc([{ id: 'p1', text: '第一條\n承租人應按月\n給付租金。' }]);
  const { placements, document } = previewSuggestions(source, [{ id: 'a', quote: '承租人應按月給付租金', replacement: '承租人應於每月五日前給付租金' }]);
  assert.equal(placements[0]!.status, 'shown');
  const text = normalizeQuoteText(blockText(document.blocks[0]!));
  assert.equal(text.slice(placements[0]!.insertedAt!.start, placements[0]!.insertedAt!.end), placements[0]!.inserted);
});

test('what cannot be shown is reported with its reason, never guessed', () => {
  const source = doc([
    { id: 'h', kind: 'heading', text: '第五條 違約金' }, { id: 'p1', text: '違約金為一萬元。' }, { id: 'p2', text: '違約金為一萬元。' }, { id: 'p3', text: '押金為二個月租金。' }, { id: 'l', kind: 'list', text: '附件一：點交清單' },
  ]);
  const { placements, document } = previewSuggestions(source, [
    { id: 'gone', quote: '這句話不在文件裡', replacement: 'x' },
    { id: 'twice', quote: '違約金為一萬元', replacement: '違約金為五千元' },
    { id: 'hinted', quote: '違約金為一萬元', replacement: '違約金為五千元', blockId: 'p2' },
    { id: 'same', quote: '押金為二個月租金', replacement: '押金為二個月租金' },
    { id: 'heading', quote: '第五條 違約金', replacement: '第五條 違約金及損害賠償' },
    { id: 'item', quote: '點交清單', replacement: '點交清單（附照片）' },
    { id: 'again', quote: '違約金為一萬元', replacement: '違約金為三千元', blockId: 'p2' },
  ]);
  assert.deepEqual(placements.map(placement => placement.status), ['not-found', 'ambiguous', 'shown', 'unchanged', 'unsupported', 'unsupported', 'overlap']);
  assert.equal(runsOf(document, 'p1').some(run => run.strike || run.highlight), false, 'nothing is marked in the block the suggestion did not choose');
  assert.equal(runsOf(document, 'p2').filter(run => run.strike).length, 1);
});

test('several suggestions in one block keep their own places', () => {
  const source = doc([{ id: 'p1', runs: [{ text: '甲方應於三十日內付款，逾期按日加付千分之五違約金，並負擔一切費用。' }] }]);
  const { document, placements } = previewSuggestions(source, [
    { id: 'a', quote: '三十日', replacement: '十五日' }, { id: 'b', quote: '千分之五', replacement: '千分之一' }, { id: 'c', quote: '並負擔一切費用', replacement: '' },
  ]);
  assert.deepEqual(placements.map(placement => placement.status), ['shown', 'shown', 'shown']);
  const text = normalizeQuoteText(blockText(document.blocks[0]!));
  for (const placement of placements) {
    if (placement.deletedAt) assert.equal(text.slice(placement.deletedAt.start, placement.deletedAt.end), placement.deleted);
    if (placement.insertedAt) assert.equal(text.slice(placement.insertedAt.start, placement.insertedAt.end), placement.inserted);
  }
  assert.equal(runsOf(document, 'p1').filter(run => run.strike).map(run => run.text).join('|'), '三十|五|並負擔一切費用');
});
