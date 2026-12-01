// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import {
  LIMITS, createDocument, createEditor, safeUrl, unknownOptionIssues, withHints,
  type BlockInput, type EditorIssue, type ImportResult, type Importer, type Operation, type ResearchDocument,
} from '@supersolutions/super-editor-core';
import { XmlError, ZipError, attribute, openPackage, textContent, type OpenedPackage, type PackageRelationship, type XmlElement } from '@supersolutions/super-editor-opc';
import { DOCX_MIME } from './export.js';
import { IMAGE_LIMITS, sniffImage } from './images.js';
import { buildBlocks, type BuiltPicture } from './import-blocks.js';
import { createNumberer, readNumbering } from './import-numbering.js';
import { isW, readStyles, val, wChild, wChildren } from './import-styles.js';
import { DOCX_IMPORT_LOSSES, Tally } from './import-tally.js';
import type { DocxComment, DocxImportOptions, DocxPicture, DocxTrackedChange, Item, PItem } from './import-types.js';
import { EMU_PER_TWIP, walkContainer, type ChangeDraft, type CommentDraft, type WalkContext } from './import-walk.js';

export { DOCX_IMPORT_LOSSES } from './import-tally.js';
export type { DocxComment, DocxImportOptions, DocxPicture, DocxTrackedChange, StoreImage } from './import-types.js';

export type DocxImportResult =
  | { ok: true; document: ResearchDocument; warnings: ImportResultWarnings; comments: DocxComment[]; changes: DocxTrackedChange[] }
  | { ok: false; issues: EditorIssue[] };
type ImportResultWarnings = Extract<ImportResult, { ok: true }>['warnings'];

const MAIN_TYPES = new Set([
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml', 'application/vnd.openxmlformats-officedocument.wordprocessingml.template.main+xml',
  'application/vnd.ms-word.document.macroEnabled.main+xml', 'application/vnd.ms-word.template.macroEnabledTemplate.main+xml',
]);
const OPTION_NAMES = ['id', 'title', 'now', 'idPrefix', 'changes', 'storeImage'];
const issue = (path: string, message: string, hint: string): EditorIssue => ({ code: 'validation', path, message, hint });
const refuse = (issues: EditorIssue[]): DocxImportResult => ({ ok: false, issues: withHints(issues) });
const PAGES = { A4: [11906, 16838], letter: [12240, 15840] } as const;
const near = (value: number, target: number): boolean => Math.abs(value - target) <= target * 0.02;

function containerIssue(error: unknown, bytes: Uint8Array): EditorIssue | undefined {
  if (error instanceof ZipError) {
    const ole = bytes.length >= 8 && bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0;
    if (error.code === 'not-a-zip' && ole) return issue('input', 'This is an older Word file (.doc) or an encrypted Office file, not a .docx.', 'Open it in Word or LibreOffice and save it as .docx (remove the password first if it has one), then import that.');
    const hints: Record<ZipError['code'], string> = {
      'not-a-zip': 'Pass the bytes of a .docx file (a ZIP). A text file, a PDF or a truncated download is not one.',
      corrupt: 'The file is damaged. Download or save it again; nothing was imported.',
      unsupported: 'Save the file again from Word as a normal .docx (no password, no ZIP64).',
      'too-large': 'The file is larger than the import allows (5 000 parts, 32 MiB per part, 128 MiB in all after unpacking).',
      'unsafe-path': 'The file contains an unsafe path and was refused.',
      duplicate: 'The file contains the same part twice and was refused.',
      'invalid-input': 'The file is not a valid package.',
    };
    return issue('input', error.message, hints[error.code]);
  }
  if (error instanceof XmlError) return issue('input', `The file contains XML that cannot be read: ${error.message}`, error.code === 'unsupported' ? 'Save the file again from Word as a normal .docx.' : 'The file is damaged; nothing was imported.');
  return undefined;
}

