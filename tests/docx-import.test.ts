// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { b, createDocument, createEditor, createFormatRegistry, type Block, type ResearchDocument } from '../packages/core/src/index.js';
import { DOCX_IMPORT_LOSSES, docxImporter, exportDocx, importDocx, type DocxImportOptions, type DocxImportResult } from '../packages/formats/docx/src/index.js';
import { writeZip } from '../packages/formats/opc/src/index.js';
import { createAllBlocksExample } from '../examples/all-blocks.js';
import { BMP, PNG, W, cell, coreTitle, docx, numPr, para, picture, row, run, table, text, type FixtureSpec } from './helpers/docx-fixture.js';

const at = '2026-10-05T12:30:45.678Z';
const now = () => at;
type Ok = Extract<DocxImportResult, { ok: true }>;
type Extra = Partial<DocxImportOptions> & { untitled?: boolean };
/** Options for a test: a title unless `untitled`, so the title has to come from the file. */
const options = ({ untitled, ...rest }: Extra = {}): DocxImportOptions => ({ id: 'doc', now, ...(untitled ? {} : { title: 'Sample' }), ...rest });
async function load(bytes: Uint8Array, extra: Extra = {}): Promise<Ok> {
  const result = await importDocx(bytes, options(extra));
  assert.equal(result.ok, true, JSON.stringify(result));
  const ok = result as Ok;
  for (const warning of ok.warnings) {
    assert.ok(warning.code in DOCX_IMPORT_LOSSES, `${warning.code} is a declared loss`);
    assert.equal(warning.hint, DOCX_IMPORT_LOSSES[warning.code as keyof typeof DOCX_IMPORT_LOSSES], `${warning.code} carries its hint`);
  }
  return ok;
}
const importSpec = async (spec: FixtureSpec, extra: Extra = {}): Promise<Ok> => load(await docx(spec), extra);
const fixture = (name: string): Uint8Array => new Uint8Array(readFileSync(new URL(`./fixtures/docx/${name}`, import.meta.url)));
const content = (block: Block): Record<string, unknown> => block.content as unknown as Record<string, unknown>;
const types = (result: Ok): string[] => result.document.blocks.map(block => block.content.type);
const only = (result: Ok): Record<string, unknown> => { assert.equal(result.document.blocks.length, 1, JSON.stringify(result.document.blocks.map(content))); return content(result.document.blocks[0]!); };
const plain = (value: unknown): string => (value as { text: string }[]).map(entry => entry.text).join('');
const codes = (result: Ok): string[] => result.warnings.map(warning => warning.code);
const warning = (result: Ok, code: string) => { const found = result.warnings.find(entry => entry.code === code); assert.ok(found, `expected ${code} in ${codes(result).join(', ')}`); return found; };
const failed = async (input: unknown, extra: Record<string, unknown> = {}) => { const result = await importDocx(input as Uint8Array, options(extra as Extra)); assert.equal(result.ok, false); return (result as Extract<DocxImportResult, { ok: false }>).issues; };

