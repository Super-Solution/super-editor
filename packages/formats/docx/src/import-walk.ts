// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import { safeUrl, type Highlight } from '@supersolutions/super-editor-core';
import { attribute, textContent, type PackageRelationship, type XmlElement } from '@supersolutions/super-editor-opc';
import { HIGHLIGHTS } from './export.js';
import { createNumberer, type NumberDefinitions } from './import-numbering.js';
import { M_NAMESPACES, isW, on, readParaProps, readRunProps, val, wChild, wChildren, type ParaProps, type RunProps, type StyleKind, type Styles } from './import-styles.js';
import type { Tally } from './import-tally.js';
import type { DocxComment, DocxTrackedChange, Fmt, Item, PItem, PictureRef, Ref, TableItem, TableRowDraft, TextSeg } from './import-types.js';

/** What the file says about a tracked change, kept so the result can list it. */
export type ChangeDraft = DocxTrackedChange & { ref: Ref };
export type CommentDraft = DocxComment & { ref: Ref };

export type WalkContext = {
  revert: boolean;
  styles: Styles;
  definitions: NumberDefinitions;
  numberer: ReturnType<typeof createNumberer>;
  /** Relationships of the part being read (the document, then each note part). */
  rels: Map<string, PackageRelationship>;
  tally: Tally;
  comments: Map<string, CommentDraft>;
  changes: ChangeDraft[];
  /** Comment ranges that are open right now, so the text inside them can be quoted. */
  open: Set<string>;
  /** Complex fields can span paragraphs and runs, so their state lives here. */
  fields: { instr: string; phase: 'instr' | 'result'; href?: string; toc?: boolean; name: string; counted: boolean }[];
  /** References to footnotes and endnotes in order of first use: `[^1]`, `[^e1]`. */
  notes: { kind: 'footnote' | 'endnote'; id: string; label: string }[];
  baseSize: number;
  baseFont: string;
  /** Depth of the table being read: 0 for the body. */
  tableDepth: number;
};

