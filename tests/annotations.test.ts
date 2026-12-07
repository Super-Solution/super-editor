// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AGENT_ACTIONS, ANNOTATION_LIMITS, annotationActions, createAnnotationBox, createFormatRegistry, createReportService, findQuote, htmlExporter, locateAnnotation, markdownExporter,
  normalizeQuoteText, dropClip, markClipSent, pendingAnnotationClip, resolveActions, runTransportAction, textFormatExporter, type Actor, type AgentActionResult, type AnnotationRecord,
} from '../packages/core/src/index.js';
import { docxExporter } from '../packages/formats/docx/src/index.js';
import { readZip } from '../packages/formats/opc/src/index.js';
import { createHttpHandler } from '../backends/typescript/api/src/index.js';
import { createMcpDispatcher, listTools } from '../backends/typescript/mcp/src/index.js';
import { createResearchExample } from '../examples/report.js';

const agent = { id: 'research-agent', kind: 'agent' as const }, person = { id: 'zou', kind: 'human' as const }, other = { id: 'reviewer', kind: 'agent' as const };
const fixture = () => {
  const editor = createResearchExample(), service = createReportService(editor), box = createAnnotationBox(service);
  return { editor, service, box, table: resolveActions([...AGENT_ACTIONS, ...annotationActions(box)]) };
};
const run = (f: ReturnType<typeof fixture>, name: string, input: unknown, actor: Actor = agent) => runTransportAction(f.table, f.service, name, input, { actor });
const failed = (result: AgentActionResult) => { assert.equal(result.ok, false, JSON.stringify(result)); const bad = result as Extract<AgentActionResult, { ok: false }>; assert.ok(bad.issues.every(issue => issue.hint), 'every issue says what to do'); return bad; };
const edit = (f: ReturnType<typeof fixture>, blockId: string, text: string) => {
  const block = f.editor.getSnapshot().blocks.find(entry => entry.id === blockId)!;
  const result = f.editor.apply({ id: `edit-${blockId}-${f.editor.getSnapshot().revision}`, actor: person, baseRevision: f.editor.getSnapshot().revision, operations: [{ type: 'updateBlock', blockId, expectedVersion: block.version, content: { type: 'paragraph', runs: [{ text }] } }] });
  assert.equal(result.ok, true, JSON.stringify(result));
};
const QUOTE = 'growth moderates while inflation remains uneven';

test('findQuote tells a repeated quote apart by the words around it, and normalizes whitespace', () => {
  const text = normalizeQuoteText('the cap is 12 months.\n\n  The cap is 12 months in total, the cap is 12 months again');
  assert.equal(text, 'the cap is 12 months. The cap is 12 months in total, the cap is 12 months again');
  assert.deepEqual(findQuote(text, 'the cap is 12 months'), { start: 0, end: 20 });
  const second = findQuote(text, 'the cap is 12 months', 'in total, ', ' again');
  assert.equal(text.slice(second!.start - 10, second!.start), 'in total, ');
  assert.equal(findQuote(text, 'absent'), null);
  assert.equal(findQuote(text, ''), null);
});

test('adding an annotation checks the place, records context, and changes nothing in the document', async () => {
  const f = fixture(), before = JSON.stringify(f.service.read());
  const added = await run(f, 'add_annotation', { anchors: [{ blockId: 'macro-summary', quote: `  growth moderates\nwhile inflation   remains uneven ` }], body: 'Which source says inflation is uneven?' }) as Record<string, any>;
  assert.equal(added.ok, true, JSON.stringify(added));
  assert.equal(added.status, 'open'); assert.deepEqual(added.author, agent);
  assert.deepEqual(added.places.map((p: any) => [p.blockId, p.state, p.quote]), [['macro-summary', 'ok', QUOTE]]);
  const record = f.box.get(added.annotationId)!;
  assert.equal(record.parts[0]!.blockVersion, 1); assert.match(record.parts[0]!.prefix!, /Illustrative scenario: $/); assert.match(record.parts[0]!.suffix!, /^\. These fictional/);
  assert.equal(record.queued, false, 'an agent annotation does not ride with the next prompt');
  assert.equal(JSON.stringify(f.service.read()), before, 'the document is untouched');
  assert.equal(f.service.read().revision, 1);
});

