// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import { ZipError, readZip, type ReadZipLimits } from './zip.js';
import { XmlError, attribute, childElements, parseXml, type ParseXmlLimits, type XmlElement } from './xml-read.js';

export type PackageRelationship = {
  id: string;
  /** The full relationship type URI. Compare with `endsWith('/styles')` and the like; Strict and Transitional files use different prefixes. */
  type: string;
  /** For an internal relationship the part name without a leading slash (`word/styles.xml`), otherwise the address as written in the file. */
  target: string;
  external: boolean;
};

/** A package that has been read: every part is in memory and the container structure is already checked. */
export interface OpenedPackage {
  /** Part names as written in the file, in archive order. */
  parts(): string[];
  has(part: string): boolean;
  /** The bytes of a part, or undefined. Part names are compared without regard to case, as OPC requires. */
  bytes(part: string): Uint8Array | undefined;
  /** The content type of a part (an Override, else the Default for its extension), or undefined. */
  contentType(part: string): string | undefined;
  /** The relationships of a part (or of the package with `null`). Empty when it has none. */
  relationships(source: string | null): PackageRelationship[];
  /** The first relationship of a type from a source (matching the end of the type URI, for example `'/officeDocument'`). */
  relationshipOfType(source: string | null, typeSuffix: string): PackageRelationship | undefined;
  /** Parses a part as XML (UTF-8 or UTF-16), with the reader's limits. Throws `XmlError`. Undefined when the part does not exist. */
  xml(part: string, limits?: ParseXmlLimits): XmlElement | undefined;
}

const RELS_NS = 'http://schemas.openxmlformats.org/package/2006/relationships';
const TYPES_NS = 'http://schemas.openxmlformats.org/package/2006/content-types';

function resolveTarget(source: string | null, target: string): string {
  const base = source === null ? [] : source.split('/').slice(0, -1);
  const stack = target.startsWith('/') ? [] : base;
  for (const segment of target.replace(/^\/+/, '').split('/')) {
    if (segment === '' || segment === '.') continue;
    if (segment === '..') { if (!stack.length) throw new ZipError('unsafe-path', `The relationship target "${target}" climbs out of the package.`); stack.pop(); } else stack.push(segment);
  }
  return stack.join('/');
}

/**
 * Reads an Office Open XML package (docx, xlsx, pptx, ...): the ZIP with the safety limits of `readZip`, `[Content_Types].xml` and the
 * relationship parts. Throws `ZipError` for anything that is not a well-formed package (no content types, no package relationships, a
 * relationship that points outside the package) and `XmlError` for malformed XML in those parts. It does not interpret the document.
 */
export async function openPackage(bytes: Uint8Array, limits: ReadZipLimits = {}): Promise<OpenedPackage> {
  const files = await readZip(bytes, limits);
  const byLower = new Map<string, string>();
  for (const path of files.keys()) byLower.set(path.toLowerCase(), path);
  const actual = (part: string): string | undefined => files.has(part) ? part : byLower.get(part.toLowerCase());
  const typesBytes = files.get('[Content_Types].xml') ?? files.get(byLower.get('[content_types].xml') ?? '');
  if (!typesBytes) throw new ZipError('corrupt', 'The package has no [Content_Types].xml, so it is not an Office Open XML file.');
  let types: XmlElement;
  try { types = parseXml(typesBytes); } catch (error) { throw error instanceof XmlError ? new ZipError('corrupt', `[Content_Types].xml is damaged: ${error.message}`) : error; }
  if (types.name !== 'Types' || types.ns !== TYPES_NS) throw new ZipError('corrupt', '[Content_Types].xml is not a content types part.');
  const defaults = new Map<string, string>(), overrides = new Map<string, string>();
  for (const entry of childElements(types)) {
    const contentType = attribute(entry, 'ContentType');
    if (contentType === undefined) continue;
    if (entry.name === 'Default') { const extension = attribute(entry, 'Extension'); if (extension !== undefined) defaults.set(extension.toLowerCase(), contentType); }
    else if (entry.name === 'Override') { const name = attribute(entry, 'PartName'); if (name !== undefined) overrides.set(name.replace(/^\/+/, '').toLowerCase(), contentType); }
  }
  const relationshipCache = new Map<string | null, PackageRelationship[]>();
  const relationshipsPath = (source: string | null): string => source === null ? '_rels/.rels' : `${source.slice(0, source.lastIndexOf('/') + 1)}_rels/${source.slice(source.lastIndexOf('/') + 1)}.rels`;
  const relationships = (source: string | null): PackageRelationship[] => {
    const cached = relationshipCache.get(source);
    if (cached) return cached;
    const path = actual(relationshipsPath(source)), list: PackageRelationship[] = [];
    if (path) {
      let root: XmlElement;
      try { root = parseXml(files.get(path)!); } catch (error) { throw error instanceof XmlError ? new ZipError('corrupt', `${path} is damaged: ${error.message}`) : error; }
      if (root.name !== 'Relationships' || root.ns !== RELS_NS) throw new ZipError('corrupt', `${path} is not a relationships part.`);
      const ids = new Set<string>();
      for (const entry of childElements(root, 'Relationship')) {
        const id = attribute(entry, 'Id'), type = attribute(entry, 'Type'), target = attribute(entry, 'Target');
        if (id === undefined || type === undefined || target === undefined) throw new ZipError('corrupt', `${path} has a relationship without Id, Type or Target.`);
        if (ids.has(id)) throw new ZipError('corrupt', `${path} uses the relationship id "${id}" twice.`);
        ids.add(id);
        const external = attribute(entry, 'TargetMode')?.toLowerCase() === 'external';
        list.push({ id, type, target: external ? target : resolveTarget(source, target), external });
      }
    }
    relationshipCache.set(source, list);
    return list;
  };
  if (!actual('_rels/.rels')) throw new ZipError('corrupt', 'The package has no _rels/.rels, so it is not an Office Open XML file.');
  relationships(null);
  return {
    parts: () => [...files.keys()],
    has: part => actual(part) !== undefined,
    bytes: part => { const path = actual(part); return path === undefined ? undefined : files.get(path); },
    contentType: part => {
      const path = actual(part);
      if (path === undefined) return undefined;
      const override = overrides.get(path.toLowerCase());
      if (override) return override;
      const dot = path.lastIndexOf('.');
      return dot < 0 ? undefined : defaults.get(path.slice(dot + 1).toLowerCase());
    },
    relationships,
    relationshipOfType: (source, suffix) => relationships(source).find(rel => rel.type.endsWith(suffix)),
    xml: (part, parseLimits) => { const path = actual(part); return path === undefined ? undefined : parseXml(files.get(path)!, parseLimits); },
  };
}