const NS_A = new Set(['http://schemas.openxmlformats.org/drawingml/2006/main', 'http://purl.oclc.org/ooxml/drawingml/main']);
const NS_PIC = new Set(['http://schemas.openxmlformats.org/drawingml/2006/picture', 'http://purl.oclc.org/ooxml/drawingml/picture']);
const NS_MC = 'http://schemas.openxmlformats.org/markup-compatibility/2006';
const NS_R = new Set(['http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'http://purl.oclc.org/ooxml/officeDocument/relationships']);
const NS_VML = 'urn:schemas-microsoft-com:vml';
const MONO = new Set(['consolas', 'courier new', 'courier', 'menlo', 'monaco', 'lucida console', 'jetbrains mono', 'source code pro', 'sf mono', 'cascadia code', 'cascadia mono', 'dejavu sans mono', 'liberation mono', 'fira code', 'fira mono', 'roboto mono', 'ubuntu mono', 'andale mono', 'nsimsun', 'noto sans mono']);
const HIGHLIGHT_NAMES: Record<string, Highlight> = {
  yellow: 'yellow', darkYellow: 'yellow', green: 'green', darkGreen: 'green', cyan: 'blue', blue: 'blue', darkBlue: 'blue', darkCyan: 'blue',
  magenta: 'pink', red: 'pink', darkMagenta: 'pink', darkRed: 'pink', lightGray: 'gray', darkGray: 'gray',
};
/** The fills the Word exporter writes for each highlight, so a file written by it reads back exactly. */
export const HIGHLIGHT_FILLS: Record<string, Highlight> = Object.fromEntries(Object.entries(HIGHLIGHTS).map(([name, fill]) => [fill, name as Highlight]));
const TEXT_COLORS = new Set(['000000']);
const EMU_PER_TWIP = 635;
export { EMU_PER_TWIP };

const sameFmt = (a: Fmt, b: Fmt): boolean => a.bold === b.bold && a.italic === b.italic && a.underline === b.underline && a.strike === b.strike && a.code === b.code && a.highlight === b.highlight;
/** Joins neighbours that read the same, so Word's habit of splitting a sentence into many runs does not become many runs here. */
export function mergeSegs(segs: TextSeg[]): TextSeg[] {
  const out: TextSeg[] = [];
  for (const seg of segs) {
    if (seg.text === '') continue;
    const last = out[out.length - 1];
    if (last && sameFmt(last.fmt, seg.fmt) && last.href === seg.href && (last.extras ?? []).join('|') === (seg.extras ?? []).join('|')) last.text += seg.text;
    else out.push({ text: seg.text, fmt: { ...seg.fmt }, ...(seg.href !== undefined ? { href: seg.href } : {}), ...(seg.extras?.length ? { extras: [...seg.extras] } : {}) });
  }
  return out;
}

type Piece = TextSeg | { image: PictureRef } | { pagebreak: true };
type ParagraphState = { pieces: Piece[]; refs: Ref[]; kind: StyleKind; styleRun: RunProps; footnoteMarkers: number; extra: Item[]; href?: string };
type State = { skip: boolean; href?: string | undefined };

const isMc = (element: XmlElement, name: string): boolean => element.ns === NS_MC && element.name === name;
/** The branch Word itself would read: the first `Choice`, else the `Fallback`. Reading both would repeat text boxes and pictures. */
function chosen(alternate: XmlElement): XmlElement[] {
  const kids = alternate.children.filter((child): child is XmlElement => typeof child !== 'string');
  const pick = kids.find(child => isMc(child, 'Choice')) ?? kids.find(child => isMc(child, 'Fallback'));
  return pick ? pick.children.filter((child): child is XmlElement => typeof child !== 'string') : [];
}

const author = (element: XmlElement): { author?: string; date?: string } => {
  const who = attribute(element, 'author'), when = attribute(element, 'date');
  return { ...(who !== undefined ? { author: who } : {}), ...(when !== undefined ? { date: when } : {}) };
};

function textOfChange(element: XmlElement): string {
  let out = '';
  const visit = (node: XmlElement): void => { for (const child of node.children) if (typeof child !== 'string') { if (isW(child) && (child.name === 't' || child.name === 'delText')) out += textContent(child); else visit(child); } };
  visit(element);
  return out.length > 300 ? out.slice(0, 300) : out;
}

function recordChange(ctx: WalkContext, kind: DocxTrackedChange['kind'], element: XmlElement, applied: boolean, para: ParagraphState | undefined, text = textOfChange(element)): void {
  const ref: Ref = {};
  para?.refs.push(ref);
  ctx.changes.push({ kind, ...author(element), text, applied, ref });
}

// ---- drawings ------------------------------------------------------------------------------------------------------

type DrawingResult = { pictures: PictureRef[]; boxes: XmlElement[]; dropped: string[] };
function relationshipTarget(ctx: WalkContext, id: string | undefined): PackageRelationship | undefined { return id === undefined ? undefined : ctx.rels.get(id); }
const rAttribute = (element: XmlElement, name: string): string | undefined => { for (const entry of element.attributes) if (entry.local === name && NS_R.has(entry.ns)) return entry.value; return undefined; };

function pictureFrom(ctx: WalkContext, embed: string | undefined, link: string | undefined, alt: string, widthEmu: number, heightEmu: number): PictureRef {
  const rel = relationshipTarget(ctx, embed ?? link);
  if (!rel) return { alt, widthEmu, heightEmu, why: 'the picture is missing from the file' };
  if (rel.external) { const url = safeUrl(rel.target, { httpsOnly: true }); return url ? { alt, widthEmu, heightEmu, url } : { alt, widthEmu, heightEmu, why: 'the picture is a link to a file or address that cannot be shown' }; }
  return { alt, widthEmu, heightEmu, part: rel.target };
}

/** Pictures, text boxes and unsupported drawings inside a `w:drawing` or `w:pict`, without reading both branches of an alternate. */
function scanDrawing(ctx: WalkContext, root: XmlElement): DrawingResult {
  const result: DrawingResult = { pictures: [], boxes: [], dropped: [] };
  const walk = (element: XmlElement, info: { alt: string; cx: number; cy: number }): { found: boolean } => {
    let found = false;
    const kids = isMc(element, 'AlternateContent') ? chosen(element) : element.children.filter((child): child is XmlElement => typeof child !== 'string');
    for (const child of kids) {
      let next = info;
      if (child.name === 'docPr' || child.name === 'cNvPr') next = { ...info, alt: attribute(child, 'descr') || attribute(child, 'title') || info.alt };
      if (child.name === 'extent') { const cx = Number(attribute(child, 'cx')), cy = Number(attribute(child, 'cy')); if (Number.isFinite(cx) && Number.isFinite(cy)) info = next = { ...info, cx, cy }; }
      if (child.name === 'docPr') { info = next; continue; }
      if (NS_PIC.has(child.ns) && child.name === 'pic') {
        let blip: XmlElement | undefined, size = { cx: info.cx, cy: info.cy };
        const find = (node: XmlElement): void => { for (const part of node.children) if (typeof part !== 'string') { if (NS_A.has(part.ns) && part.name === 'blip' && !blip) blip = part; else if (NS_A.has(part.ns) && part.name === 'ext' && part.attributes.some(entry => entry.local === 'cx')) { const cx = Number(attribute(part, 'cx')), cy = Number(attribute(part, 'cy')); if (cx > 0 && cy > 0) size = { cx, cy }; } else find(part); } };
        find(child);
        const embed = blip ? rAttribute(blip, 'embed') : undefined, link = blip ? rAttribute(blip, 'link') : undefined;
        if (blip && (embed || link)) result.pictures.push(pictureFrom(ctx, embed, link, next.alt, size.cx, size.cy)); else result.dropped.push('picture without data');
        found = true;
        continue;
      }
      if (isW(child, 'txbxContent')) { result.boxes.push(child); found = true; continue; }
      if (child.name === 'imagedata' && child.ns === NS_VML) {
        const embed = rAttribute(child, 'id') ?? rAttribute(child, 'embed'), title = attribute(child, 'title') ?? '';
        result.pictures.push(pictureFrom(ctx, embed, undefined, title || next.alt, info.cx || 0, info.cy || 0));
        found = true;
        continue;
      }
      if (child.name === 'chart' || (child.name === 'relIds' && child.ns.includes('diagram'))) { result.dropped.push(child.name === 'chart' ? 'chart' : 'diagram'); found = true; continue; }
      const inner = walk(child, next);
      if (child.name === 'wsp' && !inner.found) result.dropped.push('drawn shape');
      if (child.ns === NS_VML && !inner.found && ['rect', 'roundrect', 'oval', 'line', 'polyline', 'curve', 'shape', 'shapetype'].includes(child.name) && child.name !== 'shapetype') result.dropped.push('drawn shape');
      found = found || inner.found;
    }
    return { found };
  };
  walk(root, { alt: '', cx: 0, cy: 0 });
  return result;
}

// ---- runs ----------------------------------------------------------------------------------------------------------

const pushText = (ctx: WalkContext, para: ParagraphState, text: string, fmt: Fmt, extras: string[], href: string | undefined): void => {
  if (text === '') return;
  para.pieces.push({ text, fmt, ...(href !== undefined ? { href } : {}), ...(extras.length ? { extras } : {}) });
  for (const id of ctx.open) {
    const comment = ctx.comments.get(id);
    if (comment && (comment.quote ?? '').length < 300) comment.quote = `${comment.quote ?? ''}${text}`.slice(0, 300);
  }
};

function runFormat(ctx: WalkContext, para: ParagraphState, rPr: XmlElement | undefined): { fmt: Fmt; extras: string[]; hidden: boolean } {
  const direct = readRunProps(rPr, ctx.revert), character = ctx.styles.character(val(wChild(rPr, 'rStyle')));
  const merged: RunProps = {};
  for (const source of [ctx.styles.defaults.rPr, para.styleRun, character.rPr, direct]) for (const [key, value] of Object.entries(source)) if (value !== undefined) (merged as Record<string, unknown>)[key] = value;
  const fmt: Fmt = {};
  if (merged.bold) fmt.bold = true;
  if (merged.italic) fmt.italic = true;
  if (merged.underline) fmt.underline = true;
  if (merged.strike) fmt.strike = true;
  const font = merged.font?.toLowerCase();
  if (font && MONO.has(font) && !MONO.has(ctx.baseFont.toLowerCase())) fmt.code = true;
  const extras: string[] = [];
  if (merged.highlight !== undefined && merged.highlight !== 'none') { const mapped = Object.hasOwn(HIGHLIGHT_NAMES, merged.highlight) ? HIGHLIGHT_NAMES[merged.highlight] : undefined; if (mapped) fmt.highlight = mapped; else extras.push('highlight colour'); }
  else if (direct.shade !== undefined || character.rPr.shade !== undefined) { const fill = direct.shade ?? character.rPr.shade!; const mapped = HIGHLIGHT_FILLS[fill]; if (mapped) fmt.highlight = mapped; else extras.push('shading'); }
  const color = direct.color ?? character.rPr.color;
  if (color !== undefined && !TEXT_COLORS.has(color)) extras.push('text colour');
  const size = direct.size ?? character.rPr.size;
  if (size !== undefined && Math.abs(size - ctx.baseSize) >= 4) extras.push('font size');
  if (merged.vertAlign) extras.push('superscript or subscript');
  if (merged.caps) extras.push('capitals');
  return { fmt, extras, hidden: merged.hidden === true };
}

const safeHref = (ctx: WalkContext, target: string | undefined, tallyRef: Ref[]): string | undefined => {
  if (target === undefined) return undefined;
  const url = safeUrl(target);
  if (!url) ctx.tally.add('docx-hyperlink-dropped', /^[A-Za-z][A-Za-z0-9+.-]*:/.test(target) && !/^https?:/i.test(target) ? `${target.slice(0, target.indexOf(':')).toLowerCase()} link` : 'link with a user name or an invalid address', tallyRef);
  return url ?? undefined;
};

function fieldName(instr: string): string { return /^\s*([A-Za-z]+)/.exec(instr)?.[1]?.toUpperCase() ?? ''; }
function fieldTarget(instr: string): { url?: string; internal: boolean } {
  const quoted = /"((?:[^"\\]|\\.)*)"/.exec(instr)?.[1]?.replace(/\\(.)/g, '$1');
  if (/\\l\b/i.test(instr)) return { internal: true };
  return quoted !== undefined ? { url: quoted, internal: false } : { internal: false };
}

