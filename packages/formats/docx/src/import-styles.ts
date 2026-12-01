// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import { attribute, type XmlElement } from '@supersolutions/super-editor-opc';

/** Word's main namespaces, Transitional and Strict. Elements are matched by local name inside these and nowhere else. */
export const W_NAMESPACES: ReadonlySet<string> = new Set(['http://schemas.openxmlformats.org/wordprocessingml/2006/main', 'http://purl.oclc.org/ooxml/wordprocessingml/main']);
export const M_NAMESPACES: ReadonlySet<string> = new Set(['http://schemas.openxmlformats.org/officeDocument/2006/math', 'http://purl.oclc.org/ooxml/officeDocument/math']);
export const isW = (element: XmlElement, name?: string): boolean => W_NAMESPACES.has(element.ns) && (name === undefined || element.name === name);
/** The child elements of Word's namespace with this local name. */
export const wChildren = (element: XmlElement, name: string): XmlElement[] => element.children.filter((child): child is XmlElement => typeof child !== 'string' && child.name === name && W_NAMESPACES.has(child.ns));
export const wChild = (element: XmlElement | undefined, name: string): XmlElement | undefined => element ? wChildren(element, name)[0] : undefined;
/** `w:val` of an element (Transitional and Strict both use the unqualified or the `w:` attribute). */
export const val = (element: XmlElement | undefined): string | undefined => element ? attribute(element, 'val') : undefined;
/** A Word on/off property: present without a value is on; `0`, `false`, `off` and `none` are off. */
export function on(element: XmlElement | undefined): boolean | undefined {
  if (!element) return undefined;
  const value = val(element)?.toLowerCase();
  return !(value === '0' || value === 'false' || value === 'off' || value === 'none');
}

export type RunProps = {
  bold?: boolean; italic?: boolean; underline?: boolean; strike?: boolean; highlight?: string; shade?: string; font?: string;
  color?: string; size?: number; vertAlign?: 'superscript' | 'subscript'; caps?: boolean; hidden?: boolean;
};
export type Border = { color: string; width: number };
export type ParaProps = {
  styleId?: string; numId?: string; ilvl?: number; outline?: number; jc?: string; left?: number; keepNext?: boolean; shade?: string;
  borderLeft?: Border; borderBottom?: Border; pageBreakBefore?: boolean; sectionBreak?: boolean;
};

function assign<T extends object>(target: T, source: { [K in keyof T]?: T[K] | undefined }): T {
  for (const [key, value] of Object.entries(source)) if (value !== undefined) (target as Record<string, unknown>)[key] = value;
  return target;
}

/**
 * Run properties from a `w:rPr`. With `revert`, a tracked formatting change is read as the formatting it replaced (what rejecting it
 * gives); otherwise the properties as they stand (what accepting it gives).
 */
export function readRunProps(rPr: XmlElement | undefined, revert = false): RunProps {
  if (!rPr) return {};
  if (revert) { const change = wChild(rPr, 'rPrChange'), old = wChild(change, 'rPr'); if (change) return readRunProps(old, false); }
  const props: RunProps = {};
  const flag = (name: string): boolean | undefined => on(wChild(rPr, name));
  assign(props, { bold: flag('b'), italic: flag('i') });
  const strike = flag('strike'), double = flag('dstrike');
  if (strike !== undefined || double !== undefined) props.strike = strike === true || double === true;
  const underline = wChild(rPr, 'u');
  if (underline) props.underline = (val(underline) ?? 'single') !== 'none';
  const highlight = val(wChild(rPr, 'highlight'));
  if (highlight !== undefined) props.highlight = highlight;
  const shd = wChild(rPr, 'shd'), fill = shd ? attribute(shd, 'fill') : undefined;
  if (fill && fill.toLowerCase() !== 'auto') props.shade = fill.toUpperCase();
  const fonts = wChild(rPr, 'rFonts');
  if (fonts) { const font = attribute(fonts, 'ascii') ?? attribute(fonts, 'hAnsi'); if (font) props.font = font; }
  const color = val(wChild(rPr, 'color'));
  if (color && color.toLowerCase() !== 'auto') props.color = color.toUpperCase();
  const size = Number.parseInt(val(wChild(rPr, 'sz')) ?? '', 10);
  if (Number.isFinite(size)) props.size = size;
  const align = val(wChild(rPr, 'vertAlign'));
  if (align === 'superscript' || align === 'subscript') props.vertAlign = align;
  if (on(wChild(rPr, 'caps')) || on(wChild(rPr, 'smallCaps'))) props.caps = true;
  if (on(wChild(rPr, 'vanish')) || on(wChild(rPr, 'webHidden'))) props.hidden = true;
  return props;
}

