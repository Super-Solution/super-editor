// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import { WARNING_BLOCKS, type FormatWarning } from '@supersolutions/super-editor-core';
import type { Ref } from './import-types.js';

/**
 * Every warning the Word importer can return, with the hint it carries. The editor's document is smaller than Word's, so each of these
 * is something the file has that the document cannot hold; none of them is ever dropped without one.
 */
export const DOCX_IMPORT_LOSSES = {
  'docx-comments-not-in-document': 'The document has no comments. They are returned next to it as `comments`, each with the block it starts in; show them from there, or keep the Word file.',
  'docx-tracked-changes-accepted': 'The document holds the text as it reads with every change accepted. Every change is returned as `changes`; import with changes: "reject" to read the text as it was before them.',
  'docx-tracked-changes-rejected': 'The document holds the text as it read before any change (insertions removed, deletions kept). Every change is returned as `changes`; import with changes: "accept" to read the new text.',
  'docx-images-not-imported': 'The document points at pictures by https address and cannot hold the picture itself. Pass storeImage to keep each picture somewhere and return its https address; until then each picture is a "[Image: …]" line.',
  'docx-image-moved-to-block': 'Images are blocks of their own in the document: a picture inside a paragraph is placed between the text before it and the text after it.',
  'docx-numbering-materialized': 'Word numbering the document cannot show (another number format, numbers that continue an earlier list, mixed bullets and numbers, numbered headings) is written into the text, so the numbers read as in Word but no longer renumber when text is added.',
  'docx-numbering-format-approximated': 'The file uses a number format this importer cannot write; decimal digits were used in its place. Check the numbers against the Word file.',
  'docx-heading-level-clamped': 'The document has three heading levels; Word headings deeper than level 3 are imported as level 3.',
  'docx-inline-formatting-flattened': 'Headings, list items and table cells hold plain text: bold, italic, underline, strikethrough, highlight and code are dropped there, and a link stays as "text (address)".',
  'docx-table-content-flattened': 'A table cell holds plain text: paragraphs become lines, a list inside a cell becomes lines starting with its number, a table inside a cell becomes text, a picture becomes "[Image: …]".',
  'docx-merged-cells-flattened': 'The document\'s tables have no merged cells: the text stays in the first cell of the merged area and the others are empty.',
  'docx-table-header-assumed': 'A table always has a header row. The first row of these tables was not marked as a header in Word, and was used as one.',
  'docx-hyperlink-dropped': 'Only http and https links without a user name or password are kept. Other links (mail, files, places inside the document) keep their text without a link.',
  'docx-formatting-dropped': 'The document has no text colour, font size, superscript or subscript, capitals, shading, borders or paragraph alignment. The text is kept without them.',
  'docx-notes-kept-as-text': 'The document has no footnotes or endnotes. Each reference stays in the text as [^n] and the note follows at the end as a paragraph starting with [^n]:, as the Markdown importer does.',
  'docx-header-footer-dropped': 'The document has no page headers or footers; their text is not imported (page numbers and other fields are not text and are not counted).',
  'docx-text-box-flattened': 'Text in a text box is imported as ordinary paragraphs after the paragraph that holds the box; the box and its position are lost.',
  'docx-field-flattened': 'A Word field (a cross reference, a sequence number, a date, a form field) is kept as the text it showed when the file was saved; it no longer updates.',
  'docx-toc-converted': 'A Word table of contents is imported as the document\'s own table of contents block, which is built from the headings and updates itself.',
  'docx-content-dropped': 'This content has no equivalent in the document and was left out: embedded objects, charts, diagrams and drawn shapes, symbols from symbol fonts, East Asian reading aids (ruby text), and content included from another file.',
  'docx-hidden-text-dropped': 'Text Word hides (hidden formatting) was left out, as Word does not show it either. Show it in Word first if it should be imported.',
  'docx-equation-flattened': 'An equation is kept as its text only; the layout of the formula is lost.',
  'docx-page-format-not-imported': 'The document only knows A4 and letter, in portrait. Other paper sizes, landscape pages, columns and section breaks are not imported.',
} as const satisfies Record<string, string>;
export type DocxImportCode = keyof typeof DOCX_IMPORT_LOSSES;

