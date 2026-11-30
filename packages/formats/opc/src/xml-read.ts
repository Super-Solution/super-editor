// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC

/** An XML problem, with a code to branch on and where it is. Bad files are refused, never half read. */
export class XmlError extends Error {
  constructor(readonly code: 'malformed' | 'unsupported' | 'too-large' | 'invalid-character', message: string, readonly line: number, readonly column: number) { super(`${message} (line ${line}, column ${column})`); this.name = 'XmlError'; }
}

export type XmlAttribute = { ns: string; local: string; value: string };
export type XmlElement = {
  /** Local name, without the prefix. */
  name: string;
  /** Namespace URI, or `''` when the element has none. */
  ns: string;
  attributes: XmlAttribute[];
  /** Child elements and text, in order. Comments and processing instructions are not kept; CDATA is text. */
  children: (XmlElement | string)[];
};

export type ParseXmlLimits = {
  /** Deepest element nesting. Default 256. */
  maxDepth?: number;
  /** Most elements. Default 2 000 000. */
  maxElements?: number;
  /** Most attributes on one element. Default 512. */
  maxAttributes?: number;
};

const XML_NS = 'http://www.w3.org/XML/1998/namespace';
const NAME_START = /[A-Za-z_:À-ÖØ-öø-˿Ͱ-ͽͿ-῿‌-‍⁰-↏Ⰰ-⿯、-퟿豈-﷏ﷰ-�\u{10000}-\u{EFFFF}]/u;
const NAME_CHAR = /[A-Za-z0-9_:.\-·À-ÖØ-öø-ͽͿ-῿‌-‍‿-⁀⁰-↏Ⰰ-⿯、-퟿豈-﷏ﷰ-�\u{10000}-\u{EFFFF}]/u;
const INVALID_CHARACTER = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/;
const NAMED_ENTITIES: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };

/** Decodes the bytes of an XML part: UTF-8 (with or without a byte order mark) or UTF-16 with one. Anything else is refused, not guessed. */
export function decodeXml(bytes: Uint8Array): string {
  const fail = (message: string): never => { throw new XmlError('unsupported', message, 1, 1); };
  try {
    if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le', { fatal: true }).decode(bytes.subarray(2));
    if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be', { fatal: true }).decode(bytes.subarray(2));
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
    const declared = /^﻿?<\?xml[^>]*\bencoding\s*=\s*["']([^"']+)["']/.exec(text)?.[1];
    if (declared !== undefined && !/^utf-?8$/i.test(declared)) return fail(`The XML declares the encoding "${declared}"; only UTF-8 and UTF-16 (with a byte order mark) are supported.`);
    return text.replace(/^﻿/, '');
  } catch (error) {
    if (error instanceof XmlError) throw error;
    return fail('The XML is not valid UTF-8 (or UTF-16 with a byte order mark).');
  }
}

/**
 * A small, strict, namespace-aware XML reader for Office Open XML parts. It exists so no format package has to carry an XML library, and
 * so the dangerous parts of XML are refused by construction: **a DOCTYPE (and with it every entity declaration and external reference) is
 * an error**, only the five predefined entities and character references are expanded, nesting, element and attribute counts are
 * limited, and the nesting is walked with a stack, not recursion. Characters XML 1.0 cannot hold are an error, not repaired. Line ends
 * are normalised to `\n`.
 */
