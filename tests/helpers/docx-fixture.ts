// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import { writeZip } from '../../packages/formats/opc/src/index.js';

/**
 * Builds small Word files by hand, so a test can say exactly what is in the file (tracked changes, fields, text boxes, notes, odd
 * numbering) without a Word processor. The XML here is written to what Word itself writes; fixtures made by other writers are in
 * tests/fixtures/docx.
 */
export const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const NAMESPACES = [
  `xmlns:w="${W}"`, 'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"', 'xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"',
  'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"', 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"',
  'xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"', 'xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"', 'xmlns:v="urn:schemas-microsoft-com:vml"',
  'xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"', 'xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml"', 'xmlns:w15="http://schemas.microsoft.com/office/word/2012/wordml"',
].join(' ');
const HEADER = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
const CT = 'application/vnd.openxmlformats-officedocument.wordprocessingml.';

export const esc = (value: string): string => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** A run. `props` is the inside of `w:rPr`. */
export const run = (value: string, props = ''): string => `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ''}<w:t xml:space="preserve">${esc(value)}</w:t></w:r>`;
/** A paragraph. `content` is the runs; `props` is the inside of `w:pPr`. */
export const para = (content: string, props = ''): string => `<w:p>${props ? `<w:pPr>${props}</w:pPr>` : ''}${content}</w:p>`;
export const text = (value: string, props = '', paraProps = ''): string => para(run(value, props), paraProps);
export const numPr = (numId: number, level = 0): string => `<w:numPr><w:ilvl w:val="${level}"/><w:numId w:val="${numId}"/></w:numPr>`;
export const cell = (content: string, props = ''): string => `<w:tc>${props ? `<w:tcPr>${props}</w:tcPr>` : ''}${content || '<w:p/>'}</w:tc>`;
export const row = (cells: string[], props = ''): string => `<w:tr>${props ? `<w:trPr>${props}</w:trPr>` : ''}${cells.join('')}</w:tr>`;
export const table = (rows: string[]): string => `<w:tbl><w:tblPr/><w:tblGrid/>${rows.join('')}</w:tbl>`;

/** Four numbering definitions: 1 decimal "1.", 2 bullet, 3 "第%1條" with "（%2）" below, 4 "%1.%2" legal style. */
export const NUMBERING = `${HEADER}<w:numbering xmlns:w="${W}">
<w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/></w:lvl><w:lvl w:ilvl="1"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%2."/></w:lvl></w:abstractNum>
<w:abstractNum w:abstractNumId="1"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/></w:lvl><w:lvl w:ilvl="1"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="o"/></w:lvl></w:abstractNum>
<w:abstractNum w:abstractNumId="2"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="taiwaneseCounting"/><w:suff w:val="nothing"/><w:lvlText w:val="第%1條"/></w:lvl><w:lvl w:ilvl="1"><w:start w:val="1"/><w:numFmt w:val="taiwaneseCounting"/><w:lvlText w:val="（%2）"/></w:lvl></w:abstractNum>
<w:abstractNum w:abstractNumId="3"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/></w:lvl><w:lvl w:ilvl="1"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1.%2"/></w:lvl></w:abstractNum>
<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num><w:num w:numId="3"><w:abstractNumId w:val="2"/></w:num><w:num w:numId="4"><w:abstractNumId w:val="3"/></w:num>
<w:num w:numId="5"><w:abstractNumId w:val="0"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride></w:num>
</w:numbering>`;