const readBorder = (element: XmlElement | undefined): Border | undefined => {
  if (!element) return undefined;
  const style = val(element);
  if (style === undefined || style === 'nil' || style === 'none') return undefined;
  const color = (attribute(element, 'color') ?? 'auto').toUpperCase(), width = Number.parseInt(attribute(element, 'sz') ?? '0', 10);
  return { color, width: Number.isFinite(width) ? width : 0 };
};

/** Paragraph properties from a `w:pPr`, with the same `revert` meaning as `readRunProps`. */
export function readParaProps(pPr: XmlElement | undefined, revert = false): ParaProps {
  if (!pPr) return {};
  if (revert) { const change = wChild(pPr, 'pPrChange'), old = wChild(change, 'pPr'); if (change) return readParaProps(old, false); }
  const props: ParaProps = {};
  const style = val(wChild(pPr, 'pStyle'));
  if (style !== undefined) props.styleId = style;
  const numPr = wChild(pPr, 'numPr');
  if (numPr) {
    const numId = val(wChild(numPr, 'numId')), ilvl = Number.parseInt(val(wChild(numPr, 'ilvl')) ?? '', 10);
    if (numId !== undefined) props.numId = numId;
    if (Number.isFinite(ilvl)) props.ilvl = ilvl;
  }
  const outline = Number.parseInt(val(wChild(pPr, 'outlineLvl')) ?? '', 10);
  if (Number.isFinite(outline)) props.outline = outline;
  const jc = val(wChild(pPr, 'jc'));
  if (jc !== undefined) props.jc = jc;
  const ind = wChild(pPr, 'ind');
  if (ind) { const left = Number.parseInt(attribute(ind, 'left') ?? attribute(ind, 'start') ?? '', 10); if (Number.isFinite(left)) props.left = left; }
  if (on(wChild(pPr, 'keepNext'))) props.keepNext = true;
  if (on(wChild(pPr, 'pageBreakBefore'))) props.pageBreakBefore = true;
  const shd = wChild(pPr, 'shd'), fill = shd ? attribute(shd, 'fill') : undefined;
  if (fill && fill.toLowerCase() !== 'auto') props.shade = fill.toUpperCase();
  const borders = wChild(pPr, 'pBdr');
  if (borders) assign(props, { borderLeft: readBorder(wChild(borders, 'left') ?? wChild(borders, 'start')), borderBottom: readBorder(wChild(borders, 'bottom')) });
  return props;
}

type StyleEntry = { id: string; type: string; name: string; basedOn?: string; pPr: ParaProps; rPr: RunProps };
/** What a paragraph style makes a paragraph, from its (built-in, English) name, following `basedOn`. */
export type StyleKind = { kind: 'normal' } | { kind: 'title' } | { kind: 'heading'; level: number } | { kind: 'quote' } | { kind: 'caption' } | { kind: 'code' };

export type Styles = {
  /** The kind of a paragraph style, and the properties it adds up to (itself and everything it is based on). */
  paragraph(styleId: string | undefined): { kind: StyleKind; pPr: ParaProps; rPr: RunProps };
  /** The run properties of a character style (itself and what it is based on). `link` is true for the Hyperlink style, whose look the importer does not copy. */
  character(styleId: string | undefined): { rPr: RunProps; link: boolean };
  /** Properties of the document defaults and the default paragraph style, which every run starts from. */
  defaults: { rPr: RunProps };
};