export function parseXml(input: string | Uint8Array, limits: ParseXmlLimits = {}): XmlElement {
  const source = typeof input === 'string' ? input.replace(/^﻿/, '') : decodeXml(input);
  const maxDepth = limits.maxDepth ?? 256, maxElements = limits.maxElements ?? 2_000_000, maxAttributes = limits.maxAttributes ?? 512;
  const text = source.includes('\r') ? source.replace(/\r\n?/g, '\n') : source;
  const position = (at: number): { line: number; column: number } => {
    let line = 1, last = -1;
    for (let index = text.indexOf('\n'); index !== -1 && index < at; index = text.indexOf('\n', index + 1)) { line++; last = index; }
    return { line, column: at - last };
  };
  const fail = (code: XmlError['code'], message: string, at: number): never => { const where = position(at); throw new XmlError(code, message, where.line, where.column); };
  const bad = INVALID_CHARACTER.exec(text);
  if (bad) fail('invalid-character', `The character U+${bad[0].charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')} cannot appear in XML.`, bad.index);
  const wellFormed = (text as { isWellFormed?: () => boolean }).isWellFormed;
  if (typeof wellFormed === 'function' && !wellFormed.call(text)) fail('invalid-character', 'The text contains an unpaired surrogate.', 0);

  const length = text.length;
  let at = 0, elements = 0, root: XmlElement | undefined;
  type Open = { element: XmlElement; scope: Map<string, string>; qname: string };
  const stack: Open[] = [];
  const rootScope = new Map<string, string>([['xml', XML_NS]]);

  const skipSpace = (): void => { while (at < length && (text.charCodeAt(at) === 0x20 || text.charCodeAt(at) === 0x09 || text.charCodeAt(at) === 0x0a)) at++; };
  const readName = (): string => {
    const start = at;
    if (at >= length) fail('malformed', 'A name was expected.', at);
    const first = String.fromCodePoint(text.codePointAt(at)!);
    if (!NAME_START.test(first)) fail('malformed', `"${first}" cannot start a name.`, at);
    at += first.length;
    while (at < length) { const char = String.fromCodePoint(text.codePointAt(at)!); if (!NAME_CHAR.test(char)) break; at += char.length; }
    return text.slice(start, at);
  };
  const expand = (raw: string, base: number, attribute: boolean): string => {
    if (!raw.includes('&') && !(attribute && /[\t\n]/.test(raw))) return raw;
    let out = '';
    for (let index = 0; index < raw.length; index++) {
      const char = raw[index]!;
      if (char === '&') {
        const end = raw.indexOf(';', index);
        if (end < 0) return fail('malformed', 'An "&" is not followed by an entity and ";".', base + index);
        const name = raw.slice(index + 1, end);
        if (name[0] === '#') {
          const hex = name[1] === 'x';
          const digits = name.slice(hex ? 2 : 1);
          if (!(hex ? /^[0-9A-Fa-f]{1,6}$/ : /^[0-9]{1,7}$/).test(digits)) return fail('malformed', `"&${name};" is not a valid character reference.`, base + index);
          const code = Number.parseInt(digits, hex ? 16 : 10);
          const valid = code === 0x9 || code === 0xa || code === 0xd || (code >= 0x20 && code <= 0xd7ff) || (code >= 0xe000 && code <= 0xfffd) || (code >= 0x10000 && code <= 0x10ffff);
          if (!valid) return fail('invalid-character', `"&${name};" refers to a character XML cannot hold.`, base + index);
          out += String.fromCodePoint(code);
        } else if (Object.hasOwn(NAMED_ENTITIES, name)) out += NAMED_ENTITIES[name];
        else return fail('unsupported', `The entity "&${name};" is not predefined. Entities are not supported.`, base + index);
        index = end;
      } else if (attribute && (char === '\t' || char === '\n')) out += ' ';
      else out += char;
    }
    return out;
  };
  const resolve = (open: Map<string, string>, qname: string, isAttribute: boolean, where: number): { ns: string; local: string } => {
    const colon = qname.indexOf(':');
    if (colon < 0) return { ns: isAttribute ? '' : open.get('') ?? '', local: qname };
    const prefix = qname.slice(0, colon), found = open.get(prefix);
    if (found === undefined) return fail('malformed', `The prefix "${prefix}" is not declared.`, where);
    return { ns: found, local: qname.slice(colon + 1) };
  };

  // Prolog: optional declaration, comments, processing instructions. A DOCTYPE is refused.
  const finishProlog = (): void => {
    for (;;) {
      skipSpace();
      if (text.startsWith('<?', at)) { const end = text.indexOf('?>', at + 2); if (end < 0) fail('malformed', 'A processing instruction is not closed.', at); at = end + 2; }
      else if (text.startsWith('<!--', at)) { const end = text.indexOf('-->', at + 4); if (end < 0) fail('malformed', 'A comment is not closed.', at); at = end + 3; }
      else if (text.startsWith('<!DOCTYPE', at) || text.startsWith('<!doctype', at)) fail('unsupported', 'A DOCTYPE is not allowed: DTDs and entity declarations are refused.', at);
      else return;
    }
  };
  finishProlog();
  if (at >= length) fail('malformed', 'The document is empty.', 0);

  while (at < length) {
    if (stack.length === 0 && root) { // after the root: only whitespace, comments and processing instructions
      skipSpace();
      if (at >= length) break;
      if (text.startsWith('<!--', at)) { const end = text.indexOf('-->', at + 4); if (end < 0) fail('malformed', 'A comment is not closed.', at); at = end + 3; continue; }
      if (text.startsWith('<?', at)) { const end = text.indexOf('?>', at + 2); if (end < 0) fail('malformed', 'A processing instruction is not closed.', at); at = end + 2; continue; }
      fail('malformed', 'Content after the root element.', at);
    }
    const lt = text.indexOf('<', at);
    if (lt < 0) { if (stack.length) fail('malformed', `The element <${stack[stack.length - 1]!.qname}> is not closed.`, length); fail('malformed', 'No root element.', at); }
    if (lt > at) {
      if (!stack.length) fail('malformed', 'Text outside the root element.', at);
      const raw = text.slice(at, lt);
      if (raw.includes(']]>')) fail('malformed', 'The sequence "]]>" cannot appear in text.', at + raw.indexOf(']]>'));
      stack[stack.length - 1]!.element.children.push(expand(raw, at, false));
      at = lt;
    }
    if (text.startsWith('<!--', at)) { const end = text.indexOf('-->', at + 4); if (end < 0) fail('malformed', 'A comment is not closed.', at); at = end + 3; continue; }
    if (text.startsWith('<![CDATA[', at)) {
      const end = text.indexOf(']]>', at + 9);
      if (end < 0) fail('malformed', 'A CDATA section is not closed.', at);
      if (!stack.length) fail('malformed', 'Text outside the root element.', at);
      stack[stack.length - 1]!.element.children.push(text.slice(at + 9, end)); at = end + 3; continue;
    }
    if (text.startsWith('<?', at)) { const end = text.indexOf('?>', at + 2); if (end < 0) fail('malformed', 'A processing instruction is not closed.', at); at = end + 2; continue; }
    if (text.startsWith('<!', at)) fail('unsupported', 'Declarations inside the document (DOCTYPE, ENTITY, ...) are not allowed.', at);
    if (text.startsWith('</', at)) {
      at += 2;
      const name = readName();
      skipSpace();
      if (text[at] !== '>') fail('malformed', 'A closing tag must end with ">".', at);
      const open = stack.pop();
      if (!open || open.qname !== name) fail('malformed', `The closing tag </${name}> does not match ${open ? `<${open.qname}>` : 'any open element'}.`, at);
      at++;
      continue;
    }
    // start tag
    const tagAt = at;
    at++;
    const qname = readName();
    const raw: { qname: string; value: string; at: number }[] = [];
    let selfClosing = false;
    for (;;) {
      const before = at;
      skipSpace();
      if (at >= length) fail('malformed', `The tag <${qname}> is not closed.`, tagAt);
      const char = text[at];
      if (char === '>') { at++; break; }
      if (char === '/') { if (text[at + 1] !== '>') fail('malformed', 'A "/" in a tag must be followed by ">".', at); at += 2; selfClosing = true; break; }
      if (at === before) fail('malformed', 'Attributes must be separated by white space.', at);
      const attributeAt = at, name = readName();
      skipSpace();
      if (text[at] !== '=') fail('malformed', `The attribute "${name}" has no value.`, at);
      at++;
      skipSpace();
      const quote = text[at];
      if (quote !== '"' && quote !== "'") fail('malformed', `The value of "${name}" must be quoted.`, at);
      const close = text.indexOf(quote!, at + 1);
      if (close < 0) fail('malformed', `The value of "${name}" is not closed.`, at);
      const value = text.slice(at + 1, close);
      if (value.includes('<')) fail('malformed', `The value of "${name}" contains "<".`, at + 1 + value.indexOf('<'));
      raw.push({ qname: name, value: expand(value, at + 1, true), at: attributeAt });
      at = close + 1;
      if (raw.length > maxAttributes) fail('too-large', `An element has more than ${maxAttributes} attributes.`, attributeAt);
    }
    if (++elements > maxElements) fail('too-large', `The document has more than ${maxElements} elements.`, tagAt);
    if (stack.length >= maxDepth) fail('too-large', `Elements are nested deeper than ${maxDepth} levels.`, tagAt);
    const parentScope = stack.length ? stack[stack.length - 1]!.scope : rootScope;
    let scope = parentScope;
    for (const entry of raw) {
      if (entry.qname === 'xmlns' || entry.qname.startsWith('xmlns:')) {
        if (scope === parentScope) scope = new Map(parentScope);
        const prefix = entry.qname === 'xmlns' ? '' : entry.qname.slice(6);
        if (prefix !== '' && entry.value === '') fail('malformed', `The prefix "${prefix}" cannot be bound to an empty namespace.`, entry.at);
        scope.set(prefix, entry.value);
      }
    }
    const name = resolve(scope, qname, false, tagAt);
    const attributes: XmlAttribute[] = [], seen = new Set<string>();
    for (const entry of raw) {
      if (entry.qname === 'xmlns' || entry.qname.startsWith('xmlns:')) continue;
      const resolved = resolve(scope, entry.qname, true, entry.at), key = `${resolved.ns}\u0000${resolved.local}`;
      if (seen.has(key)) fail('malformed', `The attribute "${entry.qname}" appears twice.`, entry.at);
      seen.add(key);
      attributes.push({ ns: resolved.ns, local: resolved.local, value: entry.value });
    }
    const element: XmlElement = { name: name.local, ns: name.ns, attributes, children: [] };
    if (stack.length) stack[stack.length - 1]!.element.children.push(element);
    else if (root) fail('malformed', 'More than one root element.', tagAt);
    else root = element;
    if (!selfClosing) stack.push({ element, scope, qname });
  }
  if (stack.length) fail('malformed', `The element <${stack[stack.length - 1]!.qname}> is not closed.`, length);
  if (!root) fail('malformed', 'No root element.', 0);
  return root!;
}