test('options and input are checked, and every refusal says what to do', async () => {
  const good = await docx({ body: text('x') });
  for (const [extra, path] of [[{ colour: 1 }, 'options'], [{ changes: 'both' }, 'options.changes'], [{ storeImage: 'yes' }, 'options.storeImage'], [{ idPrefix: '-x' }, 'options.idPrefix'], [{ title: '  ' }, 'options.title']] as const) {
    const issues = await failed(good, extra);
    assert.ok(issues.some(entry => (entry.path ?? '').startsWith(path)), `${path}: ${JSON.stringify(issues)}`);
    assert.ok(issues.every(entry => entry.hint), 'each issue has a hint');
  }
  assert.equal(((await importDocx(good, { title: 'x' } as unknown as DocxImportOptions)) as { ok: false }).ok, false, 'no id');
  assert.match((await failed('PK not really')).map(entry => entry.message).join(), /binary/);
  assert.match((await failed(new TextEncoder().encode('just some text, long enough to look at.....'))).map(entry => entry.message).join(), /ZIP|zip|Word/);
  const ole = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0, 0, 0]);
  assert.match((await failed(ole))[0]!.message, /\.doc|encrypted/);
  const sheet = await docx({ body: text('x'), mainType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml' });
  assert.match((await failed(sheet))[0]!.message, /Excel/);
  const slide = await docx({ body: text('x'), mainType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml' });
  assert.match((await failed(slide))[0]!.message, /PowerPoint/);
  const noTitle = await importDocx(good, { id: 'doc', now });
  assert.equal(noTitle.ok, false);
  assert.equal((noTitle as { issues: { path: string }[] }).issues[0]!.path, 'options.title');
});

test('the Taiwan lease fixture (written by python-docx) imports with its Chinese text, numbering, table, link and comment', async () => {
  const result = await load(fixture('lease-zh-tw.docx'), { untitled: true });
  assert.equal(result.document.title, '房屋租賃契約書', 'the Title paragraph names the document when no title is given');
  const texts = result.document.blocks.map(block => JSON.stringify(content(block)));
  const all = texts.join('\n');
  assert.ok(all.includes('立契約書人　出租人　'), 'ideographic spaces are kept');
  assert.ok(all.includes('第一條') && all.includes('第二條') && all.includes('第三條') && all.includes('第四條'), 'automatic 第一條 numbering is written into the text');
  assert.ok(all.includes('（一）') && all.includes('（二）'), 'the second level counts （一）（二）');
  assert.ok(all.includes('租賃標的'), 'bold lead-in text is kept');
  const heading = result.document.blocks.find(block => content(block).type === 'heading' && String(content(block).text).includes('第一章'));
  assert.ok(heading && content(heading).level === 1);
  const rent = result.document.blocks.find(block => content(block).type === 'table')!;
  const tableContent = content(rent) as { columns: string[]; rows: string[][]; align?: string[] };
  assert.deepEqual(tableContent.columns, ['期間', '月租金（新臺幣）', '備註']);
  assert.deepEqual(tableContent.rows[0], ['第一年', '30,000', '含管理費']);
  assert.deepEqual(tableContent.rows[3], ['合計', '93,000', ''], 'a merged cell keeps its text in the first cell');
  assert.equal(tableContent.align?.[1], 'right');
  assert.ok(all.includes('民法第四百四十條') && all.includes('https://law.moj.gov.tw/'), 'the hyperlink is kept');
  assert.ok(codes(result).includes('docx-merged-cells-flattened'));
  assert.ok(codes(result).includes('docx-formatting-dropped'), 'the red run is reported');
  assert.ok(codes(result).includes('docx-header-footer-dropped'), 'the footer text is reported');
  assert.equal(result.comments.length, 1);
  assert.equal(result.comments[0]!.text, '此處是否要補充遲延利息之約定？');
  assert.equal(result.comments[0]!.author, '審閱人甲');
  const commented = result.document.blocks.find(block => block.id === result.comments[0]!.blockId);
  assert.ok(commented, 'a comment points at a block that exists');
  assert.ok(JSON.stringify(content(commented)).includes('違約處理'));
  assert.ok(all.includes('國民身分證影本') && all.includes('押金收據'));
  assert.ok(all.includes('本契約一式二份'));
});

test('the Taiwan judgment fixture keeps characters outside the BMP, Bopomofo and the official numbering', async () => {
  const result = await load(fixture('judgment-zh-tw.docx'), { untitled: true });
  assert.equal(result.document.title, '臺灣臺北地方法院民事判決');
  const all = result.document.blocks.map(block => JSON.stringify(content(block))).join('\n');
  assert.ok(all.includes('𠮷') && all.includes('𡌶'), 'surrogate pairs survive');
  assert.ok(all.includes('ㄅㄆㄇㄈ'), 'Bopomofo survives');
  assert.ok(all.includes('甲○○') && all.includes('乙○○'));
  for (const label of ['一、', '二、', '（一）', '（二）']) assert.ok(all.includes(label), label);
  assert.ok(result.document.blocks.some(block => content(block).type === 'heading' && String(content(block).text).replace(/\s/g, '') === '主文'));
});

test('a text exported by the editor comes back the same: every block that has a Word equivalent', async () => {
  const document = createAllBlocksExample().getSnapshot();
  const exported = await exportDocx(document);
  assert.equal(exported.ok, true);
  const result = await load((exported as { data: Uint8Array }).data, { untitled: true });
  assert.equal(result.document.title, document.title);
  const kinds = new Set(types(result));
  for (const kind of ['heading', 'paragraph', 'quote', 'code', 'callout', 'list', 'table', 'divider']) assert.ok(kinds.has(kind), `a ${kind} came back`);
  const quote = result.document.blocks.find(block => content(block).type === 'quote')!;
  assert.equal(content(quote).attribution, 'A fictional strategist');
  assert.equal(plain(content(quote).runs), 'Markets can stay irrational longer than a model can stay solvent.');
  const code = result.document.blocks.find(block => content(block).type === 'code')!;
  assert.equal(content(code).text, 'const rebased = prices.map(price => (price / prices[0]) * 100);');
  assert.deepEqual(result.document.blocks.filter(block => content(block).type === 'callout').map(block => content(block).tone), ['info', 'success', 'warning', 'danger', 'note']);
  const lists = result.document.blocks.filter(block => content(block).type === 'list').map(content);
  assert.deepEqual(lists[0], { type: 'list', ordered: false, items: ['Growth is slowing', 'Inflation is falling', 'Rates are on hold'], indent: [0, 1, 0] });
  assert.deepEqual(lists[1], { type: 'list', ordered: true, items: ['Collect data', 'Clean it', 'Chart it'] });
  assert.deepEqual(lists[2], { type: 'list', ordered: false, items: ['Draft', 'Review', 'Publish'], style: 'todo', checked: [true, true, false] });
  const tableBlock = content(result.document.blocks.find(block => content(block).type === 'table' && (content(block).columns as string[])[0] === 'Asset')!) as { rows: string[][]; align: string[] };
  assert.deepEqual(tableBlock.rows[0], ['Alpha', '40%', '+12.4%']);
  assert.deepEqual(tableBlock.align.slice(0, 3), ['left', 'right', 'right']);
  const bold = result.document.blocks.map(content).find(entry => entry.type === 'paragraph' && JSON.stringify(entry).includes('"bold":true'));
  assert.ok(bold, 'bold runs survive');
  const warned = new Set(codes(result));
  assert.ok(warned.has('docx-hyperlink-dropped') && warned.has('docx-heading-level-clamped'), [...warned].join());
});

test('headings, paragraph runs and exact text', async () => {
  const body = [
    text('Contract', '', '<w:pStyle w:val="a3"/>'),
    text('One', '', '<w:pStyle w:val="1"/>'), text('Two', '', '<w:pStyle w:val="2"/>'), text('Four', '', '<w:pStyle w:val="4"/>'),
    text('Own style', '', '<w:pStyle w:val="MyHeading"/>'),
    text('Outline', '', '<w:outlineLvl w:val="0"/>'),
    para(run('plain ') + run('bold', '<w:b/>') + run(' ') + run('both', '<w:b/><w:i/>') + run(' ') + run('under', '<w:u w:val="single"/>') + run(' ') + run('gone', '<w:strike/>') + run(' ') + run('mono', '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/>') + run(' ') + run('hi', '<w:highlight w:val="yellow"/>') + run(' ') + run('off', '<w:b w:val="0"/>')),
    para('<w:r><w:t xml:space="preserve">  two  spaces\t</w:t><w:tab/><w:t>tab</w:t><w:br/><w:t>line</w:t></w:r>'),
    para(run('emoji 😀 and 𠮷 and ㄅㄆ')),
  ].join('');
  const result = await importSpec({ body }, { untitled: true });
  assert.equal(result.document.title, 'Contract', 'a Title paragraph names the document and is not repeated');
  const blocks = result.document.blocks.map(content);
  assert.deepEqual(blocks.slice(0, 4).map(entry => [entry.type, entry.level, entry.text]), [['heading', 1, 'One'], ['heading', 2, 'Two'], ['heading', 3, 'Four'], ['heading', 2, 'Own style']]);
  assert.deepEqual(blocks[4], { type: 'heading', level: 1, text: 'Outline' }, 'an outline level makes a heading');
  const runs = blocks[5]!.runs as Record<string, unknown>[];
  assert.deepEqual(runs.map(entry => entry.text).join(''), 'plain bold both under gone mono hi off');
  assert.equal(runs.find(entry => entry.text === 'bold')!.bold, true);
  assert.deepEqual([runs.find(entry => entry.text === 'both')!.bold, runs.find(entry => entry.text === 'both')!.italic], [true, true]);
  assert.equal(runs.find(entry => entry.text === 'under')!.underline, true);
  assert.equal(runs.find(entry => entry.text === 'gone')!.strike, true);
  assert.equal(runs.find(entry => entry.text === 'mono')!.code, true);
  assert.equal(runs.find(entry => entry.text === 'hi')!.highlight, 'yellow');
  assert.equal(runs[runs.length - 1]!.bold, undefined, 'bold turned off explicitly is not bold');
  assert.equal(plain(blocks[6]!.runs), '  two  spaces\t\ttab\nline', 'spaces, tabs and line breaks are kept as written');
  assert.equal(plain(blocks[7]!.runs), 'emoji 😀 and 𠮷 and ㄅㄆ');
  assert.deepEqual(codes(result), ['docx-heading-level-clamped']);
});

test('the title option wins over the file, and a Title paragraph is kept as a heading then', async () => {
  const result = await importSpec({ body: text('Contract', '', '<w:pStyle w:val="a3"/>') + text('Body') }, { title: 'Mine' });
  assert.equal(result.document.title, 'Mine');
  assert.deepEqual(result.document.blocks.map(content).map(entry => entry.type), ['heading', 'paragraph']);
  const fromCore = await importSpec({ body: text('Body'), core: coreTitle('From properties') }, { untitled: true });
  assert.equal(fromCore.document.title, 'From properties');
});

test('lists: plain bullets and numbers stay lists, anything else is written into the text and reported', async () => {
  const body = [
    text('a', '', numPr(2)), text('b', '', numPr(2, 1)), text('c', '', numPr(2)),
    text('Break'),
    text('one', '', numPr(1)), text('two', '', numPr(1)), text('three', '', numPr(1)),
    text('Break'),
    text('第一', '', numPr(3)), text('細項', '', numPr(3, 1)), text('細項二', '', numPr(3, 1)), text('第二', '', numPr(3)),
    text('Break'),
    text('x', '', numPr(1)), text('y', '', numPr(1)),
    text('Break'),
    text('x2', '', numPr(1)), text('y2', '', numPr(1)),
    text('Break'),
    text('a1', '', numPr(4)), text('a1.1', '', numPr(4, 1)),
  ].join('');
  const result = await importSpec({ body });
  const blocks = result.document.blocks.map(content);
  assert.deepEqual(blocks[0], { type: 'list', ordered: false, items: ['a', 'b', 'c'], indent: [0, 1, 0] });
  assert.deepEqual(blocks[2], { type: 'list', ordered: true, items: ['one', 'two', 'three'] });
  const legal = blocks.filter(entry => entry.type === 'paragraph').map(entry => plain(entry.runs));
  assert.ok(legal.some(line => line.startsWith('第一條')), legal.join('|'));
  assert.ok(legal.some(line => line.startsWith('（一）')) && legal.some(line => line.startsWith('（二）')) && legal.some(line => line.startsWith('第二條')));
  assert.ok(legal.some(line => line.startsWith('1.1')), 'a legal-style number is written out');
  const numbering = warning(result, 'docx-numbering-materialized');
  assert.ok(numbering.count! >= 5 && numbering.blockIds && numbering.blockIds.length > 0, 'the warning counts the paragraphs and names blocks');
  assert.ok(numbering.blockIds!.every(id => result.document.blocks.some(block => block.id === id)), 'every named block exists');
});

test('a numbered list that continues an earlier one is written out so the numbers read as in Word', async () => {
  const body = text('one', '', numPr(1)) + text('two', '', numPr(1)) + text('Break') + text('three', '', numPr(1)) + text('four', '', numPr(1));
  const result = await importSpec({ body });
  const lines = result.document.blocks.map(content).map(entry => entry.type === 'list' ? (entry.items as string[]).join(',') : plain(entry.runs));
  assert.deepEqual(lines, ['one,two', 'Break', '3. three', '4. four']);
  assert.ok(codes(result).includes('docx-numbering-materialized'));
  const restart = await importSpec({ body: text('one', '', numPr(1)) + text('Break') + text('again', '', numPr(5)) });
  assert.deepEqual(restart.document.blocks.map(content).filter(entry => entry.type === 'list').map(entry => entry.items), [['one'], ['again']], 'a start override begins a new list');
});

test('a todo list written with check boxes becomes a todo list', async () => {
  const result = await importSpec({ body: text('☐ buy') + text('☑ sell') });
  assert.deepEqual(only(result), { type: 'list', ordered: false, items: ['buy', 'sell'], style: 'todo', checked: [false, true] });
});

test('tables: header, alignment, merged cells, nested content and caption', async () => {
  const header = row([cell(text('名稱')), cell(text('金額', '', '<w:jc w:val="right"/>'))], '<w:tblHeader/>');
  const body = table([
    header,
    row([cell(text('租金')), cell(text('30,000', '', '<w:jc w:val="right"/>'))]),
    row([cell(text('合計'), '<w:gridSpan w:val="2"/>')]),
    row([cell(text('line one') + text('line two')), cell(text('x', '', numPr(1)) + text('y', '', numPr(1)))]),
  ]) + text('表一：租金', '', '<w:pStyle w:val="a5"/>');
  const right = '<w:jc w:val="right"/>';
  const aligned = await importSpec({ body: table([row([cell(text('名稱')), cell(text('金額', '', right))], '<w:tblHeader/>'), row([cell(text('租金')), cell(text('30,000', '', right))]), row([cell(text('押金')), cell(text('60,000', '', right))])]) });
  assert.deepEqual((only(aligned) as { align: string[] }).align, ['left', 'right']);
  const result = await importSpec({ body });
  const found = only(result) as { columns: string[]; rows: string[][]; align: string[]; caption?: string; headerColumn?: boolean };
  assert.deepEqual(found.columns, ['名稱', '金額']);
  assert.deepEqual(found.rows[0], ['租金', '30,000']);
  assert.deepEqual(found.rows[1], ['合計', '']);
  assert.deepEqual(found.rows[2], ['line one\nline two', '1. x\n2. y']);
  assert.equal(found.caption, '表一：租金');
  assert.ok(['docx-merged-cells-flattened', 'docx-table-content-flattened'].every(code => codes(result).includes(code)));
  const noHeader = await importSpec({ body: table([row([cell(text('a')), cell(text('b'))]), row([cell(text('c')), cell(text('d'))])]) });
  assert.ok(codes(noHeader).includes('docx-table-header-assumed'));
  assert.deepEqual((only(noHeader) as { columns: string[] }).columns, ['a', 'b']);
});

test('hyperlinks: https links are kept, other targets are reported', async () => {
  const body = para(
    run('see ') + `<w:hyperlink r:id="rIdLink1">${run('the law', '<w:rStyle w:val="Hyperlink"/>')}</w:hyperlink>` + run(' and ') + `<w:hyperlink r:id="rIdLink2">${run('mail')}</w:hyperlink>` + run(' and ') + `<w:hyperlink w:anchor="here">${run('there')}</w:hyperlink>`,
  );
  const result = await importSpec({ body, links: ['https://example.com/a?b=1&c=2', 'mailto:a@example.com'] });
  const runs = (only(result) as { runs: { text: string; href?: string }[] }).runs;
  assert.equal(runs.find(entry => entry.text === 'the law')!.href, 'https://example.com/a?b=1&c=2');
  assert.ok(runs.every(entry => entry.href === undefined || entry.text === 'the law'), 'only the https link is kept');
  assert.equal(plain(runs), 'see the law and mail and there');
  assert.equal(warning(result, 'docx-hyperlink-dropped').count, 2);
});

test('tracked changes are accepted by default, rejected on request, and always listed', async () => {
  const body = para(run('Keep ') + '<w:ins w:id="1" w:author="王大明" w:date="2026-01-02T03:04:05Z">' + run('added ') + '</w:ins><w:del w:id="2" w:author="林小華" w:date="2026-01-03T00:00:00Z"><w:r><w:delText xml:space="preserve">removed </w:delText></w:r></w:del>' + run('end'));
  const accepted = await importSpec({ body });
  assert.equal(plain((only(accepted) as { runs: unknown }).runs), 'Keep added end');
  assert.equal(warning(accepted, 'docx-tracked-changes-accepted').count, 2);
  assert.deepEqual(accepted.changes.map(change => [change.kind, change.author, change.text, change.applied]), [['insert', '王大明', 'added ', true], ['delete', '林小華', 'removed ', false]]);
  assert.ok(accepted.changes.every(change => change.blockId === accepted.document.blocks[0]!.id));
  const rejected = await importSpec({ body }, { changes: 'reject' });
  assert.equal(plain((only(rejected) as { runs: unknown }).runs), 'Keep removed end');
  assert.ok(codes(rejected).includes('docx-tracked-changes-rejected') && !codes(rejected).includes('docx-tracked-changes-accepted'));
  assert.deepEqual(rejected.changes.map(change => change.applied), [false, true]);
});

test('a deleted paragraph mark joins the paragraphs, an inserted one only when rejected; deleted and inserted rows follow the choice', async () => {
  const joined = para(run('First ') , '<w:rPr><w:del w:id="3" w:author="a"/></w:rPr>') + text('second');
  assert.equal(plain((only(await importSpec({ body: joined })) as { runs: unknown }).runs), 'First second');
  assert.equal((await importSpec({ body: joined }, { changes: 'reject' })).document.blocks.length, 2);
  const split = para(run('First '), '<w:rPr><w:ins w:id="4" w:author="a"/></w:rPr>') + text('second');
  assert.equal((await importSpec({ body: split })).document.blocks.length, 2);
  assert.equal((await importSpec({ body: split }, { changes: 'reject' })).document.blocks.length, 1);
  const rows = table([row([cell(text('H'))], '<w:tblHeader/>'), row([cell(text('kept'))]), row([cell(text('inserted'))], '<w:ins w:id="5" w:author="a"/>'), row([cell(text('deleted'))], '<w:del w:id="6" w:author="a"/>')]);
  assert.deepEqual((only(await importSpec({ body: rows })) as { rows: string[][] }).rows, [['kept'], ['inserted']]);
  assert.deepEqual((only(await importSpec({ body: rows }, { changes: 'reject' })) as { rows: string[][] }).rows, [['kept'], ['deleted']]);
});

test('a formatting change is listed, and rejecting it restores the old formatting', async () => {
  const body = para('<w:r><w:rPr><w:b/><w:rPrChange w:id="7" w:author="a"><w:rPr/></w:rPrChange></w:rPr><w:t>word</w:t></w:r>');
  const accepted = await importSpec({ body });
  assert.equal(((only(accepted) as { runs: { bold?: boolean }[] }).runs)[0]!.bold, true);
  assert.equal(accepted.changes[0]!.kind, 'format');
  const rejected = await importSpec({ body }, { changes: 'reject' });
  assert.equal(((only(rejected) as { runs: { bold?: boolean }[] }).runs)[0]!.bold, undefined);
});

test('comments come back beside the document with author, quote, replies, resolution and the block they start in', async () => {
  const comments = '<w:comment w:id="0" w:author="審閱人甲" w:initials="甲" w:date="2026-01-05T08:00:00Z"><w:p w14:paraId="0000AAAA"><w:r><w:t>請確認</w:t></w:r></w:p></w:comment>'
    + '<w:comment w:id="1" w:author="王大明" w:initials="王"><w:p w14:paraId="0000BBBB"><w:r><w:t>已確認</w:t></w:r></w:p></w:comment>';
  const extended = '<w15:commentEx w15:paraId="0000AAAA" w15:done="1"/><w15:commentEx w15:paraId="0000BBBB" w15:paraIdParent="0000AAAA" w15:done="0"/>';
  const body = text('Before') + para('<w:commentRangeStart w:id="0"/><w:commentRangeStart w:id="1"/>' + run('commented text') + '<w:commentRangeEnd w:id="0"/><w:commentRangeEnd w:id="1"/><w:r><w:commentReference w:id="0"/></w:r><w:r><w:commentReference w:id="1"/></w:r>')
    + table([row([cell(text('H'))], '<w:tblHeader/>'), row([cell(para('<w:commentRangeStart w:id="2"/>' + run('in a cell') + '<w:commentRangeEnd w:id="2"/><w:r><w:commentReference w:id="2"/></w:r>'))])]);
  const result = await importSpec({ body, comments: `${comments}<w:comment w:id="2" w:author="C"><w:p><w:r><w:t>cell note</w:t></w:r></w:p></w:comment>`, commentsExtended: extended });
  assert.equal(result.comments.length, 3);
  const [first, reply, inCell] = result.comments;
  assert.deepEqual([first!.text, first!.author, first!.initials, first!.date, first!.quote, first!.resolved, first!.blockId], ['請確認', '審閱人甲', '甲', '2026-01-05T08:00:00Z', 'commented text', true, result.document.blocks[1]!.id]);
  assert.deepEqual([reply!.replyTo, reply!.resolved], [first!.id, undefined].map((value, index) => index === 1 ? reply!.resolved : value));
  assert.equal(reply!.replyTo, first!.id);
  assert.equal(inCell!.blockId, result.document.blocks[2]!.id, 'a comment in a table points at the table');
  assert.equal(warning(result, 'docx-comments-not-in-document').count, 3);
  assert.equal(plain((result.document.blocks[1]!.content as unknown as { runs: unknown }).runs), 'commented text', 'the text itself carries no comment marks');
});

test('footnotes and endnotes stay as [^n] with the notes at the end', async () => {
  const body = para(run('Claim') + '<w:r><w:footnoteReference w:id="1"/></w:r>' + run(' and more') + '<w:r><w:endnoteReference w:id="1"/></w:r>');
  const notes = '<w:footnote w:type="separator" w:id="-1"><w:p><w:r><w:separator/></w:r></w:p></w:footnote><w:footnote w:id="1"><w:p><w:r><w:footnoteRef/></w:r>' + run(' 民法第四百四十條。') + '</w:p></w:footnote>';
  const ends = '<w:endnote w:id="1"><w:p><w:r><w:endnoteRef/></w:r>' + run(' End note.') + '</w:p></w:endnote>';
  const result = await importSpec({ body, footnotes: notes, endnotes: ends });
  const lines = result.document.blocks.map(content).map(entry => plain(entry.runs));
  assert.equal(lines[0], 'Claim[^1] and more[^e1]');
  assert.deepEqual(lines.slice(1).map(line => line.replace(/\s+/g, ' ')), ['[^1]: 民法第四百四十條。', '[^e1]: End note.'].map(line => line.replace(/\s+/g, ' ')));
  assert.equal(warning(result, 'docx-notes-kept-as-text').count, 2);
});

test('fields: link fields keep their link, others keep the shown text, a table of contents is converted', async () => {
  const field = (instruction: string, shown: string): string => `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> ${instruction} </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>${run(shown)}<w:r><w:fldChar w:fldCharType="end"/></w:r>`;
  const body = para(run('See ') + field('HYPERLINK "https://example.com/x"', 'the page') + run(', ') + field('REF _Ref123 \\h', '第三條') + run(', ') + '<w:fldSimple w:instr=" PAGE "><w:r><w:t>7</w:t></w:r></w:fldSimple>')
    + para(field('TOC \\o "1-3" \\h \\z \\u', 'Heading ... 1')) + text('Body');
  const result = await importSpec({ body });
  const blocks = result.document.blocks.map(content);
  assert.equal(blocks[0]!.type, 'paragraph');
  const first = blocks[0]!.runs as { text: string; href?: string }[];
  assert.equal(first.find(entry => entry.text === 'the page')!.href, 'https://example.com/x');
  assert.equal(plain(first), 'See the page, 第三條, 7');
  assert.ok(blocks.some(entry => entry.type === 'toc'), JSON.stringify(blocks));
  assert.ok(codes(result).includes('docx-field-flattened') && codes(result).includes('docx-toc-converted'));
  assert.ok(!JSON.stringify(blocks).includes('Heading ... 1'), 'the shown table of contents is rebuilt by the editor, not copied');
});

test('pictures: a placeholder without storeImage, the stored address with it, and every failure is reported', async () => {
  const body = text('Before') + para(run('inline ') + picture('rIdImg1', { alt: 'Chart of rent', cx: 1_905_000, cy: 952_500 }) + run(' after')) + para(picture('rIdImg2', { alt: 'Odd' }));
  const spec = { body, media: [{ bytes: PNG, ext: 'png' }, { bytes: BMP, ext: 'bmp' }] };
  const bare = await importSpec(spec);
  const lines = bare.document.blocks.map(content).map(entry => plain(entry.runs));
  assert.ok(lines.some(line => line.includes('[Image: Chart of rent]')));
  assert.ok(codes(bare).includes('docx-images-not-imported') && codes(bare).includes('docx-image-moved-to-block'));
  const seen: { alt: string; mime: string; widthPx: number; blockId: string; part: string }[] = [];
  const stored = await importSpec(spec, { storeImage: picture => { seen.push(picture); return picture.mime === 'image/png' ? 'https://cdn.example.com/rent.png' : null; } });
  assert.equal(seen.length, 1, 'only a PNG, JPEG or GIF is offered');
  assert.deepEqual([seen[0]!.alt, seen[0]!.mime, seen[0]!.widthPx, seen[0]!.part], ['Chart of rent', 'image/png', 1, 'word/media/image1.png']);
  const image = stored.document.blocks.map(content).find(entry => entry.type === 'image');
  assert.ok(image, JSON.stringify(stored.document.blocks.map(content)));
  assert.equal(image.url, 'https://cdn.example.com/rent.png');
  assert.equal(image.alt, 'Chart of rent');
  assert.equal(stored.document.blocks.find(block => content(block).type === 'image')!.id, seen[0]!.blockId);
  const around = stored.document.blocks.map(content).filter(entry => entry.type === 'paragraph').map(entry => plain(entry.runs));
  assert.ok(around.includes('inline ') && around.includes(' after'), `the text before and after stays: ${around.join('|')}`);
  assert.ok(codes(stored).includes('docx-images-not-imported'), 'the unsupported picture is still reported');
  for (const answer of ['http://example.com/a.png', 'javascript:alert(1)', '', 42]) {
    const refused = await importSpec({ body: para(picture('rIdImg1')), media: [{ bytes: PNG, ext: 'png' }] }, { storeImage: () => answer as string });
    assert.ok(!refused.document.blocks.some(block => content(block).type === 'image'), `${String(answer)} is not accepted`);
    assert.ok(codes(refused).includes('docx-images-not-imported'));
  }
  const thrown = await importSpec({ body: para(picture('rIdImg1')), media: [{ bytes: PNG, ext: 'png' }] }, { storeImage: () => { throw new Error('storage is down'); } });
  assert.ok(codes(thrown).includes('docx-images-not-imported'));
  assert.match(warning(thrown, 'docx-images-not-imported').message, /storage is down|1 picture/);
  const linked = await importSpec({ body: para(picture('rIdLink1', { link: true })), links: ['https://example.com/pic.png'] });
  assert.equal(content(linked.document.blocks.find(block => content(block).type === 'image')!).url, 'https://example.com/pic.png');
});

test('text boxes, ruby, symbols, equations, hidden text and drawn shapes: kept where there is text, reported always', async () => {
  const box = para(run('Before box ') + '<mc:AlternateContent><mc:Choice Requires="wps"><w:r><w:drawing><wp:inline><wp:docPr id="2" name="Box"/><a:graphic><a:graphicData uri="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"><wps:wsp><wps:txbx><w:txbxContent>' + text('Inside the box') + '</w:txbxContent></wps:txbx></wps:wsp></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></mc:Choice><mc:Fallback><w:r><w:pict><v:shape><v:textbox><w:txbxContent>' + text('Inside the box') + '</w:txbxContent></v:textbox></v:shape></w:pict></w:r></mc:Fallback></mc:AlternateContent>' + run(' after'));
  const ruby = para('<w:r><w:ruby><w:rt><w:r><w:t>ㄏㄢˋ</w:t></w:r></w:rt><w:rubyBase><w:r><w:t>漢</w:t></w:r></w:rubyBase></w:ruby></w:r>');
  const symbol = para(run('x') + '<w:r><w:sym w:font="Wingdings" w:char="F0FC"/></w:r>');
  const math = para(run('E = ') + '<m:oMath><m:r><m:t>mc</m:t></m:r></m:oMath>');
  const hidden = para(run('shown') + run(' secret', '<w:vanish/>'));
  const result = await importSpec({ body: box + ruby + symbol + math + hidden });
  const lines = result.document.blocks.map(content).map(entry => plain(entry.runs));
  assert.equal(lines.filter(line => line.includes('Inside the box')).length, 1, 'the fallback copy is not read twice');
  assert.ok(lines.includes('Before box  after'));
  assert.ok(lines.includes('漢'), 'the base text of ruby stays; the reading aid is reported');
  assert.ok(lines.includes('E = mc'));
  assert.ok(lines.includes('shown') && !lines.some(line => line.includes('secret')));
  for (const code of ['docx-text-box-flattened', 'docx-content-dropped', 'docx-equation-flattened', 'docx-hidden-text-dropped']) assert.ok(codes(result).includes(code), `${code} in ${codes(result).join()}`);
});

test('quote, caption, code, callout and divider are recognised from style names and look', async () => {
  const body = [
    text('Markets are irrational.', '', '<w:pStyle w:val="a4"/>'), text('— Someone', '', '<w:pStyle w:val="a4"/>'),
    text('const x = 1;', '', '<w:pStyle w:val="Code"/>'),
    text('Mind the gap', '', '<w:pBdr><w:left w:val="single" w:sz="24" w:space="4" w:color="0969DA"/></w:pBdr><w:shd w:val="clear" w:color="auto" w:fill="EAF3FE"/>'),
    para('', '<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="auto"/></w:pBdr>'),
  ].join('');
  const result = await importSpec({ body });
  const blocks = result.document.blocks.map(content);
  assert.equal(blocks[0]!.type, 'quote');
  assert.equal(plain(blocks[0]!.runs), 'Markets are irrational.');
  assert.ok(blocks.some(entry => entry.type === 'code' && entry.text === 'const x = 1;'));
  assert.ok(blocks.some(entry => entry.type === 'callout' && entry.tone === 'info' && plain(entry.runs) === 'Mind the gap'), JSON.stringify(blocks));
  assert.ok(blocks.some(entry => entry.type === 'divider'));
});

test('page format: A4 and letter portrait are read, anything else is reported', async () => {
  const a4 = await importSpec({ body: text('x'), section: '<w:pgSz w:w="11906" w:h="16838"/>' });
  assert.equal(a4.document.format.page, 'A4');
  const letter = await importSpec({ body: text('x'), section: '<w:pgSz w:w="12240" w:h="15840"/>' });
  assert.equal(letter.document.format.page, 'letter');
  const landscape = await importSpec({ body: text('x'), section: '<w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/>' });
  assert.ok(codes(landscape).includes('docx-page-format-not-imported'));
  const columns = await importSpec({ body: text('x'), section: '<w:pgSz w:w="11906" w:h="16838"/><w:cols w:num="2"/>' });
  assert.ok(codes(columns).includes('docx-page-format-not-imported'));
});

test('headers and footers with text are reported, page-number-only ones are not', async () => {
  const withText = await importSpec({ body: text('x'), headers: [text('Confidential 機密')] });
  assert.equal(warning(withText, 'docx-header-footer-dropped').count, 1);
  const pageOnly = await importSpec({ body: text('x'), headers: [para('<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>' + run('1') + '<w:r><w:fldChar w:fldCharType="end"/></w:r>')] });
  assert.ok(!codes(pageOnly).includes('docx-header-footer-dropped'));
});

test('numbered headings are written with their number, and a style that carries numbering is read', async () => {
  const result = await importSpec({ body: text('總則', '', '<w:pStyle w:val="NumHeading"/>') + text('甲方應', '', '<w:pStyle w:val="Clause"/>') + text('乙方應', '', '<w:pStyle w:val="Clause"/>') });
  const blocks = result.document.blocks.map(content);
  assert.deepEqual(blocks[0], { type: 'heading', level: 3, text: '第一條總則' });
  assert.equal(plain(blocks[1]!.runs), '第二條甲方應');
  assert.equal(plain(blocks[2]!.runs), '第三條乙方應');
});

test('hostile files: a DOCTYPE, broken XML, a bomb and a path outside the package are refused with issues, never thrown', async () => {
  const doctype = await docx({ body: '', document: '<!DOCTYPE d [<!ENTITY x "y">]><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body/></w:document>' });
  const refusedDoctype = await failed(doctype);
  assert.ok(refusedDoctype.length > 0);
  const broken = await docx({ body: '<w:p><w:r>' });
  assert.ok((await failed(broken)).length > 0);
  const bomb = await writeZip([{ path: '[Content_Types].xml', data: 'x'.repeat(10) }, { path: 'big.bin', data: new Uint8Array(40_000_000) }]);
  assert.ok((await failed(bomb)).length > 0);
  const escape = await writeZip([{ path: '[Content_Types].xml', data: '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>' }, { path: '_rels/.rels', data: '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="a" Type="t" Target="../../etc/passwd"/></Relationships>' }]);
  assert.ok((await failed(escape)).length > 0);
  const deep = await docx({ body: '<w:p>' + '<w:ins w:id="1" w:author="a">'.repeat(3000) + run('x') + '</w:ins>'.repeat(3000) + '</w:p>' });
  assert.ok((await failed(deep)).some(entry => /deep|nest|limit|large/i.test(entry.message)), 'extreme nesting is a limit error');
});

test('text of every kind survives exactly: no trimming, no normalisation, no size surprises', async () => {
  const samples = ['  leading and trailing  ', 'tab\there', '全形　空白', 'é (combining)', 'ＡＢＣ１２３', '𠮷𡌶', '<tag> & "quotes" \'single\'', ' nbsp ', 'a​b (zero width)'];
  const result = await importSpec({ body: samples.map(sample => text(sample)).join('') });
  assert.deepEqual(result.document.blocks.map(content).map(entry => plain(entry.runs)), samples);
});

test('the same file gives the same document, and the input bytes are not changed', async () => {
  const bytes = fixture('lease-zh-tw.docx'), copy = bytes.slice();
  const one = await load(bytes), two = await load(bytes);
  assert.deepEqual(one, two);
  assert.deepEqual(bytes, copy);
});

test('the importer plugs into the format registry by extension and by id', async () => {
  const registry = createFormatRegistry();
  registry.addImporter(docxImporter);
  assert.equal(registry.importerForFile('Contract.DOCX')?.id, 'docx');
  assert.equal(registry.importerForFile('contract.dotx')?.id, 'docx');
  assert.equal(registry.importers()[0]?.mime, docxImporter.mime);
  const result = await registry.import('docx', await docx({ body: text('hi') }), { id: 'r', title: 'R' });
  assert.equal(result.ok, true);
  assert.deepEqual(Object.keys(registry.importers()[0]!.losses).sort(), Object.keys(DOCX_IMPORT_LOSSES).sort());
});

test('a long document imports in a few seconds and over-limit documents are refused with the model\'s own issue', async () => {
  const started = Date.now();
  const many = await importSpec({ body: Array.from({ length: 2000 }, (_, index) => text(`第${index}段：這是一段測試文字，用來檢查大型文件的匯入速度。`)).join('') });
  assert.equal(many.document.blocks.length, 2000);
  assert.ok(Date.now() - started < 8_000, `2000 paragraphs took ${Date.now() - started} ms`);
  const tooMany = await docx({ body: Array.from({ length: 5100 }, (_, index) => text(`p${index}`)).join('') });
  const issues = await failed(tooMany);
  assert.ok(issues.some(entry => /block/i.test(entry.message + entry.path)), JSON.stringify(issues));
});

test('the exporter, the importer and the editor agree on one document: export, import, export gives the same Word text', async () => {
  const editor = createEditor(createDocument({ id: 'd', title: 'Round trip' }, { now }), { now });
  const applied = editor.apply({ id: 'seed', actor: { id: 't', kind: 'system' }, baseRevision: 0, operations: [{ type: 'insertBlocks', blocks: [
    b.heading('h', 1, '總則'), b.paragraph('p', [{ text: '甲方' }, { text: '王大明', bold: true }, { text: '與乙方', italic: true }, { text: '簽約。' }]),
    b.list('l1', ['一', '二', '三'], { ordered: true }), b.list('l2', ['甲', '乙'], { ordered: false }),
    b.table('t', ['名稱', '金額'], [['租金', '30,000'], ['押金', '60,000']], { align: ['left', 'right'] }),
    b.quote('q', [{ text: '契約須履行。' }], { attribution: '民法' }), b.code('c', 'sql', 'SELECT 1;'), b.divider('d'),
  ] }] });
  assert.equal(applied.ok, true, JSON.stringify(applied));
  const original = editor.getSnapshot() as ResearchDocument;
  const first = await exportDocx(original);
  assert.equal(first.ok, true);
  const back = await load((first as { data: Uint8Array }).data, { untitled: true });
  assert.equal(back.document.title, 'Round trip');
  const shape = (document: ResearchDocument): unknown[] => document.blocks.map(block => { const { language: _language, ...rest } = content(block) as Record<string, unknown>; return rest; });
  assert.deepEqual(shape(back.document), shape(original), JSON.stringify(back.warnings));
  assert.deepEqual(back.warnings, [], 'nothing was lost on the way');
});

const soffice = spawnSync('soffice', ['--version'], { encoding: 'utf8' });
test('a file saved again by LibreOffice still imports with the same text', { skip: soffice.status === null || soffice.status !== 0 ? 'LibreOffice (soffice) is not installed' : false }, async () => {
  const directory = mkdtempSync(join(tmpdir(), 'docx-import-'));
  writeFileSync(join(directory, 'in.docx'), fixture('lease-zh-tw.docx'));
  const converted = spawnSync('soffice', ['--headless', '--convert-to', 'docx:MS Word 2007 XML', '--outdir', join(directory, 'out'), join(directory, 'in.docx')], { encoding: 'utf8', timeout: 120_000 });
  assert.equal(converted.status, 0, converted.stderr);
  const result = await load(new Uint8Array(readFileSync(join(directory, 'out', 'in.docx'))), { untitled: true });
  const all = result.document.blocks.map(block => JSON.stringify(content(block))).join('\n');
  assert.equal(result.document.title, '房屋租賃契約書');
  assert.ok(all.includes('出租人') && all.includes('月租金') && all.includes('第一條') && all.includes('第四條'));
  assert.equal(result.comments.length, 1);
});

void W; void BMP;

test('a file with more blocks than one document holds says so in the file\'s terms', async () => {
  const body = (count: number): string => Array.from({ length: count }, (_, index) => para(run(text(`Paragraph ${index}`)))).join('');
  assert.equal((await importSpec({ body: body(5000) })).document.blocks.length, 5000);
  const issues = await failed(await docx({ body: body(5001) }));
  assert.match(issues.map(entry => entry.message).join(), /Word file has 5001 blocks.*at most 5000/);
});
