# Formats: exporting and importing documents

A document leaves the editor as Markdown, HTML, plain text or a Word file, and comes back in from Markdown or from a Word file. Every format answers to the same contract, so a host, an HTTP route or an agent can offer "export as …" without knowing the formats, and **a loss is never silent**: each result carries `warnings` that say what the format could not hold and what to do about it.

This page is the reference for the contract in `@supersolutions/super-editor-core` (`formats.ts`, `formats-builtin.ts`) and for the packages `@supersolutions/super-editor-opc` and `@supersolutions/super-editor-docx`. Per package details: [opc](../packages/formats/opc/README.md), [docx](../packages/formats/docx/README.md).

## The contract

```ts
interface Exporter<Options> {            // also SyncExporter, whose export() never waits
  id: string; label: string; mime: string; ext: string;
  capabilities: FormatCapability[];      // what it carries in full, beyond running text
  fidelity: FidelityTable;               // what it cannot carry, per document feature
  export(document: ResearchDocument, options?: Options): ExportResult | Promise<ExportResult>;
}
interface Importer<Options extends ImportBaseOptions> {   // also SyncImporter
  id: string; label: string; mime: string; extensions: string[];
  losses: Record<string, string>;        // warning code -> hint, published before any import
  import(input: string | Uint8Array, options: Options): ImportResult | Promise<ImportResult>;
}
type ExportResult = { ok: true; data: string | Uint8Array; mime; ext; warnings: FormatWarning[] } | { ok: false; issues: EditorIssue[] };
type ImportResult = { ok: true; document: ResearchDocument; warnings: FormatWarning[] } | { ok: false; issues: EditorIssue[] };
```

Rules every format follows (and `tests/formats.test.ts` checks for the built-in ones):

- **Never throws on bad input.** A bad document, unknown or mistyped option, or bytes that are not valid for the format come back as `issues`, each with a `path` and a `hint`. Unknown option names are refused, not ignored.
- **Never silently loses.** Anything the output cannot carry is a warning. The text formats and Word list the same table in `fidelity`, so a host can show the limits before exporting.
- **Never changes the document.** An exporter does not mutate its input. The same document and options give the same output (the DOCX bytes are identical run to run).
- **Text is carried exactly.** Valid Unicode (Chinese, emoji, any script) is written as is. Text that cannot be written in the format (XML control characters in Word) is replaced and **counted in a warning**; invalid UTF-8 on import is refused, not repaired.

### Warnings

```ts
type FormatWarning = { code: string; message: string; hint: string; feature?: DocumentFeature; count?: number; blockIds?: string[]; path?: string };
```

One warning per affected feature, not one per block, so a long document gets a short list of causes. `count` says how many uses there are, `blockIds` lists the first 20 in document order, `path` points at the first use. Match on `code`; `message` and `hint` are for people and agents (the hint is always the same words for the same cause, so one fix covers every instance).