function beginField(ctx: WalkContext): void { ctx.fields.push({ instr: '', phase: 'instr', name: '', counted: false }); }
function separateField(ctx: WalkContext, para: ParagraphState): void {
  const field = ctx.fields[ctx.fields.length - 1];
  if (!field || field.phase === 'result') return;
  field.phase = 'result';
  settleField(ctx, para, field);
}
function settleField(ctx: WalkContext, para: ParagraphState, field: WalkContext['fields'][number]): void {
  if (field.counted) return;
  field.counted = true;
  field.name = fieldName(field.instr);
  if (field.name === 'HYPERLINK') {
    const target = fieldTarget(field.instr);
    if (target.internal) ctx.tally.add('docx-hyperlink-dropped', 'link inside the document', para.refs);
    else { const href = safeHref(ctx, target.url, para.refs); if (href !== undefined) field.href = href; }
  } else if (field.name === 'TOC') { field.toc = true; para.extra.push({ t: 'toc', refs: [...para.refs] }); ctx.tally.add('docx-toc-converted', '', para.refs); }
  else if (field.name !== '' && !['PAGE', 'NUMPAGES', 'NUMWORDS', 'NUMCHARS', 'SECTIONPAGES', 'SECTION', 'MERGEFORMAT'].includes(field.name)) ctx.tally.add('docx-field-flattened', field.name, para.refs);
}
function endField(ctx: WalkContext, para: ParagraphState): void {
  const field = ctx.fields.pop();
  if (field && !field.counted) { field.phase = 'result'; settleField(ctx, para, field); }
}
const fieldHidden = (ctx: WalkContext): boolean => ctx.fields.some(field => field.phase === 'instr' || field.toc === true);
const fieldHref = (ctx: WalkContext): string | undefined => { for (let index = ctx.fields.length - 1; index >= 0; index--) { const href = ctx.fields[index]!.href; if (href !== undefined) return href; } return undefined; };