function readXml(pkg: OpenedPackage, part: string | undefined): XmlElement | undefined {
  if (part === undefined) return undefined;
  try { return pkg.xml(part); } catch (error) { if (error instanceof XmlError) throw new XmlError(error.code, `${part}: ${error.message.replace(/ \(line \d+, column \d+\)$/, '')}`, error.line, error.column); throw error; }
}
const relMap = (pkg: OpenedPackage, source: string): Map<string, PackageRelationship> => new Map(pkg.relationships(source).map(rel => [rel.id, rel]));
const typedPart = (pkg: OpenedPackage, source: string, suffix: string): string | undefined => { const rel = pkg.relationshipOfType(source, suffix); return rel && !rel.external && pkg.has(rel.target) ? rel.target : undefined; };
const paragraphText = (element: XmlElement): string => {
  const out: string[] = [];
  const visit = (node: XmlElement): void => { for (const child of node.children) if (typeof child !== 'string') { if (isW(child, 't')) out.push(textContent(child)); else if (isW(child, 'tab')) out.push('\t'); else if (isW(child, 'br') || isW(child, 'cr')) out.push('\n'); else visit(child); } };
  visit(element);
  return out.join('');
};
const paraIdOf = (element: XmlElement): string | undefined => { for (const entry of element.attributes) if (entry.local === 'paraId') return entry.value; return undefined; };

function readComments(pkg: OpenedPackage, mainPart: string): Map<string, CommentDraft> {
  const comments = new Map<string, CommentDraft>();
  const root = readXml(pkg, typedPart(pkg, mainPart, '/comments'));
  if (!root) return comments;
  const lastParaId = new Map<string, string>(), allParaIds = new Map<string, string>();
  for (const element of wChildren(root, 'comment')) {
    const id = attribute(element, 'id');
    if (id === undefined) continue;
    const paragraphs = wChildren(element, 'p');
    const text = paragraphs.map(paragraphText).filter(line => line.trim() !== '').join('\n');
    const who = attribute(element, 'author'), initials = attribute(element, 'initials'), date = attribute(element, 'date');
    comments.set(id, { id, ...(who !== undefined ? { author: who } : {}), ...(initials ? { initials } : {}), ...(date !== undefined ? { date } : {}), text, ref: {} });
    for (const paragraph of paragraphs) { const paraId = paraIdOf(paragraph); if (paraId) allParaIds.set(paraId, id); }
    const last = paragraphs.length ? paraIdOf(paragraphs[paragraphs.length - 1]!) : undefined;
    if (last) lastParaId.set(last, id);
  }
  const extended = readXml(pkg, typedPart(pkg, mainPart, '/commentsExtended'));
  if (extended) for (const entry of extended.children) {
    if (typeof entry === 'string' || entry.name !== 'commentEx') continue;
    const paraId = attribute(entry, 'paraId'), parent = attribute(entry, 'paraIdParent'), done = attribute(entry, 'done');
    const id = paraId ? lastParaId.get(paraId) : undefined, draft = id !== undefined ? comments.get(id) : undefined;
    if (!draft) continue;
    const parentId = parent ? allParaIds.get(parent) : undefined;
    if (parentId !== undefined && parentId !== id) draft.replyTo = parentId;
    if (done === '1' || done === 'true') draft.resolved = true;
  }
  return comments;
}

/** The text in headers and footers that is not a field (a page number is a field and is not counted). */
function headerFooterText(root: XmlElement): string {
  let depth = 0, out = '';
  const visit = (node: XmlElement): void => {
    for (const child of node.children) {
      if (typeof child === 'string' || !isW(child)) continue;
      if (child.name === 'fldSimple') continue;
      if (child.name === 'fldChar') { const type = attribute(child, 'fldCharType'); if (type === 'begin') depth++; else if (type === 'end') depth = Math.max(0, depth - 1); continue; }
      if (child.name === 't' && depth === 0) out += textContent(child); else visit(child);
    }
  };
  visit(root);
  return out;
}

function sectionOf(body: XmlElement): { page: 'A4' | 'letter' | undefined; textWidthEmu: number; problems: string[]; refs: string[] } {
  const sections: XmlElement[] = [];
  const problems: string[] = [];
  const nested = (node: XmlElement): void => { for (const child of node.children) if (typeof child !== 'string') { if (isW(child, 'sectPr')) sections.push(child); else nested(child); } };
  nested(body);
  const last = wChildren(body, 'sectPr').pop();
  const refs = sections.flatMap(section => [...wChildren(section, 'headerReference'), ...wChildren(section, 'footerReference')].map(ref => attribute(ref, 'id'))).filter((id): id is string => id !== undefined);
  const size = wChild(last, 'pgSz'), margins = wChild(last, 'pgMar');
  const width = Number(attribute(size ?? { name: '', ns: '', attributes: [], children: [] }, 'w')) || 11906, height = Number(size ? attribute(size, 'h') : '') || 16838;
  const landscape = (size ? attribute(size, 'orient') === 'landscape' : false) || width > height;
  const left = Number(margins ? attribute(margins, 'left') : '') || 1440, right = Number(margins ? attribute(margins, 'right') : '') || 1440;
  let page: 'A4' | 'letter' | undefined;
  if (size) {
    const [short, long] = width <= height ? [width, height] : [height, width];
    if (near(short, PAGES.A4[0]) && near(long, PAGES.A4[1])) page = 'A4'; else if (near(short, PAGES.letter[0]) && near(long, PAGES.letter[1])) page = 'letter';
    else problems.push(`paper ${Math.round(short / 56.6929)} × ${Math.round(long / 56.6929)} mm`);
    if (landscape) problems.push('landscape page');
  }
  if (sections.some(section => Number(attribute(wChild(section, 'cols') ?? { name: '', ns: '', attributes: [], children: [] }, 'num') ?? '1') > 1)) problems.push('columns');
  if (sections.length > 1) problems.push('section breaks');
  return { page: landscape ? undefined : page, textWidthEmu: Math.max(0, (landscape ? height : width) - left - right) * EMU_PER_TWIP, problems, refs };
}