| Code | Raised by | Meaning |
| --- | --- | --- |
| `feature-degraded` | every exporter, from its fidelity table | The feature is present in another form (a chart as its data table). |
| `feature-dropped` | every exporter, from its fidelity table | The feature is not in the output at all. |
| `chart-rows-omitted` | Markdown, HTML, text and Word exporters | A chart's data table was cut to `chartRows` rows. |
| `invalid-xml-characters` | Word exporter | Control characters Word files cannot hold were replaced by U+FFFD; `count` says how many. |
| `image-not-embedded` | Word exporter, only when `resolveImage` is given | Images that stayed a link: the resolver returned nothing or failed, the bytes are not a PNG, JPEG or GIF (or unreadable), or a limit was reached. `count`, `blockIds` and a message that names the reasons. Replaces the general `feature-degraded` warning for `image`. |
| `markdown-html-kept-as-text` | Markdown importer | A line that starts with an HTML tag or comment is kept as literal text. |
| `markdown-setext-heading-kept-as-text` | Markdown importer | A heading underlined with `===` or `---` is not read as a heading. |
| `markdown-heading-level-clamped` | Markdown importer | Headings deeper than level 3 become level 3. |
| `markdown-footnotes-kept-as-text` | Markdown importer | Footnotes stay as text; no citation is invented. |
| `markdown-inline-formatting-flattened` | Markdown importer | Bold, italic, code and links inside list items and table cells become plain text (link targets stay in parentheses). |
| `markdown-image-kept-as-text` | Markdown importer | Only `https` images are imported. |
| `docx-comments-not-in-document` | Word importer | The document has no comments. They are returned beside it as `comments`, each with the block it starts in. |
| `docx-tracked-changes-accepted` | Word importer | The text is as it reads with every change accepted; `changes` lists them (`changes: "reject"` reads the old text). |
| `docx-tracked-changes-rejected` | Word importer | The text is as it read before any change (`changes: "reject"`); `changes` lists them. |
| `docx-images-not-imported` | Word importer | A picture could not be kept: no `storeImage`, it returned nothing or something that is not an https address, it threw, or the picture is not a PNG, JPEG or GIF. Each is a "[Image: …]" line. |
| `docx-image-moved-to-block` | Word importer | A picture inside a paragraph is placed between the text before it and the text after it. |
| `docx-numbering-materialized` | Word importer | Word numbering the document cannot show is written into the text (number formats, continued numbers, mixed bullets and numbers, numbered headings). |
| `docx-numbering-format-approximated` | Word importer | A number format the importer cannot write was replaced by decimal digits. |
| `docx-heading-level-clamped` | Word importer | Headings deeper than level 3 become level 3. |
| `docx-inline-formatting-flattened` | Word importer | Bold, italic, underline, strike, highlight and code inside headings, list items and table cells are dropped. |
| `docx-table-content-flattened` | Word importer | A table cell holds plain text: paragraphs, lists, nested tables and pictures in a cell become text. |
| `docx-merged-cells-flattened` | Word importer | A merged cell is split; its text stays in the first cell. |
| `docx-table-header-assumed` | Word importer | The first row of a table that Word did not mark as a header was used as one. |
| `docx-hyperlink-dropped` | Word importer | Only http and https links without credentials are kept; other links keep their text. |
| `docx-formatting-dropped` | Word importer | Text colour, font size, superscript and subscript, capitals, shading, borders and paragraph alignment are not in the document. |
| `docx-notes-kept-as-text` | Word importer | Footnotes and endnotes stay as `[^n]` in the text with the note at the end, as the Markdown importer does. |
| `docx-header-footer-dropped` | Word importer | Page headers and footers with text are not imported. |
| `docx-text-box-flattened` | Word importer | Text in a text box becomes ordinary paragraphs after the paragraph that holds the box. |
| `docx-field-flattened` | Word importer | A Word field (cross reference, date, form field, …) is kept as the text it showed when saved. |
| `docx-toc-converted` | Word importer | A Word table of contents became the document's own table of contents block. |
| `docx-content-dropped` | Word importer | Embedded objects, charts, diagrams, drawn shapes, symbols from symbol fonts, ruby text and included files have no equivalent and were left out. |
| `docx-hidden-text-dropped` | Word importer | Text Word hides was left out. |
| `docx-equation-flattened` | Word importer | An equation is kept as its text only. |
| `docx-page-format-not-imported` | Word importer | Paper sizes other than A4 and letter, landscape pages, columns and section breaks. |
| `redline-block-replaced` | Word redline | A changed table, list, chart or other non-text block is shown as the old block deleted and the new one inserted. |
| `redline-move-not-tracked` | Word redline | A moved block is shown at its new position without a tracked change. |
| `redline-format-not-tracked` | Word redline | A change of page size, font, font size or line height is not shown. |
| `redline-no-changes` | Word redline | The two documents are the same; the file has no tracked changes. |

### Features and fidelity

`scanFeatures(document)` lists which of these a document uses; `lossWarnings(document, table)` turns a table into warnings.

`underline`, `highlight`, `strike`, `inline-code`, `hyperlink`, `citations`, `toggle`, `todo-list`, `nested-list`, `table-alignment`, `table-header-column`, `chart`, `card`, `embed`, `image`, `callout`, `metrics`, `timestamp`, `toc`, `page-break`, `page-format`.