function visitRun(ctx: WalkContext, run: XmlElement, para: ParagraphState, state: State): void {
  const rPr = wChild(run, 'rPr');
  const { fmt, extras, hidden } = runFormat(ctx, para, rPr);
  const href = state.href ?? fieldHref(ctx);
  let buffer = '';
  const flush = (): void => {
    if (buffer === '') return;
    if (hidden) { ctx.tally.add('docx-hidden-text-dropped', '', para.refs); buffer = ''; return; }
    pushText(ctx, para, buffer, fmt, extras, href);
    buffer = '';
  };
  const write = (text: string): void => { if (!state.skip && !fieldHidden(ctx)) buffer += text; };
  for (const child of run.children) {
    if (typeof child === 'string') continue;
    const mc = isMc(child, 'AlternateContent');
    if (!isW(child) && !mc) continue;
    if (mc) { for (const inner of chosen(child)) if (isW(inner, 'drawing') || isW(inner, 'pict')) visitDrawing(ctx, inner, para, state, flush); continue; }
    switch (child.name) {
      case 't': write(textContent(child)); break;
      case 'delText': if (ctx.revert) write(textContent(child)); break;
      case 'tab': case 'ptab': write('\t'); break;
      case 'br': {
        const type = attribute(child, 'type');
        if (type === 'page') { if (!state.skip && !fieldHidden(ctx)) { flush(); para.pieces.push({ pagebreak: true }); } } else write('\n');
        break;
      }
      case 'cr': write('\n'); break;
      case 'noBreakHyphen': write('‑'); break;
      case 'softHyphen': break;
      case 'sym': if (!state.skip && !fieldHidden(ctx)) ctx.tally.add('docx-content-dropped', 'symbol', para.refs); break;
      case 'fldChar': {
        flush();
        const type = attribute(child, 'fldCharType');
        if (type === 'begin') beginField(ctx); else if (type === 'separate') separateField(ctx, para); else if (type === 'end') endField(ctx, para);
        break;
      }
      case 'instrText': case 'delInstrText': { const field = ctx.fields[ctx.fields.length - 1]; if (field && field.phase === 'instr') field.instr += textContent(child); break; }
      case 'drawing': case 'pict': visitDrawing(ctx, child, para, state, flush); break;
      case 'object': if (!state.skip) { flush(); ctx.tally.add('docx-content-dropped', 'embedded object', para.refs); } break;
      case 'footnoteReference': case 'endnoteReference': {
        if (state.skip || fieldHidden(ctx)) break;
        const id = attribute(child, 'id');
        if (id === undefined) break;
        const kind = child.name === 'footnoteReference' ? 'footnote' : 'endnote';
        let note = ctx.notes.find(entry => entry.kind === kind && entry.id === id);
        if (!note) { const count = ctx.notes.filter(entry => entry.kind === kind).length + 1; note = { kind, id, label: `[^${kind === 'endnote' ? 'e' : ''}${count}]` }; ctx.notes.push(note); }
        write(note.label);
        break;
      }
      case 'ruby': {
        const base = wChild(child, 'rubyBase');
        if (base) for (const inner of wChildren(base, 'r')) visitRun(ctx, inner, para, state);
        if (!state.skip) ctx.tally.add('docx-content-dropped', 'reading aid (ruby)', para.refs);
        break;
      }
      case 'commentReference': case 'annotationRef': case 'footnoteRef': case 'endnoteRef': case 'separator': case 'continuationSeparator': case 'lastRenderedPageBreak': case 'rPr': case 'fldData': break;
      default: break;
    }
  }
  flush();
}