const NAMES: Record<string, StyleKind> = {
  title: { kind: 'title' }, quote: { kind: 'quote' }, 'intense quote': { kind: 'quote' }, caption: { kind: 'caption' },
  'code block': { kind: 'code' }, code: { kind: 'code' }, 'source code': { kind: 'code' }, 'preformatted text': { kind: 'code' }, 'html preformatted': { kind: 'code' },
};
const kindOfName = (name: string): StyleKind | undefined => {
  const lower = name.trim().toLowerCase(), heading = /^heading\s*([1-9])$/.exec(lower);
  return heading ? { kind: 'heading', level: Number(heading[1]) } : Object.hasOwn(NAMES, lower) ? NAMES[lower] : undefined;
};

/** Reads `styles.xml`. Missing gives a style sheet in which every style is plain; the built-in ids (`Heading1`, `Title`, ...) are still recognised. */
export function readStyles(root: XmlElement | undefined): Styles {
  const entries = new Map<string, StyleEntry>();
  let defaultRun: RunProps = {}, defaultParagraphStyle: string | undefined;
  if (root) {
    const docDefaults = wChild(root, 'docDefaults');
    defaultRun = readRunProps(wChild(wChild(docDefaults, 'rPrDefault'), 'rPr'));
    for (const style of wChildren(root, 'style')) {
      const id = attribute(style, 'styleId');
      if (id === undefined) continue;
      const type = attribute(style, 'type') ?? 'paragraph', basedOn = val(wChild(style, 'basedOn'));
      entries.set(id, { id, type, name: val(wChild(style, 'name')) ?? id, ...(basedOn !== undefined ? { basedOn } : {}), pPr: readParaProps(wChild(style, 'pPr')), rPr: readRunProps(wChild(style, 'rPr')) });
      if (type === 'paragraph' && on({ name: 'default', ns: '', attributes: [{ ns: '', local: 'val', value: attribute(style, 'default') ?? '0' }], children: [] })) defaultParagraphStyle = id;
    }
  }
  const chain = (styleId: string | undefined, type: string): StyleEntry[] => {
    const out: StyleEntry[] = [], seen = new Set<string>();
    for (let id = styleId; id !== undefined && !seen.has(id) && out.length < 32; ) { seen.add(id); const entry = entries.get(id); if (!entry || entry.type !== type) break; out.push(entry); id = entry.basedOn; }
    return out;
  };
  const paragraphCache = new Map<string, ReturnType<Styles['paragraph']>>(), characterCache = new Map<string, ReturnType<Styles['character']>>();
  const baseRun = (): RunProps => ({ ...defaultRun, ...(defaultParagraphStyle ? chain(defaultParagraphStyle, 'paragraph').reduceRight((all, entry) => assign(all, entry.rPr), {} as RunProps) : {}) });
  return {
    defaults: { rPr: baseRun() },
    paragraph(styleId) {
      const key = styleId ?? '', cached = paragraphCache.get(key);
      if (cached) return cached;
      const steps = chain(styleId, 'paragraph');
      let kind: StyleKind | undefined;
      for (const step of steps) { kind = kindOfName(step.name); if (kind) break; }
      if (!kind && styleId !== undefined) kind = kindOfName(styleId.replace(/^([A-Za-z]+)(\d)$/, '$1 $2'));
      const result = { kind: kind ?? { kind: 'normal' as const }, pPr: steps.reduceRight((all, step) => assign(all, step.pPr), {} as ParaProps), rPr: steps.reduceRight((all, step) => assign(all, step.rPr), {} as RunProps) };
      paragraphCache.set(key, result);
      return result;
    },
    character(styleId) {
      const key = styleId ?? '', cached = characterCache.get(key);
      if (cached) return cached;
      const steps = chain(styleId, 'character'), link = steps.some(step => step.name.toLowerCase() === 'hyperlink' || step.id === 'Hyperlink');
      const result = { rPr: link ? {} : steps.reduceRight((all, step) => assign(all, step.rPr), {} as RunProps), link };
      characterCache.set(key, result);
      return result;
    },
  };
}
