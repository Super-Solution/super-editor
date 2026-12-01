// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import assert from 'node:assert/strict';
import test from 'node:test';
import { collapseLineBreaks, headingTitle } from '../packages/core/src/text.js';
import { headingParts } from '../packages/core/src/markdown.js';
import { createDocument, createEditor, createReportService, runAgentAction } from '../packages/core/src/index.js';

// `import_markdown` with `setTitle` read the first line with one regex, `^\s*#\s+(.+?)\s*#*\s*$` (multiline), which backtracks
// cubically on a long run of whitespace: 2,000 spaces took seconds and 4,000 a minute, from any client that can call the tool.
const OLD = /^\s*#\s+(.+?)\s*#*\s*$/m;
const oldTitle = (line: string): string | undefined => OLD.exec(line)?.[1] || undefined;

test('headingTitle answers like the regex it replaced for every short line over the interesting characters', () => {
  const alphabet = [' ', '#', 'a', '\t', '\r', ' ', ' '];
  let checked = 0;
  const walk = (prefix: string, depth: number): void => {
    assert.equal(headingTitle(prefix), oldTitle(prefix), JSON.stringify(prefix));
    checked += 1;
    if (depth === 0) return;
    for (const c of alphabet) walk(prefix + c, depth - 1);
  };
  walk('', 7);
  assert.ok(checked > 800_000);
});

test('headingTitle answers like it on random longer lines, with the heading text in the middle', () => {
  let seed = 11;
  const rnd = (n: number): number => (seed = (seed * 1664525 + 1013904223) >>> 0) % n;
  const alphabet = [' ', ' ', '#', '#', 'a', 'b', '\t', '\r', ' ', '　', '!'];
  for (let i = 0; i < 50_000; i++) {
    const line = Array.from({ length: rnd(40) }, () => alphabet[rnd(alphabet.length)]!).join('');
    assert.equal(headingTitle(line), oldTitle(line), JSON.stringify(line));
  }
});

test('headingTitle takes the title and drops closing hashes', () => {
  assert.equal(headingTitle('# Report'), 'Report');
  assert.equal(headingTitle('#   Report  ##  '), 'Report');
  assert.equal(headingTitle('# Report\r'), 'Report');
  assert.equal(headingTitle('## Report'), undefined);
  assert.equal(headingTitle('Report'), undefined);
  assert.equal(headingTitle('#Report'), undefined);
});

test('headingTitle is fast on a line that is mostly whitespace', () => {
  for (const line of ['# a' + ' '.repeat(200_000) + 'b', '# a' + ' '.repeat(200_000), '#' + ' '.repeat(200_000), '# a' + ' #'.repeat(100_000), '# a ' + ' '.repeat(200_000)]) {
    const start = Date.now();
    headingTitle(line);
    assert.ok(Date.now() - start < 500, `${line.length} chars took ${Date.now() - start} ms`);
  }
});

test('collapseLineBreaks answers like the regex it replaced, for every short string over the interesting characters', () => {
  const alphabet = [' ', '\n', '\r', 'a', '\t', '\u2028', '\u00a0'];
  const old = (text: string): string => text.replace(/\s*\r?\n\s*/g, ' ');
  const walk = (prefix: string, depth: number): void => {
    assert.equal(collapseLineBreaks(prefix), old(prefix), JSON.stringify(prefix));
    if (depth === 0) return;
    for (const c of alphabet) walk(prefix + c, depth - 1);
  };
  walk('', 8);
});

test('long runs of whitespace do not stall an import, a heading edit or an export', () => {
  const actor = { id: 'a', kind: 'agent' as const };
  const clock = (): string => '2026-10-05T07:00:00.000Z';
  const context = { actor, now: clock };
  const service = createReportService(createEditor(createDocument({ id: 'x', title: 'X' }, { now: clock }), { now: clock }));
  const spaces = ' '.repeat(100_000);
  const timed = (what: string, fn: () => unknown): void => {
    const start = Date.now();
    fn();
    assert.ok(Date.now() - start < 1000, `${what} took ${Date.now() - start} ms`);
  };
  timed('import of a heading', () => runAgentAction(service, 'import_markdown', { markdown: `## a${spaces}b`, setTitle: true }, context));
  timed('import of a title line', () => runAgentAction(service, 'import_markdown', { markdown: `# a${spaces}b`, setTitle: true }, context));
  timed('import of a paragraph', () => runAgentAction(service, 'import_markdown', { markdown: `a${spaces}b` }, context));
  timed('export', () => runAgentAction(service, 'export_markdown', {}, context));
});

test('headingParts answers like the regex it replaced', () => {
  const OLD_HEADING = /^ {0,3}(#{1,6})(?:\s+(.*?))?(?:\s+#+)?\s*$/;
  const expected = (line: string): { hashes: string; text: string | undefined } | null => { const m = OLD_HEADING.exec(line); return m ? { hashes: m[1]!, text: m[2] } : null; };
  const alphabet = [' ', '#', 'a', '\t', '\u2028', '\u00a0', '\ufeff'];
  const walk = (prefix: string, depth: number): void => {
    assert.deepEqual(headingParts(prefix), expected(prefix), JSON.stringify(prefix));
    if (depth === 0) return;
    for (const c of alphabet) walk(prefix + c, depth - 1);
  };
  walk('', 8);
  let seed = 5;
  const rnd = (n: number): number => (seed = (seed * 1664525 + 1013904223) >>> 0) % n;
  const mixed = [' ', ' ', '#', '#', '#', 'a', 'b', '\t', '\u2029', '!'];
  for (let i = 0; i < 50_000; i++) {
    const line = Array.from({ length: rnd(30) }, () => mixed[rnd(mixed.length)]!).join('');
    assert.deepEqual(headingParts(line), expected(line), JSON.stringify(line));
  }
  for (const line of ['## a' + ' '.repeat(200_000) + 'b', '## a' + ' #'.repeat(100_000), '#' + ' '.repeat(200_000)]) {
    const start = Date.now();
    headingParts(line);
    assert.ok(Date.now() - start < 500);
  }
});