Plain paragraphs, headings, sections, lists, tables, code and quotes are not listed because every format has them. A feature missing from a format's table is carried in full.

| Feature | Markdown | HTML | Plain text | Word (.docx) |
| --- | --- | --- | --- | --- |
| `underline`, `highlight` | dropped | carried | dropped | carried (highlight as shading) |
| `strike`, `inline-code` | carried | carried | dropped | carried |
| `hyperlink` | carried | carried | dropped (text only) | carried |
| `toggle` | degraded (bold title, content below) | carried | degraded (title line) | degraded (bold title, content below) |
| `todo-list` | carried | carried | carried | degraded (☐ and ☑ characters) |
| `table-alignment` | carried | carried | dropped | carried |
| `table-header-column` | dropped | carried | dropped | carried |
| `chart` | degraded (data table) | degraded (table in a figure) | degraded (data listing) | degraded (title and data table) |
| `card` | degraded (alt text) | degraded (alt text in a figure) | degraded (alt text) | degraded (title and alt text) |
| `embed` | degraded (link) | degraded (link) | degraded (title and URL) | degraded (link) |
| `image` | carried | carried | degraded (`[Image: alt]`) | degraded (`[Image: alt]` and a link; a picture is embedded only when the host passes `resolveImage`) |
| `callout` | degraded (GitHub alert) | carried | degraded (tone and title) | carried |
| `metrics` | degraded (table) | carried | degraded (one line each) | degraded (table) |
| `timestamp` | degraded (`label: time`) | carried | carried | degraded (`label: time`) |
| `toc` | degraded (fixed outline list) | carried | degraded (indented list) | degraded (fixed list of links, no page numbers) |
| `page-break` | carried | carried | degraded (a rule) | carried |
| `page-format` | dropped | dropped | dropped | carried (paper size; fonts by option) |

The tables themselves (`MARKDOWN_FIDELITY`, `HTML_FIDELITY`, `TEXT_FIDELITY`, `DOCX_FIDELITY`) are the source of truth and each has a test that compares it with what the output really contains. If this page and a table differ, the table wins; report the page.

## Pictures: `resolveImage`

```ts
const result = await exportDocx(document, {
  resolveImage: async ({ url, alt, blockId }) => await myCache.get(url),   // PNG, JPEG or GIF bytes, or null to leave a link
});
```

The package **never fetches** an address: it comes from the document, and an agent can edit the document, so a resolver that fetches over the network is a server-side request forgery risk. The host decides: allow only trusted hosts, refuse private and loopback addresses, cap size and time, send no credentials. Each distinct address is asked for once, in document order, four at a time; the result does not depend on how fast the answers come back (same document and options, same bytes). A resolver that returns nothing, throws or rejects leaves that image a link and is never thrown out of the export; what it threw is not copied into the report. The bytes are checked by their header (type and pixel size, nothing is decoded) and limited: 500 pictures, 10 MB each, 64 MB in all, 30,000 pixels a side (`IMAGE_LIMITS`). A picture wider than the text is scaled down, never up, and keeps its alt text. Every image that stayed a link is reported in one `image-not-embedded` warning with the reasons and the block ids. A redline (`exportDocxRedline`, `exportProposalDocx`) refuses the option with a hint rather than ignoring it.

A function cannot travel as JSON, so over HTTP, MCP and the CLI the host sets it once by registering a configured exporter: `registry.addExporter({ ...docxExporter, export: (doc, options) => exportDocx(doc, { ...options, resolveImage }) })`.

## Formats over HTTP, MCP and the CLI