function visitDrawing(ctx: WalkContext, drawing: XmlElement, para: ParagraphState, state: State, flush: () => void): void {
  if (state.skip || fieldHidden(ctx)) return;
  const found = scanDrawing(ctx, drawing);
  for (const kind of found.dropped) ctx.tally.add('docx-content-dropped', kind, para.refs);
  if (found.pictures.length) flush();
  for (const picture of found.pictures) para.pieces.push({ image: picture });
  for (const box of found.boxes) {
    const items: Item[] = [];
    ctx.tableDepth++;
    walkContainer(ctx, box, items);
    ctx.tableDepth--;
    if (items.length) { ctx.tally.add('docx-text-box-flattened', '', para.refs); para.extra.push(...items); }
  }
}

function visitInline(ctx: WalkContext, element: XmlElement, para: ParagraphState, state: State): void {
  for (const child of element.children) {
    if (typeof child === 'string') continue;
    if (isMc(child, 'AlternateContent')) { for (const inner of chosen(child)) visitInlineOne(ctx, inner, para, state); continue; }
    if (M_NAMESPACES.has(child.ns)) { if (child.name === 'oMath' || child.name === 'oMathPara') { if (!state.skip && !fieldHidden(ctx)) { const text = textContent(child); pushText(ctx, para, text, {}, [], undefined); ctx.tally.add('docx-equation-flattened', '', para.refs); } } continue; }
    visitInlineOne(ctx, child, para, state);
  }
}

function visitInlineOne(ctx: WalkContext, child: XmlElement, para: ParagraphState, state: State): void {
  if (!isW(child)) return;
  switch (child.name) {
    case 'r': visitRun(ctx, child, para, state); break;
    case 'hyperlink': {
      const id = rAttribute(child, 'id'), anchor = attribute(child, 'anchor');
      let href = state.href;
      if (id !== undefined) { const rel = ctx.rels.get(id); href = rel?.external ? safeHref(ctx, rel.target, para.refs) : undefined; if (!rel?.external && !state.skip) ctx.tally.add('docx-hyperlink-dropped', 'link inside the document', para.refs); }
      else if (anchor !== undefined) { href = undefined; if (!state.skip) ctx.tally.add('docx-hyperlink-dropped', 'link inside the document', para.refs); }
      visitInline(ctx, child, para, { ...state, href });
      break;
    }
    case 'fldSimple': {
      const instr = attribute(child, 'instr') ?? '', name = fieldName(instr);
      if (name === 'HYPERLINK') { const target = fieldTarget(instr); if (target.internal) ctx.tally.add('docx-hyperlink-dropped', 'link inside the document', para.refs); visitInline(ctx, child, para, { ...state, href: target.internal ? undefined : safeHref(ctx, target.url, para.refs) }); }
      else if (name === 'TOC') { para.extra.push({ t: 'toc', refs: [...para.refs] }); ctx.tally.add('docx-toc-converted', '', para.refs); }
      else { if (!['PAGE', 'NUMPAGES', 'NUMWORDS', 'NUMCHARS', 'SECTIONPAGES', 'SECTION', ''].includes(name)) ctx.tally.add('docx-field-flattened', name, para.refs); visitInline(ctx, child, para, state); }
      break;
    }
    case 'ins': case 'moveTo': {
      const applied = !ctx.revert;
      if (!state.skip) recordChange(ctx, child.name === 'ins' ? 'insert' : 'move-to', child, applied, para);
      visitInline(ctx, child, para, { ...state, skip: state.skip || !applied });
      break;
    }
    case 'del': case 'moveFrom': {
      const applied = ctx.revert;
      if (!state.skip) recordChange(ctx, child.name === 'del' ? 'delete' : 'move-from', child, applied, para);
      visitInline(ctx, child, para, { ...state, skip: state.skip || !applied });
      break;
    }
    case 'sdt': { const content = wChild(child, 'sdtContent'); if (content) visitInline(ctx, content, para, state); break; }
    case 'smartTag': case 'customXml': case 'dir': case 'bdo': visitInline(ctx, child, para, state); break;
    case 'commentRangeStart': {
      const id = attribute(child, 'id');
      if (id !== undefined && !state.skip) { const comment = ctx.comments.get(id); if (comment) { para.refs.push(comment.ref); ctx.open.add(id); } }
      break;
    }
    case 'commentRangeEnd': { const id = attribute(child, 'id'); if (id !== undefined) ctx.open.delete(id); break; }
    default: break;
  }
}

