// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import assert from 'node:assert/strict';
import test from 'node:test';
import { XmlError, ZipError, attribute, childElements, createPackage, decodeXml, firstChild, openPackage, parseXml, textContent, writeZip } from '../packages/formats/opc/src/index.js';

const bytes = (value: string): Uint8Array => new TextEncoder().encode(value);
const refused = (xml: string | Uint8Array, code: XmlError['code'], limits?: Parameters<typeof parseXml>[1]): XmlError => {
  try { parseXml(xml, limits); } catch (error) { assert.ok(error instanceof XmlError, String(error)); assert.equal(error.code, code, error.message); return error; }
  assert.fail(`expected ${code}`);
};

test('parseXml reads elements, namespaces, attributes, entities, CDATA and character references', () => {
  const root = parseXml('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<!-- c --><a:root xmlns:a="urn:a" xmlns="urn:d" a:x="1" y=\'2 &amp; 3\'><item>一&lt;二&#x4E09;&#22235; 😀</item><![CDATA[<raw & text>]]><a:other xmlns:a="urn:b"/><?pi data?></a:root>');
  assert.deepEqual([root.name, root.ns], ['root', 'urn:a']);
  assert.equal(attribute(root, 'x', 'urn:a'), '1'); assert.equal(attribute(root, 'y'), '2 & 3');
  const item = firstChild(root, 'item')!;
  assert.equal(item.ns, 'urn:d', 'the default namespace applies to elements, not attributes');
  assert.equal(textContent(item), '一<二三四 😀');
  assert.equal(textContent(root), '一<二三四 😀<raw & text>');
  assert.equal(childElements(root, 'other')[0]!.ns, 'urn:b', 'a prefix can be rebound below');
});

test('parseXml normalises line ends, attribute white space and keeps text exactly', () => {
  const root = parseXml('<t a="x\ty\nz">a\r\nb\rc  \n</t>');
  assert.equal(attribute(root, 'a'), 'x y z');
  assert.equal(textContent(root), 'a\nb\nc  \n');
});

test('parseXml refuses a DOCTYPE, entities, bad characters, broken structure and limits, each with a code and a position', () => {
  assert.equal(refused('<!DOCTYPE r [<!ENTITY x "y">]><r>&x;</r>', 'unsupported').line, 1);
  refused('<?xml version="1.0"?><!DOCTYPE r SYSTEM "http://example.com/x.dtd"><r/>', 'unsupported');
  assert.match(refused('<r>&nbsp;</r>', 'unsupported').message, /not predefined/);
  refused('<r>&#0;</r>', 'invalid-character'); refused('<r>&#xD800;</r>', 'invalid-character'); refused('<r>a\u0001b</r>', 'invalid-character'); refused('<r>￾</r>', 'invalid-character');
  refused('<r>&amp</r>', 'malformed'); refused('<r><a></b></r>', 'malformed'); refused('<r>', 'malformed'); refused('<r/><s/>', 'malformed'); refused('x<r/>', 'malformed'); refused('<r/>x', 'malformed'); refused('', 'malformed');
  refused('<r a="1" a="2"/>', 'malformed'); refused('<r a=1/>', 'malformed'); refused('<r a="<"/>', 'malformed'); refused('<p:r/>', 'malformed'); refused('<r>]]></r>', 'malformed'); refused('<r><!-- x </r>', 'malformed');
  refused('<r><a><b><c/></b></a></r>', 'too-large', { maxDepth: 3 }); refused('<r><a/><a/><a/></r>', 'too-large', { maxElements: 3 }); refused('<r a="1" b="2" c="3"/>', 'too-large', { maxAttributes: 2 });
  const error = refused('<r>\n  <a>\n</b></r>', 'malformed');
  assert.equal(error.line, 3); assert.match(error.message, /line 3/);
});

test('parseXml does not recurse: very deep nesting is a limit error, not a stack overflow, and a wide document is fast', () => {
  refused('<a>'.repeat(5000) + '</a>'.repeat(5000), 'too-large');
  const wide = `<r>${'<i a="1">text</i>'.repeat(100_000)}</r>`;
  const started = Date.now();
  assert.equal(parseXml(wide).children.length, 100_000);
  assert.ok(Date.now() - started < 3_000, 'a hundred thousand elements parse in under three seconds');
});