// ---- reading helpers -----------------------------------------------------------------------------------------------

/** The child elements, optionally only those with this local name (and namespace). */
export function childElements(element: XmlElement, name?: string, ns?: string): XmlElement[] {
  const out: XmlElement[] = [];
  for (const child of element.children) if (typeof child !== 'string' && (name === undefined || child.name === name) && (ns === undefined || child.ns === ns)) out.push(child);
  return out;
}
/** The first child element with this local name (and namespace). */
export function firstChild(element: XmlElement, name: string, ns?: string): XmlElement | undefined {
  for (const child of element.children) if (typeof child !== 'string' && child.name === name && (ns === undefined || child.ns === ns)) return child;
  return undefined;
}
/** An attribute by local name. Without `ns`, an unqualified attribute wins over a qualified one with the same local name. */
export function attribute(element: XmlElement, name: string, ns?: string): string | undefined {
  let qualified: string | undefined;
  for (const entry of element.attributes) {
    if (entry.local !== name) continue;
    if (ns !== undefined) { if (entry.ns === ns) return entry.value; continue; }
    if (entry.ns === '') return entry.value;
    qualified ??= entry.value;
  }
  return qualified;
}
/** All the text under an element, in document order. */
export function textContent(element: XmlElement): string {
  let out = '';
  for (const child of element.children) out += typeof child === 'string' ? child : textContent(child);
  return out;
}