// ---- paragraphs ----------------------------------------------------------------------------------------------------

const textOf = (segs: readonly TextSeg[]): string => segs.map(seg => seg.text).join('');

function paragraphMark(ctx: WalkContext, pPr: XmlElement | undefined): { removed: boolean; ins?: XmlElement; del?: XmlElement } {
  const rPr = wChild(pPr, 'rPr');
  const ins = wChild(rPr, 'ins') ?? wChild(rPr, 'moveTo'), del = wChild(rPr, 'del') ?? wChild(rPr, 'moveFrom');
  const removed = ctx.revert ? ins !== undefined : del !== undefined;
  return { removed, ...(ins ? { ins } : {}), ...(del ? { del } : {}) };
}

/** What a paragraph is, from its style and the numbering it carries. */
function classify(ctx: WalkContext, props: ParaProps): { kind: StyleKind; effective: ParaProps; styleRun: RunProps } {
  const style = ctx.styles.paragraph(props.styleId);
  const effective: ParaProps = { ...style.pPr };
  for (const [key, value] of Object.entries(props)) if (value !== undefined) (effective as Record<string, unknown>)[key] = value;
  let kind = style.kind;
  if (kind.kind === 'normal' && effective.outline !== undefined && effective.outline >= 0 && effective.outline <= 8) kind = { kind: 'heading', level: effective.outline + 1 };
  return { kind, effective, styleRun: kind.kind === 'normal' ? style.rPr : {} };
}

/** Appends the items of one paragraph. `carry` holds the content of a paragraph whose mark was removed by a tracked change, to be joined to the next one. */
function walkParagraph(ctx: WalkContext, p: XmlElement, out: Item[], carry: { pieces: Piece[]; refs: Ref[] }): void {
  const pPr = wChild(p, 'pPr');
  const direct = readParaProps(pPr, ctx.revert), mark = paragraphMark(ctx, pPr);
  const { kind, effective, styleRun } = classify(ctx, direct);
  const para: ParagraphState = { pieces: [...carry.pieces], refs: [...carry.refs, {}], kind, styleRun, footnoteMarkers: 0, extra: [] };
  carry.pieces = []; carry.refs = [];
  if (mark.ins || mark.del) {
    const element = (ctx.revert ? mark.ins : mark.del) ?? mark.ins ?? mark.del!;
    recordChange(ctx, ctx.revert ? (mark.del ? 'delete' : 'insert') : (mark.ins ? 'insert' : 'delete'), element, !mark.removed, para, '');
  }
  const formatChange = wChild(pPr, 'pPrChange');
  if (formatChange) recordChange(ctx, 'format', formatChange, !ctx.revert, para, '');
  const runChange = (node: XmlElement): void => { for (const child of node.children) if (typeof child !== 'string') { if (isW(child, 'rPrChange')) recordChange(ctx, 'format', child, !ctx.revert, para, ''); else if (isW(child, 'r') || isW(child, 'hyperlink')) runChange(child); else if (isW(child, 'rPr')) runChange(child); } };
  runChange(p);
  visitInline(ctx, p, para, { skip: false });
  const sect = wChild(pPr, 'sectPr');
  if (sect) { const type = val(wChild(sect, 'type')); if (type !== 'continuous') para.extra.push({ t: 'pagebreak', refs: [] }); }

  if (mark.removed) { carry.pieces = para.pieces; carry.refs = para.refs; out.push(...para.extra); return; }

  const before = out.length;
  if (effective.pageBreakBefore) out.push({ t: 'pagebreak', refs: [] });
  // Split the pieces at pictures and page breaks: the text before and after each stays a paragraph of its own.
  let current: TextSeg[] = [], first = true, moved = 0, texts = 0;
  const emitText = (): void => {
    const segs = mergeSegs(current);
    current = [];
    if (!segs.length) return;
    const label = first && effective.numId !== undefined && effective.numId !== '0' ? labelFor(ctx, effective) : undefined;
    out.push({ t: 'p', refs: para.refs, kind: para.kind, props: effective, ...(label ? { label } : {}), segs });
    first = false; texts++;
  };
  const hasContent = para.pieces.some(piece => 'image' in piece || 'pagebreak' in piece || piece.text.trim() !== '');
  for (const piece of para.pieces) {
    if ('image' in piece) { emitText(); moved++; out.push({ t: 'image', refs: para.refs, picture: piece.image }); }
    else if ('pagebreak' in piece) { emitText(); out.push({ t: 'pagebreak', refs: para.refs }); }
    else current.push(piece);
  }
  emitText();
  if (moved > 0 && texts > 0) ctx.tally.add('docx-image-moved-to-block', '', para.refs, moved);
  // An empty numbered paragraph still takes a number in Word, so it must count here too.
  if (!hasContent && effective.numId !== undefined && effective.numId !== '0') labelFor(ctx, effective);
  if (!hasContent && out.length === before) out.push({ t: 'p', refs: para.refs, kind: para.kind, props: effective, segs: [] });
  out.push(...para.extra);
}

