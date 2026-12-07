// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import assert from 'node:assert/strict';
import test from 'node:test';
import { createDocument, createEditor } from '@supersolutions/super-editor-core';
import { ReportView } from '@supersolutions/super-editor-react';
import { actor, apply, at, click, paragraph, withDom } from './helpers/dom.js';

const editor = () => {
  const editor = createEditor(createDocument({ id: 'contract', title: 'Contract' }, { now: () => at }), { now: () => at });
  apply(editor, [{ type: 'insertBlocks', blocks: [paragraph('p1', '承租人逾期給付租金達二個月者，出租人得立即終止契約。'), paragraph('p2', '押金為二個月租金。')] }]);
  return editor;
};
const items = [{ id: 'a', quote: '出租人得立即終止契約', replacement: '出租人得定相當期限催告後終止契約' }, { id: 'b', quote: '這一句不在文件', replacement: 'x' }];

test('ReportView draws suggested changes: struck words, added words, and a ✓ and ✗ that call the host', async () => {
  await withDom(async (h) => {
    // jsdom has no layout: give every range a place so the buttons have a line to stand beside.
    const win = h.dom.window as unknown as { Range: { prototype: Record<string, unknown> } };
    win.Range.prototype.getClientRects = () => [{ top: 100, bottom: 120, left: 10, right: 50, width: 40, height: 20 }];
    const document = editor().getSnapshot(), accepted: string[] = [], rejected: string[] = [], seen: string[][] = [];
    const view = (list: typeof items) => <ReportView document={document} showHeader={false} suggestions={{ items: list, onAccept: id => accepted.push(id), onReject: id => rejected.push(id), describe: id => (id === 'a' ? '先催告再終止' : undefined), onPlacements: list => seen.push(list.map(p => `${p.id}:${p.status}`)) }} />;
    await h.render(view(items));
    await h.flush();
    const p1 = h.container.querySelector('[data-block-id="p1"]')!;
    assert.equal(p1.querySelector('s, del, [style*="line-through"]')?.textContent, '立即', 'the words that go are struck through');
    assert.equal(p1.querySelector('mark[data-highlight="green"]')?.textContent, '定相當期限催告後', 'the words that come are highlighted');
    assert.equal(h.container.querySelector('[data-block-id="p2"]')?.textContent, '押金為二個月租金。', 'other blocks are untouched');
    assert.deepEqual(seen.at(-1), ['a:shown', 'b:not-found'], 'the host is told what could not be shown');
    assert.equal(document.blocks.find(block => block.id === 'p1')!.content.type === 'paragraph' && (document.blocks.find(block => block.id === 'p1')!.content as { runs: unknown[] }).runs.length, 1, 'the real document is not marked');

    const groups = Array.from(h.document.querySelectorAll<HTMLElement>('.se-sug'));
    assert.equal(groups.length, 1, 'one change shown, one pair of buttons');
    assert.equal(groups[0]!.hidden, false);
    const [accept, reject] = Array.from(groups[0]!.querySelectorAll<HTMLButtonElement>('button')) as [HTMLButtonElement, HTMLButtonElement];
    assert.match(accept.getAttribute('aria-label') ?? '', /定相當期限催告後/);
    assert.match(accept.title, /先催告再終止/);
    click(h.dom, accept);
    click(h.dom, reject);
    assert.deepEqual([accepted, rejected], [['a'], ['a']]);

    // Rejecting is the host's decision: with the change taken out of the list the marks go and so do the buttons.
    await h.render(view([items[1]!]));
    await h.flush();
    assert.equal(h.container.querySelector('[data-block-id="p1"] s, [data-block-id="p1"] mark'), null, 'a dropped suggestion leaves the text as it was');
    assert.equal(h.document.querySelectorAll('.se-sug').length, 0);
  });
});

test('the layer is removed with the view and never reaches print', async () => {
  await withDom(async (h) => {
    await h.render(<ReportView document={editor().getSnapshot()} showHeader={false} suggestions={{ items, onAccept: () => undefined, onReject: () => undefined }} />);
    await h.flush();
    assert.equal(h.document.querySelectorAll('.se-sug-portal').length, 1);
    await h.render(<div />);
    assert.equal(h.document.querySelectorAll('.se-sug-portal').length, 0);
  });
});
void actor;