test('a place that does not exist is refused with what to do about it', async () => {
  const f = fixture();
  assert.equal(failed(await run(f, 'add_annotation', { anchors: [{ blockId: 'nope', quote: 'x' }], body: 'c' })).issues[0]!.code, 'not-found');
  const quote = failed(await run(f, 'add_annotation', { anchors: [{ blockId: 'macro-summary', quote: 'words that are not there' }], body: 'c' }));
  assert.equal(quote.issues[0]!.path, 'parts[0].quote'); assert.match(quote.issues[0]!.hint!, /exactly|whole block/);
  failed(await run(f, 'add_annotation', { anchors: [], body: 'c' }));
  failed(await run(f, 'add_annotation', { anchors: [{ blockId: 'macro-summary' }], body: '   ' }));
  failed(await run(f, 'add_annotation', { anchors: [{ blockId: 'macro-summary' }], body: 'x'.repeat(ANNOTATION_LIMITS.body + 1) }));
  failed(await run(f, 'add_annotation', { anchors: [{ blockId: 'macro-summary' }], body: 'c', extra: 1 }));
  assert.equal(f.box.list().length, 0, 'nothing refused was stored');
});

test('a comment on a whole block, and one across two blocks, are both annotations', async () => {
  const f = fixture();
  const whole = await run(f, 'add_annotation', { anchors: [{ blockId: 'allocation' }], body: 'Is this chart current?' }) as Record<string, any>;
  assert.equal(whole.ok, true); assert.equal(f.box.get(whole.annotationId)!.parts[0]!.quote, undefined);
  const across = await run(f, 'add_annotation', { anchors: [{ blockId: 'macro-heading', quote: 'measured view' }, { blockId: 'macro-summary', quote: 'inflation remains uneven' }], body: 'These two disagree.' }) as Record<string, any>;
  assert.equal(across.ok, true); assert.equal(across.places.length, 2);
  const onBlock = await run(f, 'list_annotations', { blockId: 'macro-heading' }) as Record<string, any>;
  assert.deepEqual(onBlock.annotations.map((a: any) => a.annotationId), [across.annotationId]);
});

test('the place is found again after edits: ok, moved, edited, orphaned', async () => {
  const f = fixture();
  const made = f.box.add(f.service.read(), { author: person, body: 'check', parts: [{ blockId: 'macro-summary', quote: QUOTE }] });
  assert.equal(made.ok, true);
  const record = (made as { ok: true; value: AnnotationRecord }).value;
  const where = () => locateAnnotation(f.service.read(), record)[0]!;
  assert.equal(where().state, 'ok');
  // other words in the block change: the quote is still there, so the annotation stays exactly on it
  edit(f, 'macro-summary', `Lead-in rewritten. ${QUOTE}. A new ending.`);
  assert.deepEqual([where().state, where().blockId], ['ok', 'macro-summary']);
  const text = 'Lead-in rewritten. ' + QUOTE;
  assert.equal(where().start, text.length - QUOTE.length);
  // the quoted words are rewritten: the comment stays on the block and says so
  edit(f, 'macro-summary', 'Everything here was rewritten.');
  assert.deepEqual([where().state, where().blockId], ['edited', 'macro-summary']);
  // the words reappear in another block: the annotation follows them
  edit(f, 'portfolio-summary', `Moved here: ${QUOTE}.`);
  assert.deepEqual([where().state, where().blockId], ['moved', 'portfolio-summary']);
  const view = await run(f, 'list_annotations', {}) as Record<string, any>;
  assert.deepEqual([view.annotations[0].places[0].state, view.annotations[0].places[0].movedFrom], ['moved', 'macro-summary']);
  // and when they are gone everywhere, it is orphaned, not lost
  edit(f, 'portfolio-summary', 'Nothing of it is left.');
  f.editor.apply({ id: 'drop', actor: person, baseRevision: f.editor.getSnapshot().revision, operations: [{ type: 'deleteBlock', blockId: 'macro-summary', expectedVersion: f.editor.getSnapshot().blocks.find(x => x.id === 'macro-summary')!.version }] });
  assert.equal(where().state, 'orphaned');
  assert.equal(f.box.list().length, 1, 'the annotation is still there for a person to read and delete');
});