/** A style sheet in the shape Word writes: built-in styles with their English names, whatever the interface language. */
export const STYLES = `${HEADER}<w:styles xmlns:w="${W}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="新細明體"/><w:sz w:val="22"/></w:rPr></w:rPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="a"><w:name w:val="Normal"/></w:style>
<w:style w:type="paragraph" w:styleId="1"><w:name w:val="heading 1"/><w:basedOn w:val="a"/><w:pPr><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="32"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="2"><w:name w:val="heading 2"/><w:basedOn w:val="a"/><w:pPr><w:outlineLvl w:val="1"/></w:pPr></w:style>
<w:style w:type="paragraph" w:styleId="4"><w:name w:val="heading 4"/><w:basedOn w:val="a"/></w:style>
<w:style w:type="paragraph" w:styleId="a3"><w:name w:val="Title"/><w:basedOn w:val="a"/></w:style>
<w:style w:type="paragraph" w:styleId="a4"><w:name w:val="Quote"/><w:basedOn w:val="a"/><w:rPr><w:i/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="a5"><w:name w:val="caption"/><w:basedOn w:val="a"/></w:style>
<w:style w:type="paragraph" w:styleId="Code"><w:name w:val="Code Block"/><w:basedOn w:val="a"/></w:style>
<w:style w:type="paragraph" w:styleId="MyHeading"><w:name w:val="標題一（自訂）"/><w:basedOn w:val="2"/></w:style>
<w:style w:type="paragraph" w:styleId="Clause"><w:name w:val="條文"/><w:basedOn w:val="a"/><w:pPr><w:numPr><w:numId w:val="3"/></w:numPr></w:pPr></w:style>
<w:style w:type="paragraph" w:styleId="NumHeading"><w:name w:val="heading 3"/><w:basedOn w:val="a"/><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="3"/></w:numPr><w:outlineLvl w:val="2"/></w:pPr></w:style>
<w:style w:type="character" w:default="1" w:styleId="a0"><w:name w:val="Default Paragraph Font"/></w:style>
<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:basedOn w:val="a0"/><w:rPr><w:color w:val="0563C1"/><w:u w:val="single"/></w:rPr></w:style>
<w:style w:type="character" w:styleId="Strong"><w:name w:val="Strong"/><w:basedOn w:val="a0"/><w:rPr><w:b/></w:rPr></w:style>
</w:styles>`;

export type FixtureSpec = {
  body: string;
  /** Content of `w:sectPr` for the body, if any. */
  section?: string;
  styles?: string | false;
  numbering?: string | false;
  comments?: string;
  commentsExtended?: string;
  footnotes?: string;
  endnotes?: string;
  /** Header and footer parts, referenced from the body's section properties. */
  headers?: string[];
  /** External hyperlink targets, available as `rIdLink1`, `rIdLink2`, … */
  links?: string[];
  /** Embedded pictures, available as `rIdImg1`, … */
  media?: { bytes: Uint8Array; ext: string }[];
  /** Relationships of the footnotes part. */
  footnoteLinks?: string[];
  core?: string;
  mainType?: string;
  /** The whole of `word/document.xml`, replacing the generated one (to write a file that is not well-formed). */
  document?: string;
  /** Extra raw entries, to break things on purpose. */
  extra?: { path: string; data: string | Uint8Array }[];
};