test('decodeXml reads UTF-8 with or without a byte order mark and UTF-16 with one, and refuses everything else', () => {
  const text = '<r>文件 😀</r>';
  assert.equal(textContent(parseXml(bytes(text))), '文件 😀');
  assert.equal(textContent(parseXml(new Uint8Array([0xef, 0xbb, 0xbf, ...bytes(text)]))), '文件 😀');
  const utf16 = new Uint8Array(2 + text.length * 2); utf16[0] = 0xff; utf16[1] = 0xfe;
  for (let index = 0; index < text.length; index++) { utf16[2 + index * 2] = text.charCodeAt(index) & 0xff; utf16[3 + index * 2] = text.charCodeAt(index) >> 8; }
  assert.equal(textContent(parseXml(utf16)), '文件 😀');
  assert.throws(() => decodeXml(new Uint8Array([0x3c, 0x72, 0x3e, 0xff, 0xfe, 0x3c])), (error: unknown) => error instanceof XmlError && error.code === 'unsupported');
  assert.throws(() => decodeXml(bytes('<?xml version="1.0" encoding="Shift_JIS"?><r/>')), /Shift_JIS/);
});

test('openPackage reads a package this library wrote: parts, content types and relationships with resolved targets', async () => {
  const pkg = createPackage();
  pkg.addPart('word/document.xml', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml', '<w:document xmlns:w="urn:w"/>');
  pkg.addPart('word/media/image1.png', 'image/png', new Uint8Array([1, 2, 3]));
  pkg.addPart('word/styles.xml', 'application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml', '<s/>');
  pkg.addRelationship(null, { type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument', part: 'word/document.xml' });
  pkg.addRelationship('word/document.xml', { type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles', part: 'word/styles.xml' });
  pkg.addRelationship('word/document.xml', { type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image', part: 'word/media/image1.png' });
  pkg.addRelationship('word/document.xml', { type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink', url: 'https://example.com/a?b=1&c=2' });
  const opened = await openPackage(await pkg.toBytes());
  assert.equal(opened.relationshipOfType(null, '/officeDocument')!.target, 'word/document.xml');
  assert.deepEqual(opened.relationships('word/document.xml').map(rel => [rel.id, rel.target, rel.external]), [['rId1', 'word/styles.xml', false], ['rId2', 'word/media/image1.png', false], ['rId3', 'https://example.com/a?b=1&c=2', true]]);
  assert.equal(opened.contentType('word/media/IMAGE1.PNG'), 'image/png', 'part names compare without regard to case');
  assert.deepEqual([...opened.bytes('word/media/image1.png')!], [1, 2, 3]);
  assert.equal(opened.xml('word/styles.xml')!.name, 's'); assert.equal(opened.xml('missing.xml'), undefined); assert.equal(opened.bytes('missing'), undefined);
});

test('openPackage refuses what is not an Office package, with a ZipError code', async () => {
  const entries = (extra: { path: string; data: string }[]) => writeZip(extra);
  const types = '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>';
  const relationships = (body: string) => `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${body}</Relationships>`;
  const code = async (archive: Promise<Uint8Array>): Promise<string> => { try { await openPackage(await archive); } catch (error) { assert.ok(error instanceof ZipError); return error.code; } return 'none'; };
  assert.equal(await code(entries([{ path: 'a.txt', data: 'x' }])), 'corrupt', 'no content types');
  assert.equal(await code(entries([{ path: '[Content_Types].xml', data: types }])), 'corrupt', 'no package relationships');
  assert.equal(await code(entries([{ path: '[Content_Types].xml', data: '<x/>' }, { path: '_rels/.rels', data: relationships('') }])), 'corrupt');
  assert.equal(await code(entries([{ path: '[Content_Types].xml', data: types }, { path: '_rels/.rels', data: '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="a"/></Relationships>' }])), 'corrupt');
  assert.equal(await code(entries([{ path: '[Content_Types].xml', data: types }, { path: '_rels/.rels', data: relationships('<Relationship Id="a" Type="t" Target="x"/><Relationship Id="a" Type="t" Target="y"/>') }])), 'corrupt', 'a relationship id twice');
  assert.equal(await code(entries([{ path: '[Content_Types].xml', data: types }, { path: '_rels/.rels', data: relationships('<Relationship Id="a" Type="t" Target="../../etc/passwd"/>') }])), 'unsafe-path');
  assert.equal(await code(entries([{ path: '[Content_Types].xml', data: '<!DOCTYPE x><Types/>' }, { path: '_rels/.rels', data: relationships('') }])), 'corrupt', 'a DOCTYPE in the content types');
  assert.equal(await code(Promise.resolve(bytes('not a zip file at all, just text........'))), 'not-a-zip');
});
