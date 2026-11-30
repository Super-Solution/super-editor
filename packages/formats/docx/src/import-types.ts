// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import type { FormatWarning, Highlight, ImportBaseOptions } from '@supersolutions/super-editor-core';
import type { PackageRelationship } from '@supersolutions/super-editor-opc';
import type { Label } from './import-numbering.js';
import type { ParaProps, StyleKind } from './import-styles.js';

/** A picture found in the Word file, given to `storeImage` so the host can keep it somewhere and name an https address for it. */
export type DocxPicture = {
  /** The picture's bytes, exactly as stored in the file (PNG, JPEG or GIF). */
  bytes: Uint8Array;
  mime: string;
  ext: string;
  /** The pixel size of the picture itself, read from its header (not the size it has on the page). */
  widthPx: number;
  heightPx: number;
  /** Alternative text from the file (`descr`, else the title); empty when the author gave none. */
  alt: string;
  /** The block that will show the picture. */
  blockId: string;
  /** The part name in the file, for example `word/media/image1.png`. */
  part: string;
};
/**
 * Turns a picture of the Word file into an https address the document can point at, by storing it (object storage, a media service, the
 * host's own cache). Return `null` or `undefined` to leave that picture out. May be asynchronous; a throw or a rejected promise counts as
 * `null` and is reported, never thrown out of the import. The package never uploads anything itself and never fetches an address.
 */
export type StoreImage = (picture: DocxPicture) => string | null | undefined | Promise<string | null | undefined>;

export type DocxImportOptions = ImportBaseOptions & {
  /** Block ids are `<idPrefix>-1`, `<idPrefix>-2`, … in document order. Default `docx`. */
  idPrefix?: string;
  /**
   * What to do with tracked changes (revision marks) in the file. `accept` (default) shows the text as it reads once every change is
   * accepted, `reject` as it read before any change. Either way the document holds one version, `changes` in the result lists every
   * change, and a warning says how many were applied.
   */
  changes?: 'accept' | 'reject';
  /** See `StoreImage`. Without it pictures cannot be kept (the document only points at https addresses) and each becomes a placeholder line, reported in a warning. */
  storeImage?: StoreImage;
};

/** A comment of the Word file. The document has no comments, so they come back beside it, tied to the block they start in. */
export type DocxComment = {
  id: string;
  author?: string;
  initials?: string;
  /** ISO time as written in the file (Word writes local time without a zone; it is not converted). */
  date?: string;
  text: string;
  /** The block the commented text starts in (the table for text inside a table, the list for a list item). */
  blockId?: string;
  /** The commented text, up to 300 characters. */
  quote?: string;
  /** The id of the comment this one answers. */
  replyTo?: string;
  /** Marked as resolved in the file. */
  resolved?: boolean;
};
export type DocxTrackedChange = {
  kind: 'insert' | 'delete' | 'move-from' | 'move-to' | 'format';
  author?: string;
  date?: string;
  /** The text inside the change, up to 300 characters (empty for a paragraph mark or a formatting change). */
  text: string;
  /** The block that holds the change in the imported document, when it survived into one. */
  blockId?: string;
  /** `true` when the change is in the imported text (accepted insertions, rejected deletions), `false` when it was left out. */
  applied: boolean;
};

export type Ref = { blockId?: string };
export type Fmt = { bold?: true; italic?: true; underline?: true; strike?: true; code?: true; highlight?: Highlight };
export type TextSeg = { text: string; fmt: Fmt; href?: string; /** Formatting the document cannot hold, by name. */ extras?: string[] };
export type PictureRef = { alt: string; widthEmu: number; heightEmu: number; /** The part inside the file, when the picture is embedded. */ part?: string; /** An https address, when the picture is linked. */ url?: string; why?: string };
export type PItem = {
  t: 'p'; refs: Ref[]; kind: StyleKind; props: ParaProps; label?: Label; segs: TextSeg[];
  /** The footnote or endnote text: it is imported as is, with no further interpretation. */
  note?: boolean;
};
export type TableRowDraft = { cells: { text: string; align?: string; bold: boolean; formats: string[]; style?: Fmt }[]; header: boolean };
export type TableItem = { t: 'table'; refs: Ref[]; rows: TableRowDraft[]; columns: number };
export type ImageItem = { t: 'image'; refs: Ref[]; picture: PictureRef };
export type Item = PItem | TableItem | ImageItem | { t: 'toc'; refs: Ref[] } | { t: 'pagebreak'; refs: Ref[] };

/** The warning codes this importer can return with the hint each carries; published before an import (`Importer.losses`). */
export type LossTable = Readonly<Record<string, string>>;
export type { FormatWarning, PackageRelationship };