test('a thread: replies, resolve and reopen, with who may do what', async () => {
  const f = fixture();
  const mine = (await run(f, 'add_annotation', { anchors: [{ blockId: 'macro-summary', quote: QUOTE }], body: 'Needs a source.' }) as Record<string, any>).annotationId as string;
  const reply = await run(f, 'reply_annotation', { annotationId: mine, text: 'Added in the notes.' }, person) as Record<string, any>;
  assert.deepEqual(reply.replies.map((r: any) => [r.author.id, r.text]), [['zou', 'Added in the notes.']]);
  failed(await run(f, 'reply_annotation', { annotationId: 'missing', text: 'x' }));
  // another agent cannot close or delete it; its author and a person can
  assert.equal(failed(await run(f, 'resolve_annotation', { annotationId: mine }, other)).issues[0]!.path, 'actor');
  assert.equal(failed(await run(f, 'delete_annotation', { annotationId: mine }, other)).issues[0]!.path, 'actor');
  assert.equal(((await run(f, 'resolve_annotation', { annotationId: mine })) as Record<string, any>).status, 'resolved');
  assert.equal(((await run(f, 'list_annotations', {})) as Record<string, any>).total, 0, 'resolved drops out of the default list');
  assert.equal(((await run(f, 'list_annotations', { status: 'all' })) as Record<string, any>).total, 1);
  assert.equal(((await run(f, 'list_annotations', { status: 'resolved' })) as Record<string, any>).annotations[0].resolved.by.id, 'research-agent');
  assert.equal(((await run(f, 'resolve_annotation', { annotationId: mine, resolved: false }, person)) as Record<string, any>).status, 'open');
  // a person's annotation: an agent may reply but not resolve it
  const theirs = f.box.add(f.service.read(), { author: person, body: 'Why 12 months?', parts: [{ blockId: 'portfolio-summary' }] }) as { ok: true; value: AnnotationRecord };
  assert.equal(failed(await run(f, 'resolve_annotation', { annotationId: theirs.value.id })).issues[0]!.path, 'actor');
  assert.equal(((await run(f, 'reply_annotation', { annotationId: theirs.value.id, text: 'Because of the contract.' })) as Record<string, any>).ok, true);
  assert.equal(((await run(f, 'delete_annotation', { annotationId: theirs.value.id }, person)) as Record<string, any>).deleted, true);
  assert.equal(((await run(f, 'delete_annotation', { annotationId: theirs.value.id }, person)) as Record<string, any>).duplicate, true, 'deleting twice is not an error');
});

test('what a person pins goes with the next prompt once, and comes back when they follow up', () => {
  const f = fixture();
  const a = f.box.add(f.service.read(), { author: person, body: 'First', parts: [{ blockId: 'macro-summary', quote: QUOTE }] }) as { ok: true; value: AnnotationRecord };
  const b = f.box.add(f.service.read(), { author: person, body: 'Private note', parts: [{ blockId: 'macro-heading' }], queued: false }) as { ok: true; value: AnnotationRecord };
  f.box.add(f.service.read(), { author: agent, body: 'Agent flag', parts: [{ blockId: 'next-steps' }] });
  assert.deepEqual(f.box.pending().map(r => r.id), [a.value.id], 'only a person\'s queued, open annotation');
  f.box.markSent([a.value.id, 'unknown']);
  assert.deepEqual(f.box.pending(), []);
  assert.ok(f.box.get(a.value.id)!.sentAt);
  f.box.reply(a.value.id, person, 'One more thing');
  assert.deepEqual(f.box.pending().map(r => r.id), [a.value.id], 'a new reply queues it again');
  f.box.setResolved(a.value.id, person, true);
  assert.deepEqual(f.box.pending(), [], 'a resolved annotation is not sent');
  f.box.setQueued(b.value.id, true);
  assert.deepEqual(f.box.pending().map(r => r.id), [b.value.id]);
});

test('the box notifies, saves and restores, and drops what is not a record', () => {
  const f = fixture();
  let calls = 0;
  const off = f.box.subscribe(() => { calls++; });
  f.box.subscribe(() => { throw new Error('a bad listener'); });
  const made = f.box.add(f.service.read(), { author: person, body: 'Keep me', parts: [{ blockId: 'macro-summary', quote: QUOTE }] }) as { ok: true; value: AnnotationRecord };
  f.box.reply(made.value.id, agent, 'Noted');
  assert.equal(calls, 2);
  off(); f.box.setResolved(made.value.id, person, true); assert.equal(calls, 2);
  const saved = JSON.parse(JSON.stringify(f.box.snapshot())) as unknown[];
  const again = createAnnotationBox(f.service, { initial: [...saved, { id: 'junk' }, null, 3] as AnnotationRecord[] });
  assert.deepEqual(again.snapshot(), f.box.snapshot());
  again.clear(); assert.deepEqual(again.list(), []);
  assert.throws(() => createAnnotationBox(f.service, { maxRecords: 0 }), TypeError);
  const small = createAnnotationBox(f.service, { maxRecords: 1 });
  assert.equal(small.add(f.service.read(), { author: person, body: 'a', parts: [{ blockId: 'macro' }] }).ok, true);
  assert.equal(small.add(f.service.read(), { author: person, body: 'b', parts: [{ blockId: 'macro' }] }).ok, false);
});