`formatActions(registry)` returns two actions, `list_formats` (each format's MIME type, extension and what it carries or loses) and `export_document` (the document, or one block with its descendants, text as text and binary as base64 with the warnings). A transport serves them only when given the list, so the shared `AGENT_ACTIONS` and the Go and Python conformance are unchanged:

```ts
const actions = [...AGENT_ACTIONS, ...formatActions(registry)];
createHttpHandler(service, { actions });                 // GET /actions, POST /actions/export_document, and the OpenAPI document
createMcpDispatcher(service, { actions });               // tools list_formats and export_document (also createMcpStdioServer)
await runCli(process.argv.slice(2), io, { actions });    // tools, call <file> export_document --input '{"format":"docx"}'
```

Both are read-only (a read-only server serves them), return the usual `{ ok: false, issues, currentRevision }` with a hint for every refusal (unknown format, unknown option, unknown block), and one call returns at most 8 MB (`FORMAT_EXPORT_BYTES`); export a section with `blockId` for more. A wrong list (a duplicate name, a name an MCP core tool already uses, an action without `run`) throws when the transport is created. The Go and Python servers do not serve these actions: exporters exist only in TypeScript.

## The registry

```ts
const formats = createFormatRegistry();
formats.addExporter(markdownExporter); formats.addExporter(htmlExporter); formats.addExporter(textFormatExporter);
formats.addExporter(docxExporter); formats.addImporter(markdownImporter); formats.addImporter(docxImporter);

formats.exporters();                                   // id, label, mime, ext, capabilities, fidelity
const out = await formats.export('docx', document, { footer: '{page} / {pages}' });
formats.importerForFile('report.MD');                  // the Markdown importer
formats.importerForFile('contract.DOCX');              // the Word importer (docx, docm, dotx, dotm)
```

Ids: exporters `markdown`, `html`, `text` (all in core) and `docx` (the Word package); importers `markdown` (core) and `docx` (the Word package).

Registration is explicit: nothing is registered for you, because a host decides which formats it offers and an optional package (Word) must not be pulled in by core. Duplicate ids throw. `export` validates the document first, always resolves, and turns an unknown id (with the list of registered ids in the hint) or an implementation that throws into `issues`. A format id is lowercase letters, digits and hyphens.

## Packages

```text
core  <-  docx  ->  opc          (arrows point at the dependency; core and opc import nothing from this repository)
```

| Package | Responsibility | Depends on |
| --- | --- | --- |
| `@supersolutions/super-editor-core` | The contract above, the registry, and Markdown, HTML and plain-text export and Markdown import | nothing |
| `@supersolutions/super-editor-opc` | Zip and Office Open XML package reading and writing (parts, content types, relationships), and a hardened XML reader | nothing |
| `@supersolutions/super-editor-docx` | The Word exporter and importer | core, opc |

**Why Markdown, HTML and text stay in core.** The Go and Python ports reproduce their renderings and test them against `conformance/render.v1.json`; moving them out would split that one conformance contract across packages. They need nothing core does not already have. Word is different: it needs a package writer and has its own release cadence, so it is its own pair of packages, and **opc has no Super Editor dependency** so anything else that reads or writes an OOXML package (xlsx, pptx) can use it without Word code.

**Why opc is not the docx package.** It is a different responsibility with a different audience and heavy code (CRC, DEFLATE through `CompressionStream`, a hardened reader). It uses only web-standard APIs (`CompressionStream`, `TextEncoder`), so it runs unchanged in browsers and Node 22+.

Planned, not built: PDF export, and a patch mode that applies the editor's changes to a Word file someone else edited (the redline above makes a new file from two versions; it does not patch one). Each would be another package with the same contract.

## Word import: `importDocx`

```ts
import { docxImporter, importDocx } from '@supersolutions/super-editor-docx';

const result = await importDocx(bytes, { id: 'contract-1', storeImage: picture => upload(picture) });   // bytes: Uint8Array of a .docx
if (result.ok) { result.document; result.warnings; result.comments; result.changes; }
else result.issues;
formats.addImporter(docxImporter);                                                                      // or through the registry: formats.import('docx', bytes, { id })
```

`importDocx` is an `Importer` whose result also carries the two things a Word file has and the document does not: `comments` (author, initials, date, text, the commented text as `quote`, `replyTo` and `resolved` from `commentsExtended`, and the `blockId` it starts in; a comment inside a table or list points at that table or list) and `changes` (every tracked insertion, deletion, move and formatting change, with author, date, text and the block it landed in). Options: `id` (required), `title`, `now`, `idPrefix` (block ids are `<idPrefix>-1`, …; default `docx`), `changes` (`"accept"`, the default, or `"reject"`) and `storeImage`.

- **Reads.** Word and Strict OOXML (`.docx`, `.docm`, `.dotx`, `.dotm`): paragraphs, runs (bold, italic, underline, strike, highlight, a monospace font as code), the built-in heading, Title, Quote, caption and code styles by their English style names (so a Chinese Word that names the style 標題 1 still works), outline levels, lists and automatic numbering, tables (header row, alignment, merged cells), hyperlinks and `HYPERLINK` fields, tracked changes, comments, footnotes, endnotes, text boxes, fields, tables of contents, pictures, page size.
- **Numbering is emulated, not copied.** Word numbers are computed (shared counters per list definition, level restarts, start overrides, decimal, letters, Roman numerals, circled digits, Chinese counting such as 第一條, （一） and 一、, legal style 1.1). A list the editor can show with its own counters (bullets, or "1." that starts at 1) stays a list. Anything else is **written into the text** so it reads as in Word, and counted in `docx-numbering-materialized`.
- **Pictures.** The package never fetches or uploads anything. `storeImage(picture)` receives the bytes (PNG, JPEG or GIF), size, alt text and the id of the block that will show it, and returns an https address (or nothing). Without it each picture is a `[Image: alt]` line and a warning says so. A picture linked from an https address becomes an image block directly.
- **Tracked changes** are applied one way for the whole file and reported: `changes: "accept"` gives the text as it reads with every change accepted, `"reject"` as it read before. `changes` lists all of them either way.
- **Bad data errors visibly.** A string, a non-zip, an old `.doc` (with a hint to save as `.docx`), an Excel or PowerPoint file, a package without a main document, a DOCTYPE or entity in any XML part, malformed XML, a relationship that leaves the package, and a zip bomb are refused as `issues`, each with a hint, never thrown. A document over a model limit (5,000 blocks, text length, table size) is refused with the model's own issue.
- **Hardened reader.** `@supersolutions/super-editor-opc` gained `parseXml` and `openPackage`: no DTD or entity expansion (the XML parser refuses a DOCTYPE), no recursion (a document nested 5,000 deep is a limit error, not a stack overflow), limits on depth, elements and attributes, UTF-8 and UTF-16 with a byte order mark only, and every error with a line and column.

## Tracked changes (Word redline)

A redline is not an `Exporter`: it needs two documents, so it lives in the Word package as two functions and is not in the registry.

```ts
import { exportDocxRedline, exportProposalDocx } from '@supersolutions/super-editor-docx';

// from an agent's proposed transaction, reviewed against the document as it is now (nothing is applied)
const out = await exportProposalDocx(document, transaction, { changeAuthor: 'research-agent' });
// or from any two versions of the same document
const diff = await exportDocxRedline({ before, after, actor });
```

- New blocks are inserted changes; removed blocks are deleted changes; a new title and new, changed or removed sources are marked.
- Paragraphs, headings, sections, quotes, callouts and toggles are compared **word by word** (each CJK character is its own unit), keeping bold, links and citation markers. Anything else that changed (a table, a list, a chart, ...) is the old block deleted and the new one inserted, with `redline-block-replaced`.
- **Accepting every change gives the new document and rejecting every change gives the old one.** The tests prove it by resolving the XML both ways and comparing with a plain export of each version. Source numbers follow the new document, so a rejected file can show different numbers than the old one when sources were added or removed.
- A stale or invalid proposal is refused with the review's issues. The author defaults to the proposal's actor and the date to the time of the review (or `now()`), so the same input gives the same bytes. `trackChanges` (default true) asks Word to keep tracking later edits.
- Not tracked, and said so in a warning: moves, page-format changes. Formatting-only changes (for example a word made bold) are shown as that word deleted and inserted, not as a formatting change.

## Adding a format

1. Write an `Exporter` or `Importer` in its own package; depend on core for the types and helpers only.
2. Put every loss in a `FidelityTable` and call `lossWarnings(document, table)`, plus `chartRowsWarning` if charts are written as tables. For raised-at-runtime situations use your own code with a stable hint, and list importer codes in `losses`.
3. Check options with `unknownOptionIssues` or your own validator and return issues with a `path` and a `hint`. Check the document with `checkDocument`. Do not throw.
4. Test: the output opens in an **independent** reader, the fidelity table matches the output, text round-trips exactly, bad input is refused with every problem at once, and a large document stays fast.
5. Add the format to the tables on this page; `tests/docs.test.ts` fails if an exporter, importer, feature or warning code is missing here.

## Evidence and limits

What the tests check (see `tests/formats.test.ts`, `tests/opc.test.ts`, `tests/opc-read.test.ts`, `tests/docx.test.ts`, `tests/docx-import.test.ts`):

- **Markdown round trip.** A document that uses only what Markdown carries exports with no warnings and comes back identical on a second pass. For a document that uses more, what the export warned about is exactly what the second pass no longer has.
- **Word files.** Every part is well-formed XML, every part has a content type and every relationship target exists. Child element order follows Word's schema for paragraph, run, table, cell, section, style, numbering and settings properties. The file opens in **python-docx** and in **LibreOffice** (text, structure and Chinese text read back correctly; a page render was inspected). Archives written here open with `unzip` and archives from another writer are read here.
- **Safety.** The zip reader enforces entry count, per-entry and total size, CRC, path safety and a zip-bomb limit; the writer refuses what it cannot write correctly (ZIP64, unsafe names).

- **Word import.** Fixtures written by an independent writer (python-docx, script in `scripts/make-docx-fixtures.py`: a Taiwan lease and a court judgment in Chinese, with 第一條 numbering, a table with a merged cell, a link, a comment, characters outside the BMP and Bopomofo) and a file saved again by LibreOffice import with their text exact; the editor's own export imports back to the same blocks and an empty warning list for what Word can carry; hand-built files cover tracked changes both ways, comments with replies, notes, fields, text boxes, pictures (stored, refused, thrown, unsupported), numbering corner cases and hostile files. Every warning code returned must be declared in `losses` and carry its hint.

What is **not** verified, plainly:

- **Word import was not tried on files from Microsoft Word itself.** The fixtures come from python-docx, LibreOffice and this repository's exporter. Open a few real Word files (with your own styles, numbering and tracked changes) before relying on it, and read the warnings. Style meaning is taken from the built-in English style names and from the formatting that is actually there; a custom style that only looks like a heading is not a heading unless it has an outline level.
- **Word import returns one version.** The document model has no comments, revisions, footnotes, text colour, alignment or merged cells, so those come back beside the document or as warnings, as described above; round trips lose what the model cannot hold (a table of contents re-imports as paragraphs, code language is not written to Word, sections become headings).

- **Microsoft Word itself was not available.** LibreOffice and python-docx are good evidence that the file is valid, but neither proves that Word shows it as intended or does not offer to "repair" it. Open an export in Word before relying on it.
- **Tracked changes are a comparison, not a stored history.** `exportDocxRedline` and `exportProposalDocx` write them from two documents or from a reviewed proposal (see below); the editor's document itself has no revision history to write, and **comments do not exist in the document model**, so none are written. How Word shows the changes was checked in LibreOffice only, and Microsoft Word was not available.
- **Pictures are embedded only from bytes the host provides.** `image` becomes alt text and a link unless `resolveImage` is given (below); a chart is always its data table. Only PNG, JPEG and GIF are embedded, SVG never. Not checked: how Word itself draws the pictures (python-docx finds them with their alt text and LibreOffice draws them), animated GIFs, CMYK or progressive JPEGs, and images inside a redline (not embedded there).
- **The chat plugin does not offer these formats.** HTTP, MCP and the CLI do, through an opt-in action list (below); the chat plugin is a different surface and was not changed.
- Fonts are named, not embedded: a reader without the named font substitutes one.