function labelFor(ctx: WalkContext, effective: ParaProps): PItem['label'] {
  let ilvl = effective.ilvl;
  const numId = effective.numId!;
  if (!ctx.definitions.has(numId)) return undefined;
  if (ilvl === undefined && effective.styleId !== undefined) ilvl = ctx.definitions.levelOfStyle(numId, effective.styleId);
  return ctx.numberer.label(numId, ilvl ?? 0);
}

// ---- tables --------------------------------------------------------------------------------------------------------

function rowStatus(ctx: WalkContext, tr: XmlElement): 'keep' | 'skip' {
  const trPr = wChild(tr, 'trPr');
  const ins = wChild(trPr, 'ins'), del = wChild(trPr, 'del');
  if (ins) recordChange(ctx, 'insert', ins, !ctx.revert, undefined, '');
  if (del) recordChange(ctx, 'delete', del, ctx.revert, undefined, '');
  return (ctx.revert && ins) || (!ctx.revert && del) ? 'skip' : 'keep';
}

function cellText(ctx: WalkContext, tc: XmlElement, ref: Ref[]): { text: string; align?: string; bold: boolean; formats: string[] } {
  const items: Item[] = [];
  ctx.tableDepth++;
  walkContainer(ctx, tc, items);
  ctx.tableDepth--;
  const lines: string[] = [], formats: string[] = [];
  let bold = true, any = false, align: string | undefined;
  const flattened = new Set<string>();
  for (const item of items) {
    if (item.t === 'p') {
      if (align === undefined && item.segs.length) align = item.props.jc;
      const parts: string[] = [];
      for (const seg of item.segs) {
        any = true;
        if (!seg.fmt.bold) bold = false;
        for (const key of ['italic', 'underline', 'strike', 'code', 'highlight'] as const) if (seg.fmt[key]) formats.push(key);
        if (seg.fmt.bold) formats.push('bold');
        if (seg.extras) for (const extra of seg.extras) formats.push(extra);
        parts.push(seg.href !== undefined && seg.href !== seg.text ? `${seg.text} (${seg.href})` : seg.text);
        if (seg.href !== undefined) formats.push('link');
      }
      ref.push(...item.refs);
      const text = parts.join('');
      if (item.label && text.trim() !== '') { flattened.add('list'); lines.push(`${item.label.text}${text}`); }
      else if (text.trim() !== '' || item.segs.length) lines.push(text);
    } else if (item.t === 'table') {
      flattened.add('table inside a cell');
      for (const row of item.rows) lines.push(row.cells.map(cell => cell.text).filter(text => text !== '').join(' '));
    } else if (item.t === 'image') { flattened.add('picture'); lines.push(`[Image${item.picture.alt ? `: ${item.picture.alt}` : ''}]`); }
    else if (item.t === 'toc') flattened.add('table of contents');
  }
  for (const reason of flattened) ctx.tally.add('docx-table-content-flattened', reason, ref);
  return { text: lines.filter(line => line.trim() !== '').join('\n'), ...(align !== undefined ? { align } : {}), bold: any && bold, formats };
}