test('annotations are never part of an export: Markdown, HTML, text and Word are identical with and without them', async () => {
  const f = fixture();
  const registry = createFormatRegistry();
  registry.addExporter(markdownExporter); registry.addExporter(htmlExporter); registry.addExporter(textFormatExporter); registry.addExporter(docxExporter);
  const exportAll = async () => {
    const out: Record<string, string> = {};
    for (const format of ['markdown', 'html', 'text', 'docx']) {
      const result = await registry.export(format, f.service.read());
      assert.equal(result.ok, true, `${format}: ${JSON.stringify(result)}`);
      if (!result.ok) continue;
      out[format] = typeof result.data === 'string' ? result.data : [...(await readZip(result.data)).entries()].map(([name, bytes]) => `${name}:${new TextDecoder().decode((bytes as { data?: Uint8Array }).data ?? (bytes as Uint8Array))}`).join('\n');
    }
    return out;
  };
  const without = await exportAll();
  assert.ok(without.docx!.length > 1000 && without.markdown!.includes('growth moderates'), 'the exports being compared are real');
  const secret = 'SECRET-ANNOTATION-TEXT';
  f.box.add(f.service.read(), { author: person, body: secret, parts: [{ blockId: 'macro-summary', quote: QUOTE }] });
  const second = f.box.add(f.service.read(), { author: agent, body: `${secret} two`, parts: [{ blockId: 'allocation' }] }) as { ok: true; value: AnnotationRecord };
  f.box.reply(second.value.id, person, `${secret} reply`);
  const withThem = await exportAll();
  assert.deepEqual(Object.keys(withThem), ['markdown', 'html', 'text', 'docx']);
  for (const format of Object.keys(without)) {
    assert.equal(withThem[format], without[format], `${format} export is unchanged`);
    assert.ok(!withThem[format]!.includes(secret), `${format} export has no annotation text`);
  }
  assert.ok(!JSON.stringify(f.service.read()).includes(secret), 'the document itself has no annotation text');
});