async function storePictures(pkg: OpenedPackage, pending: BuiltPicture[], blocks: BlockInput[], options: DocxImportOptions, tally: Tally): Promise<void> {
  let total = 0, asked = 0;
  const store = options.storeImage;
  type Prepared = { entry: BuiltPicture; request?: DocxPicture; reason?: string };
  const prepared: Prepared[] = pending.map(entry => {
    const bytes = pkg.bytes(entry.picture.part!);
    if (!bytes) return { entry, reason: 'the picture is missing from the file' };
    if (!store) return { entry, reason: 'no way to store pictures was given (storeImage)' };
    if (bytes.length > IMAGE_LIMITS.perImageBytes) return { entry, reason: 'over the size limit (10 MB)' };
    if (asked >= IMAGE_LIMITS.images || total + bytes.length > IMAGE_LIMITS.totalBytes) return { entry, reason: 'over the limit on how many pictures are imported' };
    const sniffed = sniffImage(bytes);
    if (typeof sniffed === 'string') return { entry, reason: sniffed === 'unsupported-type' ? 'not a PNG, JPEG or GIF' : 'unreadable picture data' };
    asked++; total += bytes.length;
    return { entry, request: { bytes: new Uint8Array(bytes), ...sniffed, alt: entry.picture.alt, blockId: entry.blockId, part: entry.picture.part! } };
  });
  const run = async (item: Prepared): Promise<void> => {
    if (!item.request || !store) return;
    let answer: string | null | undefined;
    try { answer = await store({ ...item.request, bytes: new Uint8Array(item.request.bytes) }); } catch { item.reason = 'storeImage failed'; return; }
    if (answer === null || answer === undefined) { item.reason = 'storeImage returned nothing'; return; }
    const url = typeof answer === 'string' ? safeUrl(answer, { httpsOnly: true }) : undefined;
    if (!url) { item.reason = 'storeImage returned an address that is not https'; return; }
    let alt = item.entry.picture.alt;
    if (alt.length > 1000) { alt = alt.slice(0, 1000); tally.add('docx-content-dropped', 'alt text over 1000 characters (shortened)', item.entry.refs); }
    blocks[item.entry.blockIndex] = { ...blocks[item.entry.blockIndex]!, content: { type: 'image', url, alt, ...(item.entry.caption ? { caption: item.entry.caption } : {}), ...(item.entry.width ? { width: item.entry.width } : {}) } };
  };
  for (let start = 0; start < prepared.length; start += 4) await Promise.all(prepared.slice(start, start + 4).map(run));
  for (const item of prepared) if (item.reason !== undefined) tally.add('docx-images-not-imported', item.reason, item.entry.refs);
}

const KIND_NAMES: Record<DocxTrackedChange['kind'], string> = { insert: 'insertions', delete: 'deletions', 'move-from': 'moves', 'move-to': 'moves', format: 'formatting changes' };

/**
 * A Word file (.docx) as a new document, with a report of what the document cannot hold (`DOCX_IMPORT_LOSSES`), the file's comments and
 * its tracked changes beside it. See the package README for what is read and what is not. Always resolves; problems are `issues`.
 */