function walkTable(ctx: WalkContext, tbl: XmlElement, out: Item[]): void {
  const refs: Ref[] = [];
  const rows: TableRowDraft[] = [];
  let columns = 0, merged = 0, headerAssumed = false, firstRow = true;
  const verticalOpen = new Map<number, boolean>();
  for (const tr of wChildren(tbl, 'tr')) {
    if (rowStatus(ctx, tr) === 'skip') continue;
    const header = on(wChild(wChild(tr, 'trPr'), 'tblHeader')) === true;
    if (firstRow) { if (!header) headerAssumed = true; firstRow = false; }
    const cells: TableRowDraft['cells'] = [];
    let column = 0;
    const elements: XmlElement[] = [];
    for (const child of tr.children) if (typeof child !== 'string') { if (isW(child, 'tc')) elements.push(child); else if (isW(child, 'sdt')) { const content = wChild(child, 'sdtContent'); if (content) elements.push(...wChildren(content, 'tc')); } }
    for (const tc of elements) {
      const tcPr = wChild(tc, 'tcPr');
      const span = Math.max(1, Number.parseInt(val(wChild(tcPr, 'gridSpan')) ?? '1', 10) || 1);
      const vMerge = wChild(tcPr, 'vMerge'), continued = vMerge !== undefined && val(vMerge) !== 'restart';
      if (wChild(tcPr, 'cellIns') || wChild(tcPr, 'cellDel') || wChild(tcPr, 'cellMerge')) ctx.tally.add('docx-content-dropped', 'cell-level tracked change', refs);
      if (span > 1 || vMerge !== undefined) merged += span > 1 ? 1 : 0;
      if (continued) { cells.push({ text: '', bold: false, formats: [] }); merged++; verticalOpen.set(column, true); }
      else { const content = cellText(ctx, tc, refs); cells.push(content); }
      for (let extra = 1; extra < span; extra++) cells.push({ text: '', bold: false, formats: [] });
      column += span;
    }
    columns = Math.max(columns, cells.length);
    rows.push({ cells, header });
  }
  if (merged) ctx.tally.add('docx-merged-cells-flattened', '', refs, merged);
  if (headerAssumed) ctx.tally.add('docx-table-header-assumed', '', refs);
  if (!rows.length) return;
  for (const row of rows) while (row.cells.length < columns) row.cells.push({ text: '', bold: false, formats: [] });
  out.push({ t: 'table', refs, rows, columns } satisfies TableItem);
}

// ---- containers ----------------------------------------------------------------------------------------------------

function isTocControl(sdt: XmlElement): boolean {
  const gallery = wChild(wChild(sdt, 'sdtPr'), 'docPartObj');
  const name = val(wChild(gallery, 'docPartGallery'));
  return name !== undefined && /table of contents/i.test(name);
}

/** Reads the block-level content of a body, a table cell, a text box or a note into items, in order. */
export function walkContainer(ctx: WalkContext, container: XmlElement, out: Item[]): void {
  const carry = { pieces: [] as Piece[], refs: [] as Ref[] };
  const visit = (element: XmlElement): void => {
    for (const child of element.children) {
      if (typeof child === 'string') continue;
      if (isMc(child, 'AlternateContent')) { for (const inner of chosen(child)) visitOne(inner); continue; }
      visitOne(child);
    }
  };
  const visitOne = (child: XmlElement): void => {
    if (!isW(child)) return;
    switch (child.name) {
      case 'p': walkParagraph(ctx, child, out, carry); break;
      case 'tbl': walkTable(ctx, child, out); break;
      case 'sdt': {
        if (isTocControl(child)) { out.push({ t: 'toc', refs: [] }); ctx.tally.add('docx-toc-converted'); break; }
        const content = wChild(child, 'sdtContent');
        if (content) visit(content);
        break;
      }
      case 'customXml': case 'smartTag': case 'dir': case 'bdo': visit(child); break;
      case 'ins': case 'moveTo': if (!ctx.revert) visit(child); break;
      case 'del': case 'moveFrom': if (ctx.revert) visit(child); break;
      case 'altChunk': ctx.tally.add('docx-content-dropped', 'content included from another file'); break;
      default: break;
    }
  };
  visit(container);
  if (carry.pieces.length) { const segs = mergeSegs(carry.pieces.filter((piece): piece is TextSeg => 'text' in piece)); if (segs.length) out.push({ t: 'p', refs: carry.refs, kind: { kind: 'normal' }, props: {}, segs }); }
}

export { textOf };