const MESSAGES: Record<DocxImportCode, (count: number, detail: string) => string> = {
  'docx-comments-not-in-document': (count) => `${count} ${count === 1 ? 'comment is' : 'comments are'} not in the document (returned as comments).`,
  'docx-tracked-changes-accepted': (count, detail) => `${count} tracked ${count === 1 ? 'change was' : 'changes were'} accepted (${detail}).`,
  'docx-tracked-changes-rejected': (count, detail) => `${count} tracked ${count === 1 ? 'change was' : 'changes were'} rejected (${detail}).`,
  'docx-images-not-imported': (count, detail) => `${count} ${count === 1 ? 'picture was' : 'pictures were'} not imported (${detail}); ${count === 1 ? 'it is' : 'they are'} a placeholder line.`,
  'docx-image-moved-to-block': (count) => `${count} ${count === 1 ? 'picture' : 'pictures'} inside text ${count === 1 ? 'was' : 'were'} moved into ${count === 1 ? 'a block' : 'blocks'} of ${count === 1 ? 'its' : 'their'} own.`,
  'docx-numbering-materialized': (count, detail) => `${count} numbered ${count === 1 ? 'paragraph was' : 'paragraphs were'} written with the number as text (${detail}).`,
  'docx-numbering-format-approximated': (count, detail) => `${count} ${count === 1 ? 'number uses' : 'numbers use'} a format that was approximated (${detail}).`,
  'docx-heading-level-clamped': (count) => `${count} ${count === 1 ? 'heading is' : 'headings are'} deeper than level 3 and became level 3.`,
  'docx-inline-formatting-flattened': (count, detail) => `Formatting was dropped from ${count} ${count === 1 ? 'place' : 'places'} that hold plain text (${detail}).`,
  'docx-table-content-flattened': (count, detail) => `${count} ${count === 1 ? 'table cell had' : 'table cells had'} content that became plain text (${detail}).`,
  'docx-merged-cells-flattened': (count) => `${count} merged ${count === 1 ? 'cell was' : 'cells were'} split.`,
  'docx-table-header-assumed': (count) => `${count} ${count === 1 ? 'table has' : 'tables have'} no marked header row; the first row is used.`,
  'docx-hyperlink-dropped': (count, detail) => `${count} ${count === 1 ? 'link was' : 'links were'} dropped (${detail}).`,
  'docx-formatting-dropped': (count, detail) => `${count} ${count === 1 ? 'use of formatting' : 'uses of formatting'} the document cannot hold (${detail}).`,
  'docx-notes-kept-as-text': (count) => `${count} ${count === 1 ? 'footnote or endnote was' : 'footnotes and endnotes were'} imported as text.`,
  'docx-header-footer-dropped': (count) => `${count} page ${count === 1 ? 'header or footer has' : 'headers and footers have'} text that was not imported.`,
  'docx-text-box-flattened': (count) => `${count} ${count === 1 ? 'text box was' : 'text boxes were'} imported as paragraphs.`,
  'docx-field-flattened': (count, detail) => `${count} ${count === 1 ? 'field was' : 'fields were'} kept as plain text (${detail}).`,
  'docx-toc-converted': (count) => `${count} table of contents ${count === 1 ? 'field was' : 'fields were'} converted.`,
  'docx-content-dropped': (count, detail) => `${count} ${count === 1 ? 'item was' : 'items were'} left out (${detail}).`,
  'docx-hidden-text-dropped': (count) => `${count} hidden ${count === 1 ? 'run of text was' : 'runs of text were'} left out.`,
  'docx-equation-flattened': (count) => `${count} ${count === 1 ? 'equation was' : 'equations were'} kept as text.`,
  'docx-page-format-not-imported': (count, detail) => `${count} page setting ${count === 1 ? 'was' : 'were'} not imported (${detail}).`,
};

type Entry = { count: number; details: Map<string, number>; refs: Ref[] };

/** Collects what the import could not carry, per code, with how many, which kinds and which blocks, then writes one warning per code in the order they were first seen. */
export class Tally {
  private readonly entries = new Map<DocxImportCode, Entry>();
  add(code: DocxImportCode, detail = '', ref?: Ref | readonly Ref[], count = 1): void {
    const entry = this.entries.get(code) ?? { count: 0, details: new Map<string, number>(), refs: [] };
    entry.count += count;
    if (detail) entry.details.set(detail, (entry.details.get(detail) ?? 0) + count);
    if (ref) for (const one of Array.isArray(ref) ? ref as readonly Ref[] : [ref as Ref]) if (!entry.refs.includes(one) && entry.refs.length < 5_000) entry.refs.push(one);
    this.entries.set(code, entry);
  }
  has(code: DocxImportCode): boolean { return this.entries.has(code); }
  warnings(): FormatWarning[] {
    return [...this.entries].map(([code, entry]): FormatWarning => {
      const blockIds: string[] = [];
      for (const ref of entry.refs) if (ref.blockId !== undefined && blockIds[blockIds.length - 1] !== ref.blockId && !blockIds.includes(ref.blockId)) { blockIds.push(ref.blockId); if (blockIds.length >= WARNING_BLOCKS) break; }
      const detail = [...entry.details].map(([name, count]) => `${name}: ${count}`).join('; ');
      return { code, message: MESSAGES[code](entry.count, detail), hint: DOCX_IMPORT_LOSSES[code], count: entry.count, ...(blockIds.length ? { blockIds } : {}) };
    });
  }
}