export async function importDocx(input: string | Uint8Array, options: DocxImportOptions): Promise<DocxImportResult> {
  const unknown = unknownOptionIssues(options, OPTION_NAMES);
  if (unknown.length) return refuse(unknown);
  if (typeof options?.id !== 'string') return refuse([issue('options.id', 'A document id is required.', 'Pass { id: "…", title: "…" }.')]);
  if (options.changes !== undefined && options.changes !== 'accept' && options.changes !== 'reject') return refuse([issue('options.changes', 'Expected "accept" or "reject".', 'Omit it to accept every tracked change.')]);
  if (options.storeImage !== undefined && typeof options.storeImage !== 'function') return refuse([issue('options.storeImage', 'Expected a function.', 'Pass (picture) => https address, or omit it.')]);
  if (options.idPrefix !== undefined && (typeof options.idPrefix !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,99}$/.test(options.idPrefix))) return refuse([issue('options.idPrefix', 'The prefix must start with a letter or digit and use only letters, digits, ".", "_", ":" or "-" (at most 100 characters).', 'Use a short prefix such as "docx".')]);
  if (options.title !== undefined && (typeof options.title !== 'string' || options.title.trim() === '')) return refuse([issue('options.title', 'The title must be a non-empty string.', 'Pass a title, or omit it to use the Word file\'s own.')]);
  if (typeof input === 'string') return refuse([issue('input', 'A Word file is binary; a string cannot be one.', 'Pass the file\'s bytes as a Uint8Array (for example the result of reading the file or an upload).')]);
  if (!(input instanceof Uint8Array)) return refuse([issue('input', 'Expected the bytes of a .docx file.', 'Pass a Uint8Array.')]);
  const revert = options.changes === 'reject';

  let pkg: OpenedPackage;
  try { pkg = await openPackage(input); } catch (error) { const found = containerIssue(error, input); if (found) return refuse([found]); throw error; }
  try {
    const rel = pkg.relationshipOfType(null, '/officeDocument');
    if (!rel || rel.external || !pkg.has(rel.target)) return refuse([issue('input', 'The file has no main document part.', 'It is not a Word file. Save it from Word as .docx.')]);
    const mainType = pkg.contentType(rel.target) ?? '';
    if (!MAIN_TYPES.has(mainType)) {
      const kind = mainType.includes('spreadsheetml') ? 'an Excel workbook' : mainType.includes('presentationml') ? 'a PowerPoint file' : `a file of type "${mainType || 'unknown'}"`;
      return refuse([issue('input', `This is ${kind}, not a Word document.`, 'Import a .docx file.')]);
    }
    const mainPart = rel.target;
    const root = readXml(pkg, mainPart);
    const body = root && isW(root, 'document') ? wChild(root, 'body') : undefined;
    if (!root || !body) return refuse([issue('input', 'The main part is not a Word document (no w:document/w:body).', 'Save the file again from Word as .docx.')]);

    const styles = readStyles(readXml(pkg, typedPart(pkg, mainPart, '/styles')));
    const definitions = readNumbering(readXml(pkg, typedPart(pkg, mainPart, '/numbering')));
    const tally = new Tally(), comments = readComments(pkg, mainPart);
    const ctx: WalkContext = {
      revert, styles, definitions, numberer: createNumberer(definitions), rels: relMap(pkg, mainPart), tally, comments, changes: [], open: new Set(), fields: [], notes: [],
      baseSize: styles.defaults.rPr.size ?? 22, baseFont: styles.defaults.rPr.font ?? '', tableDepth: 0,
    };
    const items: Item[] = [];
    walkContainer(ctx, body, items);

    // Footnotes and endnotes: each reference stayed in the text as [^n]; the notes follow at the end, as the Markdown importer writes them.
    for (const kind of ['footnote', 'endnote'] as const) {
      const used = ctx.notes.filter(note => note.kind === kind);
      if (!used.length) continue;
      const part = typedPart(pkg, mainPart, kind === 'footnote' ? '/footnotes' : '/endnotes'), notesRoot = readXml(pkg, part);
      const saved = ctx.rels;
      if (part) ctx.rels = relMap(pkg, part);
      for (const note of used) {
        const element = notesRoot ? wChildren(notesRoot, kind).find(entry => attribute(entry, 'id') === note.id) : undefined;
        const noteItems: Item[] = [];
        if (element) walkContainer(ctx, element, noteItems);
        const text = noteItems.filter((entry): entry is PItem => entry.t === 'p').map(entry => entry.segs.map(seg => seg.href !== undefined && seg.href !== seg.text ? `${seg.text} (${seg.href})` : seg.text).join('')).filter(line => line.trim() !== '').join(' ');
        items.push({ t: 'p', refs: [], kind: { kind: 'normal' }, props: {}, segs: [{ text: `${note.label}: ${text}`, fmt: {} }], note: true });
      }
      ctx.rels = saved;
    }
    if (ctx.notes.length) tally.add('docx-notes-kept-as-text', '', undefined, ctx.notes.length);

    const section = sectionOf(body);
    for (const problem of section.problems) tally.add('docx-page-format-not-imported', problem);
    const seenParts = new Set<string>();
    for (const id of section.refs) {
      const target = ctx.rels.get(id);
      if (!target || target.external || seenParts.has(target.target)) continue;
      seenParts.add(target.target);
      const part = readXml(pkg, target.target);
      if (part && headerFooterText(part).trim() !== '') tally.add('docx-header-footer-dropped');
    }
    if (comments.size) tally.add('docx-comments-not-in-document', '', undefined, comments.size);
    const code = revert ? 'docx-tracked-changes-rejected' : 'docx-tracked-changes-accepted';
    for (const change of ctx.changes) tally.add(code, KIND_NAMES[change.kind]);

    // Blocks. The title is the caller's, else a Title paragraph at the start, else the file's own title property; never a made-up one.
    const built = buildBlocks({ items, idPrefix: options.idPrefix ?? 'docx', title: options.title, tally, textWidthEmu: section.textWidthEmu });
    let title = options.title ?? built.title;
    if (title === undefined) {
      const coreRel = pkg.relationshipOfType(null, '/core-properties'), core = coreRel && !coreRel.external ? readXml(pkg, coreRel.target) : undefined;
      const found = core ? textContent(core.children.find((child): child is XmlElement => typeof child !== 'string' && child.name === 'title') ?? { name: '', ns: '', attributes: [], children: [] }).trim() : '';
      if (found !== '') title = found;
    }
    if (title === undefined || title.trim() === '') return refuse([issue('options.title', 'The file has no title: no paragraph in the Title style and no title in its properties, and none was given.', 'Pass options.title (the file name is a reasonable choice).')]);
    // Said here, in the file's own terms, before pictures are stored: the model's own check would name `document.blocks`.
    if (built.blocks.length > LIMITS.blocks) return refuse([issue('input', `The Word file has ${built.blocks.length} blocks (paragraphs, list items, tables, images), and one document holds at most ${LIMITS.blocks}.`, 'Split the file into parts and import each, or remove content that is not needed.')]);
    await storePictures(pkg, built.pictures, built.blocks, options, tally);

    const editorOptions = options.now ? { now: options.now } : {};
    let editor;
    try { editor = createEditor(createDocument({ id: options.id, title }, editorOptions), editorOptions); }
    catch (error) { return refuse([issue('options', error instanceof Error ? error.message : String(error), 'Check the document id and title.')]); }
    const list: Operation[] = [];
    if (section.page) list.push({ type: 'setFormat', format: { ...editor.getSnapshot().format, page: section.page } });
    for (let start = 0; start < built.blocks.length; start += 500) list.push({ type: 'insertBlocks', blocks: built.blocks.slice(start, start + 500) });
    if (list.length) {
      const applied = editor.apply({ id: 'import-docx', actor: { id: 'import:docx', kind: 'system' }, baseRevision: 0, operations: list });
      if (!applied.ok) return refuse(applied.issues.map(found => ({ ...found, hint: found.hint ?? 'The Word file is valid, but it exceeds a limit of the document model (blocks, text length, table size).' })));
    }
    const result: DocxComment[] = [...comments.values()].map(({ ref, ...rest }: CommentDraft) => ({ ...rest, ...(ref.blockId !== undefined ? { blockId: ref.blockId } : {}) }));
    const changes: DocxTrackedChange[] = ctx.changes.map(({ ref, ...rest }: ChangeDraft) => ({ ...rest, ...(ref.blockId !== undefined ? { blockId: ref.blockId } : {}) }));
    return { ok: true, document: editor.getSnapshot(), warnings: tally.warnings(), comments: result, changes };
  } catch (error) {
    const found = containerIssue(error, input);
    if (found) return refuse([found]);
    throw error;
  }
}

/** The Word importer, for `FormatRegistry.addImporter`. `import` returns the `DocxImportResult` (an `ImportResult` with `comments` and `changes` beside the document). */
export const docxImporter: Importer<DocxImportOptions> = {
  id: 'docx', label: 'Word document', mime: DOCX_MIME, extensions: ['docx', 'docm', 'dotx', 'dotm'], losses: DOCX_IMPORT_LOSSES,
  import: (input, options) => importDocx(input, options),
};