export async function docx(spec: FixtureSpec): Promise<Uint8Array> {
  const mainType = spec.mainType ?? `${CT}document.main+xml`;
  const rels: string[] = [];
  const parts: { path: string; data: string | Uint8Array }[] = [];
  const types: string[] = [];
  const add = (path: string, type: string, data: string | Uint8Array): void => { parts.push({ path, data }); types.push(`<Override PartName="/${path}" ContentType="${type}"/>`); };
  if (spec.styles !== false) { add('word/styles.xml', `${CT}styles+xml`, spec.styles ?? STYLES); rels.push(`<Relationship Id="rIdStyles" Type="${REL}styles" Target="styles.xml"/>`); }
  if (spec.numbering !== false) { add('word/numbering.xml', `${CT}numbering+xml`, spec.numbering ?? NUMBERING); rels.push(`<Relationship Id="rIdNum" Type="${REL}numbering" Target="numbering.xml"/>`); }
  if (spec.comments) { add('word/comments.xml', `${CT}comments+xml`, `${HEADER}<w:comments ${NAMESPACES}>${spec.comments}</w:comments>`); rels.push(`<Relationship Id="rIdComments" Type="${REL}comments" Target="comments.xml"/>`); }
  if (spec.commentsExtended) { add('word/commentsExtended.xml', 'application/vnd.openxmlformats-officedocument.wordprocessingml.commentsExtended+xml', `${HEADER}<w15:commentsEx ${NAMESPACES}>${spec.commentsExtended}</w15:commentsEx>`); rels.push('<Relationship Id="rIdCommentsEx" Type="http://schemas.microsoft.com/office/2011/relationships/commentsExtended" Target="commentsExtended.xml"/>'); }
  if (spec.footnotes) {
    add('word/footnotes.xml', `${CT}footnotes+xml`, `${HEADER}<w:footnotes ${NAMESPACES}>${spec.footnotes}</w:footnotes>`); rels.push(`<Relationship Id="rIdNotes" Type="${REL}footnotes" Target="footnotes.xml"/>`);
    if (spec.footnoteLinks?.length) parts.push({ path: 'word/_rels/footnotes.xml.rels', data: `${HEADER}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${spec.footnoteLinks.map((url, index) => `<Relationship Id="rIdLink${index + 1}" Type="${REL}hyperlink" Target="${esc(url)}" TargetMode="External"/>`).join('')}</Relationships>` });
  }
  if (spec.endnotes) { add('word/endnotes.xml', `${CT}endnotes+xml`, `${HEADER}<w:endnotes ${NAMESPACES}>${spec.endnotes}</w:endnotes>`); rels.push(`<Relationship Id="rIdEnd" Type="${REL}endnotes" Target="endnotes.xml"/>`); }
  const references = (spec.headers ?? []).map((xml, index) => {
    add(`word/header${index + 1}.xml`, `${CT}header+xml`, `${HEADER}<w:hdr ${NAMESPACES}>${xml}</w:hdr>`);
    rels.push(`<Relationship Id="rIdHdr${index + 1}" Type="${REL}header" Target="header${index + 1}.xml"/>`);
    return `<w:headerReference w:type="default" r:id="rIdHdr${index + 1}"/>`;
  }).join('');
  (spec.links ?? []).forEach((url, index) => rels.push(`<Relationship Id="rIdLink${index + 1}" Type="${REL}hyperlink" Target="${esc(url)}" TargetMode="External"/>`));
  const defaults = ['<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>', '<Default Extension="xml" ContentType="application/xml"/>'];
  (spec.media ?? []).forEach((image, index) => {
    parts.push({ path: `word/media/image${index + 1}.${image.ext}`, data: image.bytes });
    rels.push(`<Relationship Id="rIdImg${index + 1}" Type="${REL}image" Target="media/image${index + 1}.${image.ext}"/>`);
  });
  if (spec.media?.length) for (const ext of new Set(spec.media.map(image => image.ext))) defaults.push(`<Default Extension="${ext}" ContentType="image/${ext === 'jpg' ? 'jpeg' : ext}"/>`);
  if (spec.core) { add('docProps/core.xml', 'application/vnd.openxmlformats-package.core-properties+xml', spec.core); }
  const section = spec.section !== undefined || references ? `<w:sectPr>${references}${spec.section ?? ''}</w:sectPr>` : '';
  add('word/document.xml', mainType, spec.document ?? `${HEADER}<w:document ${NAMESPACES}><w:body>${spec.body}${section}</w:body></w:document>`);
  const entries = [
    { path: '[Content_Types].xml', data: `${HEADER}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">${defaults.join('')}${types.join('')}</Types>` },
    { path: '_rels/.rels', data: `${HEADER}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}officeDocument" Target="word/document.xml"/>${spec.core ? '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' : ''}</Relationships>` },
    { path: 'word/_rels/document.xml.rels', data: `${HEADER}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join('')}</Relationships>` },
    ...parts, ...(spec.extra ?? []),
  ];
  return writeZip(entries);
}

export const coreTitle = (title: string): string => `${HEADER}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${esc(title)}</dc:title></cp:coreProperties>`;

/** A 1 × 1 PNG, and a few bytes that start like other image types. */
export const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='), char => char.charCodeAt(0));
export const BMP = Uint8Array.from([0x42, 0x4d, 0x3a, 0, 0, 0, 0, 0, 0, 0, 0x36, 0, 0, 0]);

/** An inline picture of the given size in EMU, embedded from relationship `rId`. */
export const picture = (rId: string, options: { alt?: string; cx?: number; cy?: number; link?: boolean } = {}): string =>
  `<w:r><w:drawing><wp:inline><wp:extent cx="${options.cx ?? 1_905_000}" cy="${options.cy ?? 952_500}"/><wp:docPr id="1" name="Picture 1"${options.alt !== undefined ? ` descr="${esc(options.alt)}"` : ''}/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:blipFill><a:blip r:${options.link ? 'link' : 'embed'}="${rId}"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