test('HTTP and MCP serve the five actions; the actor option decides the author; a read-only endpoint serves them because the document is never touched', async () => {
  const f = fixture(), actions = [...AGENT_ACTIONS, ...annotationActions(f.box)];
  const post = (path: string, body: unknown, headers: Record<string, string> = {}) => new Request(`http://local${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  const server = createHttpHandler(f.service, { actions, actor: request => request.headers.get('x-person') ? person : agent });
  const added = await server(post('/actions/add_annotation', { anchors: [{ blockId: 'macro-summary', quote: QUOTE }], body: 'Over HTTP' }, { 'x-person': '1' }));
  assert.equal(added.status, 200);
  const id = ((await added.json()) as any).annotationId as string;
  assert.deepEqual(f.box.get(id)!.author, person);
  const claimed = await server(post('/actions/add_annotation', { anchors: [{ blockId: 'macro-summary' }], body: 'x', author: person }));
  assert.equal(claimed.status, 400, 'an author in the body is not accepted: the transport decides');
  const readOnly = createHttpHandler(f.service, { actions, readOnly: true, actor: agent });
  assert.equal((await readOnly(post('/actions/reply_annotation', { annotationId: id, text: 'Read-only reply' }))).status, 200);
  assert.equal(f.service.read().revision, 1);
  const rpc = (mcp: ReturnType<typeof createMcpDispatcher>, name: string, args: unknown) => mcp({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) as Promise<{ result: { isError?: boolean; structuredContent: Record<string, any> } }>;
  const mcp = createMcpDispatcher(f.service, { actions, actor: agent });
  const listed = await rpc(mcp, 'list_annotations', {});
  assert.equal(listed.result.structuredContent.annotations[0].replies[0].text, 'Read-only reply');
  assert.equal((await rpc(mcp, 'add_annotation', { anchors: [{ blockId: 'macro-summary' }], body: 'Over MCP' })).result.isError, undefined);
  const hints = Object.fromEntries(listTools({ actions }).filter(tool => tool.name.endsWith('annotation') || tool.name.endsWith('annotations')).map(tool => [tool.name, tool.annotations.readOnlyHint]));
  assert.deepEqual(hints, { add_annotation: false, list_annotations: true, reply_annotation: false, resolve_annotation: false, delete_annotation: false });
  assert.ok(listTools({ actions, readOnly: true }).some(tool => tool.name === 'add_annotation'));
});

test('a person\'s pending annotations become one clip for the next prompt, and sending or dropping it takes them off', () => {
  const f = fixture();
  const document = f.editor.getSnapshot();
  assert.equal(pendingAnnotationClip(f.box, document), null, 'nothing pending, no clip');
  const mine = f.box.add(document, { parts: [{ blockId: 'macro-summary', quote: QUOTE }], body: 'Is this still true?', author: person });
  assert.ok(mine.ok);
  f.box.add(document, { parts: [{ blockId: 'macro-summary' }], body: 'Agent note', author: agent });
  const clip = pendingAnnotationClip(f.box, document)!;
  assert.equal(clip.kind, 'annotations');
  assert.equal(clip.docId, document.id);
  assert.equal(clip.marks.length, 1, 'only a person\'s annotation rides with the prompt');
  assert.deepEqual([clip.marks[0]!.note, clip.marks[0]!.quote, clip.marks[0]!.blockId, clip.marks[0]!.author], ['Is this still true?', QUOTE, 'macro-summary', 'zou']);
  markClipSent(f.box, clip);
  assert.equal(pendingAnnotationClip(f.box, document), null, 'sent annotations do not go twice');
  const id = (mine as { value: AnnotationRecord }).value.id;
  f.box.reply(id, agent, 'Checked: yes.');
  assert.equal(pendingAnnotationClip(f.box, document), null, 'the agent\'s own reply is not sent back to the agent');
  f.box.reply(id, person, 'Thanks, but what about Q4?');
  const again = pendingAnnotationClip(f.box, document)!;
  assert.deepEqual(again.marks[0]!.replies, [{ author: 'research-agent', text: 'Checked: yes.' }, { author: 'zou', text: 'Thanks, but what about Q4?' }], 'a person\'s follow-up queues the thread again, with the replies');
  dropClip(f.box, again);
  assert.equal(pendingAnnotationClip(f.box, document), null, 'removing the chip stops it riding');
  assert.equal(f.box.get(id)!.status, 'open', 'dropping the chip keeps the annotation');
});

test('merge takes in records from elsewhere: adds, replaces newer ones, keeps this person\'s queue state, prunes on request', () => {
  const f = fixture(), document = f.editor.getSnapshot();
  const mine = (f.box.add(document, { parts: [{ blockId: 'macro-summary', quote: QUOTE }], body: 'Mine', author: person }) as { value: AnnotationRecord }).value;
  // Times are counted from when the record was made: a fixed calendar date goes stale once the clock passes it.
  const base = Date.parse(mine.updatedAt), now = (n: number) => new Date(base + n * 1000).toISOString();
  f.box.markSent([mine.id], now(1));
  const events: number[] = [];
  f.box.subscribe(() => events.push(1));
  const remoteAgent: AnnotationRecord = { ...mine, id: 'ann_remote', author: agent, body: 'Agent note', queued: false, updatedAt: now(5), createdAt: now(5), replies: [] };
  delete (remoteAgent as { sentAt?: string }).sentAt;
  const newerMine: AnnotationRecord = { ...mine, body: 'Mine, edited elsewhere', updatedAt: now(9), queued: true };
  delete (newerMine as { sentAt?: string }).sentAt;
  assert.deepEqual(f.box.merge([remoteAgent, newerMine, { id: 'junk' } as unknown as AnnotationRecord]), { added: 1, updated: 1, removed: 0 });
  assert.equal(events.length, 1, 'one change event for the whole merge');
  assert.equal(f.box.get('ann_remote')!.author.kind, 'agent');
  const kept = f.box.get(mine.id)!;
  assert.equal(kept.body, 'Mine, edited elsewhere');
  assert.equal(kept.sentAt, now(1), 'what already went out with a message here stays sent');
  assert.equal(kept.queued, mine.queued);
  assert.deepEqual(f.box.merge([{ ...kept, body: 'older', updatedAt: now(2) }]), { added: 0, updated: 0, removed: 0 }, 'an older copy changes nothing');
  assert.equal(events.length, 1, 'a merge that changes nothing is silent');
  assert.deepEqual(f.box.merge([remoteAgent], { prune: true }), { added: 0, updated: 0, removed: 1 });
  assert.deepEqual(f.box.list().map(r => r.id), ['ann_remote']);
});
