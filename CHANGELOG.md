# Changelog

All notable changes to the fourteen `@supersolutions/super-editor-*` packages (released together, same version). The document format stays `schemaVersion: 1`.

## 0.17.0

### Changed

- The chat plugin pins `@supersolutions/super-protocol` 0.8.0.
- Install lines, a first snippet and `llms.txt` in the packages' docs.

### Fixed

- The React "updated" time no longer breaks server-side hydration.
- Every published manifest declares the Node version it needs.

## 0.16.0

### Added

- **Vue, Svelte and Solid packages** (`-vue`, `-svelte`, `-solid`): `ReportEditor`, `ReportView`, the panels and `useEditor`, without React.
- **The interactive editor without a framework** (`-ui`): `mountReportEditor`, `mountReportView` and `mount…` panels (outline, find and replace, status bar, save indicator, history, proposal review, document header, toasts, empty states, citation), plus `…Component` adapters for framework wrappers. Very long documents are not virtualized here.
- `renderBlockActions` on the DOM view.

### Changed

- **`<super-editor mode="edit">` is now the interactive editor.** `editor="basic"` keeps the previous textarea editor. A changed setting is applied in place. New properties `options` and `interactive`. The one-time console warning is gone (`warn` is accepted and ignored).
- `zhTW`, the interaction labels and the panel helpers now live in `-ui`; `-react` re-exports them under the same names.

### Fixed

- The shortcut dialog, link and address popovers and the chart editor keep their focus (so `Esc` works) when blocks are selected, in React too.
- `ProposalReview` (React): Accept did not apply the proposal when no `onResult` was given.

## 0.15.1

### Changed

- `@supersolutions/super-editor-chat-plugin` depends on `@supersolutions/super-protocol` 0.6.0 (it was 0.4.2), the version Super Chat 0.11.0 uses, so a project with the plugin and Super Chat installs one copy of the protocol. No editor behaviour changes.

## 0.15.0

### Added

- **Traditional Chinese (Taiwan) preset** (`-ui`, `-react`): `zhTW`. `<ReportEditor {...zhTW.editor} />` translates the editor, slash menu, notices, shortcut help and the placeholder words of new blocks; `zhTW` in `-ui` has the labels for annotations, suggestions and fields.
- **`createSidecarSync`** (`-core`): keeps an annotation or field box and a host's store in step (debounce, serialized saves, poll and refresh when the page is visible again, refusal and gone handling).
- `InteractionLabels` gains `codeLanguagePlaceholder`, `chartKindName`, `fontName` and `pageName`, so the last hard-coded strings can be translated. `tableAddColumn` takes an optional heading function, and `SlashContext` an optional `t`.

### Fixed

- "Copy link to block" in the block menu, and the address field names of the image and chart dialogs, now go through `messages`.

## 0.14.0

### Added

- `diffBlock(before, after)` and `classifyChanges(a, b)` in core: tell a change of format (marks, a heading level, a list style, alignment, a callout tone, the block's type, chart appearance) from a change of substance (words, links, citations, a ticked to-do, table shape, chart values). Word-level, Chinese, Japanese and Korean characters count as words, white space and run splits are ignored (exact in code blocks). `diffDocuments` and its output are unchanged. The docx redline keeps its own word comparison.

## 0.13.1

### Added

- **`@supersolutions/super-editor-react-native`**: a native report reader and a guarded editor for iOS and Android. It depends only on `@supersolutions/super-editor-core`, with `react` and `react-native` as peers, and is GPL-3.0-or-later like the other UI bindings. No behaviour of the other ten packages changes; they move to 0.13.1 with it.

## 0.13.0

### Added

- **Fields: blanks to fill in, linked** (`-core`, `-ui`, `-react`, `-chat-plugin`). A person can fill a contract's blanks (`定作人：___`, `[Client name]`, `【待填：金額】`) in the document, and blanks that stand for the same party, company or amount are **linked**: fill one, the others follow in the same revision. A person or an agent can unlink one so it differs, and link it back. Fields live in a sidecar `FieldBox`, not in the document, so `schemaVersion: 1` and every exporter are unchanged; filling writes the value into the text (one undoable revision), so every export carries it and an unfilled blank is exported as the blank. Core adds `createFieldBox`, `scanBlanks`, `locateFields` and six transport actions (`find_blanks`, `list_fields`, `define_fields`, `fill_fields`, `link_fields`, `delete_fields`) with descriptions that tell a model when to use them. The UI adds `attachFields` (click a blank to fill it, a switch for linked blanks, a keyboard list), React adds the `fields` prop on `ReportView`, `<Fields>` and `useFields`, and the chat plugin adds the `editor_*` field tools, a `fields` option and `plugin.fields`. See [docs/FIELDS.md](docs/FIELDS.md).

### Fixed

- **`scanBlanks` names a blank by the words before its colon, not by a bracket that opens before them.** `甲方（定作人：___）` used to be named `甲方（定作人`; it is now `定作人`.

## 0.12.0

### Added

- **Suggested changes, shown as tracked changes** (`-core`, `-ui`, `-react`). A host gives `{ id, quote, replacement }` and the document shows it the way Word shows a tracked change: the words that go struck through, the words that come highlighted right after them, a ✓ and a ✗ beside the change. Core adds `previewSuggestions` (pure: a marked copy of the document and where each change is; one it cannot place comes back with a reason, never guessed), the UI adds `attachSuggestions` (the buttons and the paint, over the page, never in the document or an export), and React adds the `suggestions` prop on `ReportView` and `<Suggestions>`. Accepting and rejecting are the host's callbacks. See [docs/SUGGESTIONS.md](docs/SUGGESTIONS.md).

## 0.11.0

### Added

- **`box.merge(records, { prune? })`** (`@supersolutions/super-editor-core`). An annotation box can now take in records that changed somewhere else: a host that keeps annotations on a server loads them into the live box without replacing it, so an open draft or thread survives. A record the box lacks is added, one it has is replaced when the incoming `updatedAt` is later (the box's own `queued` and `sentAt` stay), a malformed record is skipped, `prune: true` removes what the incoming list does not have, and it fires one change event. Returns `{ added, updated, removed }`.

## 0.10.0

### Added

- **Annotations: comments pinned on a document** (`-core`, `-ui`, `-react`, `-chat-plugin`). An agent can comment on a passage or block like a margin comment, and a person can select words (or click a block in comment mode) to mark a place. Annotations live in a sidecar `AnnotationBox`, not in the document, so no export (Word, PDF, Markdown, HTML, JSON) carries them and `schemaVersion: 1` is unchanged. Core adds `createAnnotationBox`, `locateAnnotation` (each place reports `ok`, `moved`, `edited` or `orphaned` after edits) and five transport actions (`add_annotation`, `list_annotations`, `reply_annotation`, `resolve_annotation`, `delete_annotation`); an agent can reply but cannot resolve a person's comment. The UI adds `attachAnnotations` (selection bubble, comment mode, highlights, pins, thread, dock), React adds the `annotations` prop on `ReportView` and `ReportEditor`, `<Annotations>` and `useAnnotations`, and the chat plugin adds the `editor_*_annotation` tools, an `annotations` option and `plugin.annotations`, which turns a person's pending comments into one Super Chat attachment chip ("1 annotation") for the next message. See [docs/ANNOTATIONS.md](docs/ANNOTATIONS.md).

### Fixed

- **The chat card checks an inline document** (`@supersolutions/super-editor-chat-plugin`). `visualize` told a model `ok: true` for a card whose document was not valid (a block with a wrong property, a missing field) while the reader saw "Required property is missing." in place of the document. The card kind now runs `validateDocument` and answers `ok: false` with each issue's path, message and hint (the first five), so the model corrects the document in the same turn.

- **`super-editor new` on a file that exists says so** (`@supersolutions/super-editor-cli`). It refused correctly but printed `EEXIST: file already exists, link '.report.json.<uuid>.tmp' -> 'report.json'`; it now says the file exists and nothing was written (exit code 1 as before).

- **The block editor keeps keyboard focus** (`@supersolutions/super-editor-ui`, `mountEditor`). Choosing "Edit paragraph" redrew the surface and left focus on the page body, so typing went nowhere until the textarea was clicked; any later change to the document (an agent writing elsewhere) also redrew it and dropped the focus and the caret. The draft now takes focus when it opens, the focused control and its caret are found again after every redraw, and saving or discarding returns to the block's edit button.

## 0.9.1

- **The chat plugin depends on `@supersolutions/super-protocol` 0.4.2** (it was 0.3.0), the version Super Chat 0.5.1 uses, so a project with the plugin and Super Chat installs one copy of the protocol. The release check and the contract in `scripts/` name the new version.

### Fixed

- **The CLI's own examples name blocks that exist** (`@supersolutions/super-editor-cli`). The README and `super-editor help` showed `update-text report.json aapl-q3-summary-thesis@1`, `--after aapl-q3-summary` and `--parent aapl-q3-performance`, but `new --id aapl-q3 --template equity` names its blocks `equity-summary-thesis`, `equity-summary` and `equity-performance` (the `--id` names the document, not the blocks), so the first command after `new` failed with "does not exist". The examples now use the real ids, and a test checks every block they name against the document `new` creates.

- **A file dropped on the document no longer replaces the page** (`@supersolutions/super-editor-ui`). Dropping an image went through the upload, but dropping anything else (a PDF, a spreadsheet, an image on a read-only document) was left to the browser, which opened the file in place of the editor and lost any unsaved edit. The drop is now always cancelled, and a file that is not an image gets the notice "Only images can be dropped here."

- **The `<super-editor>` element can be used from TypeScript without casts** (`@supersolutions/super-editor-element`). The README example `document.querySelector('super-editor')!.load(doc)` failed to compile, because the browser typings knew nothing about the tag, and `addEventListener('change', e => e.detail…)` failed because a `change` or `error` event is typed as a plain `Event`. The default tag now types as `SuperEditorElement`, and its `change` and `error` listeners get the typed `detail`.

- **Three more patterns that took time growing with the square of the input are gone** (`@supersolutions/super-editor-core`, `-ui`, `-react`). A Markdown paragraph line with a long run of spaces in the middle took 36 seconds at 200,000 characters (the check for a line ending in two spaces); pasted HTML such as a long run of `<a<a<a` took about a minute at the 1 MB limit before it was refused; and the document title field and the chart colour reader had the same shape. Each is now one pass and gives the same answers.

- **One line of spaces no longer ties up Markdown import or export for minutes** (`@supersolutions/super-editor-core`). The table delimiter row patterns took time that grew with the square of the line length: a line of 80,000 spaces took six seconds to read, 100,000 took over a minute to write, and a 2 MB upload made of one line would have run for the better part of an hour. They now take a few milliseconds and match exactly the same lines. The Go and Python ports already did.

- **A Word file with more blocks than one document holds is refused in plain words** (`@supersolutions/super-editor-docx`). A file with 5,001 paragraphs came back as `Expected an array with at most 5000 entries` at `document.blocks`, and a much larger one as `at most 256 entries` at `transaction.operations`. It now says `The Word file has 6000 blocks (paragraphs, list items, tables, images), and one document holds at most 5000`, before any picture is stored.

- **A "!" before a link no longer turns the link into an image on a Markdown round trip** (`@supersolutions/super-editor-core`, and the Go and Python ports). `wow!` followed by a link was written with the "!" right against the link's opening bracket, which reads back as image syntax and drops the "!". The "!" is now escaped.

- **An italic run directly before a bold run is no longer merged into it on a Markdown round trip** (`@supersolutions/super-editor-core`, and the Go and Python ports). `*a***b**` reads back as one italic run holding "a**b". The italic run is now written with underscores when nothing letter-like comes before it, which the reader keeps apart; an italic run that starts in the middle of a word still uses asterisks.

- **A code run of only whitespace survives a Markdown export** (`@supersolutions/super-editor-core`, and the Go and Python ports). The whitespace was moved outside the backticks and an empty ```` `` ```` was left behind, so `` ` ` `` came back as the text " ``". The whitespace now stays inside the code span; a run of only line breaks writes just the breaks. Found by round-tripping 20,000 random Markdown inputs.

- **`toHTML` is inert for a document that was never validated** (`@supersolutions/super-editor-core`). The heading level, a run's highlight, a callout or metric tone, an image width and a table column's alignment were written into the markup as they came, so a hand-built or unchecked JSON document could break out of the attribute (`"><img onerror=…>`). Found by feeding `toHTML` a snapshot with hostile enum fields. Each is escaped now and a heading level outside 1–6 falls back to `h2`. Validated documents render exactly as before.

- **Pasting deeply nested HTML no longer freezes the page** (`@supersolutions/super-editor-ui`). Found by pasting hostile markup in Chromium. (1) Nested lists cost about 2 ms per level because every list item copied itself and all the lists under it: 1,000 levels took 1.9 s, 4,000 levels 8.3 s, a 400 KB paste of `<ul><li>` repeated a minute or more. The item's text and checkbox are read in place now (1,000 levels: 33 ms). (2) The browser's own `DOMParser` is quadratic on markup nested past its 512-level cap (40,000 nested `div` took 8.6 s, and 150,000 fit inside the 1,000,000-character limit), so markup that opens elements more than 1,000 deep is left unparsed: the plain text is pasted and the new `html-too-deep` warning says so, as `html-too-large` does. Elements that end themselves (`p`, `li`, `td`, `tr`) are not counted, so loose real-world markup is not mistaken for it.

- **A chart colour named like an `Object.prototype` member (`constructor`, `__proto__`) is not a colour** (`@supersolutions/super-editor-ui`). `parseColor` looked keywords up with `in`, so `constructor` returned a function as a colour. It uses own keys now, like the draft layer's conflict table.

- **A block whose id is `constructor`, `toString` or another `Object.prototype` name can be edited again** (`@supersolutions/super-editor-ui`, `@supersolutions/super-editor-docx`). The draft layer looked a block up in its conflicts object by plain key, so such a block counted as in conflict and refused to start an edit; the DOCX import's style-name and highlight tables did the same with a style named `constructor`. Lookups are by own key now.

- **A line of mostly whitespace can no longer stall the TypeScript and Python servers.** Three patterns in the Markdown import and export backtracked on a long run of whitespace, and a request body may be 1 MB: the first line of `import_markdown` with `setTitle` (`^\s*#\s+(.+?)\s*#*\s*$`, cubic: 2,000 spaces took 6 seconds, 4,000 a minute), the heading rule of the importer (`## a` followed by 20,000 spaces took 2 seconds; quadratic), and the collapse of line breaks in a heading or section title and in a report line (`\s*\n\s*`, quadratic). `runsToMarkdown` (export) had the same quadratic trim of a text run's trailing whitespace. Each is now one pass over the line, and `tests/regex-backtracking.test.ts` and `backends/python/tests/test_title_linear.py` hold them to the answers of the regexes they replaced over about a million short strings. The Go server was not affected (its regular expressions run in linear time). A heading line longer than 2,000 characters that holds a bare `\r`, `\u2028` or `\u2029` is no longer read as a title or heading.

- **The Python server (`python -m super_editor.server`) closes a connection whose client stops sending.** It had no read timeout, so a client that sent half a header or half a chunked body held a connection and its thread for ever, and enough of them used up the process. It now closes such a connection after 30 s of silence (the Go server already did). Found by sending half a request to the TypeScript, Go and Python servers.

- **The Python server (`python -m super_editor.server`) answers a request with `Transfer-Encoding: chunked`.** The `wsgiref` server it runs on hands the raw socket to the application, so the handler waited for an end of the body that only came when the client gave up: the request hung (and held a thread) while the Go and TypeScript servers answered. The runner now reads the chunked body itself, up to the request limit plus one byte (so an oversized one is a 413, as with a Content-Length), and presents it with a Content-Length. A WSGI server of your own (gunicorn, uWSGI) was never affected: it decodes chunked bodies before the application runs. `tests/test_server_chunked.py`.

Found by sending the same 54 hostile requests (odd methods, paths and encodings, bad JSON, 1 MiB boundary, wrong content types, prototype-named actions) to the TypeScript, Go and Python servers: apart from this hang they agree on status and error code. Accepted: Python's standard library turns `//document` into `/document`; and an empty POST body is `A request body is required.` in Python where TypeScript and Go say `The request body is not valid JSON.` (both 400, code `validation`).

## 0.9.0

A minor release: new exports only; nothing existing changes. Document format unchanged (`schemaVersion: 1`).

### Word import

- **`importDocx(bytes, options)` and `docxImporter` in `-docx`.** Reads `.docx`, `.docm`, `.dotx` and `.dotm` as a new document: headings (by style, built-in English names, or outline level), paragraphs and runs, lists with Word's own numbering computed (Chinese counting 第一條 / （一） / 一、, letters, Roman, circled digits, legal style, start overrides and continued lists), tables (header row, alignment, merged cells), hyperlinks and link fields, footnotes and endnotes, text boxes, fields, tables of contents, quotes, code, callouts and dividers as the exporter writes them, pictures, and A4 or letter pages. Comments (with replies and resolution) and tracked changes come back beside the document as `comments` and `changes`; `changes: "accept"` (default) or `"reject"` chooses which text the document holds.
- **Nothing is dropped without a warning.** Twenty-three `docx-…` warning codes (`DOCX_IMPORT_LOSSES`) cover what the document cannot hold, each with a hint, a count and the first block ids. Bad data is an issue, never a throw: not a zip, an old `.doc`, an Excel or PowerPoint file, a DOCTYPE, malformed XML, a zip bomb, a relationship that leaves the package, or a document over a model limit.
- **Pictures** are kept only through the host's `storeImage(picture)` callback, which returns an https address; the package never fetches or uploads. Without it each picture is a placeholder line and a warning.
- **`-opc` can now read.** `parseXml` (no DTD or entity expansion, no recursion, limits, UTF-8 and UTF-16 with a byte order mark, errors with line and column), `decodeXml` and `openPackage` (parts, content types, relationships with resolved targets, Strict namespaces).
- **Tests and docs.** `tests/docx-import.test.ts` and `tests/opc-read.test.ts`; fixtures written by python-docx (`scripts/make-docx-fixtures.py`: a Taiwan lease and a court judgment in Chinese) and a LibreOffice re-save; round trip with the exporter; hostile files. `docs/FORMATS.md` lists every code and the limits.
- **Not verified:** files from Microsoft Word itself (no copy was available). The Go and Python servers do not get the importer, as with the exporters.

## 0.8.0

A minor release: new optional fields, actions and exports; nothing existing changes (a transport that is not given the new action lists behaves as before). Document format unchanged (`schemaVersion: 1`).

### Accessibility, found by axe and by keyboard

- **The `/` menu is an ARIA 1.2 editable combobox.** While it is open the editing field becomes the `combobox` that owns it (`aria-expanded` is not allowed on a `textbox`, which axe reported as critical) and goes back to a `textbox` when it closes. Headings keep their heading semantics while edited; every other field has a name (`fieldParagraph`, `fieldListItem`, `fieldCell(row, column)`, … in `interactionLabels`) and `aria-placeholder`.
- **A keyboard user can get in.** Down (or Enter) on the focused document surface starts at the first block, a visually hidden live region says "Heading selected: …", and Enter on a block with no text (an embed, an image) says so instead of doing nothing. New: `interaction.selection.first()`, `interaction.openSelected()`, the shortcut ids `selection.begin` and `selection.beginEdit`, labels `blockSelected` and `surfaceHint`.
- Toasts are no longer list items (axe `aria-allowed-role`), the slash menu and the shortcut dialog body are keyboard-focusable scroll regions, the shortcut dialog no longer adds a second banner and contentinfo landmark, and text takes the direction of its own script (`unicode-bidi: plaintext` on rendered blocks, `dir="auto"` on editable fields).
- **Tests and docs.** `e2e/a11y.e2e.ts`: axe-core 4.14.0 (devDependency only, exact pin, MPL-2.0, no dependencies, no install scripts) in nine states at 1280 and 390 px in light and dark, a keyboard-only flow, IME composition through the DevTools protocol and right-to-left text. `e2e/helpers.ts` takes `SUPER_EDITOR_CHROMIUM` (use an installed browser) and `SUPER_EDITOR_E2E_SANDBOX=1`. New [ACCESSIBILITY.md](docs/ACCESSIBILITY.md) lists what is checked and, plainly, what is not (no real screen reader, no real IME, one browser engine, no VPAT).
- **Phone width.** The block-selection toolbar (as wide as a 390 px screen) overflowed the right edge; it now slides back into view like the slash and block menus. Doing that exposed a latent bug in the shared `useKeepInViewport` helper (a popup whose width depends on where it sits chased a fraction of a pixel until React gave up with "maximum update depth exceeded" and the page went blank); shifts now change only by half a pixel or more. `e2e/a11y.e2e.ts` checks the toolbar at 320, 360 and 390 px and that the page survives.
- The workspace demo gives the block gutter room beside the text instead of on top of it, and puts the status bar in a landmark.
- **Docs cannot drift silently.** `tests/docs.test.ts` and `npm run release:check` compare the README with the code: its `Version` line against `package.json` and every manifest, its package table and folder layout against the release contract, and its "not implemented" sentence against the exporters that ship (the README still said 0.3.0 and "no Word export"). The agent guide must name every block type.
- `npm run bench:size` (`benchmarks/size.mjs`) reports the minified and gzip size of each entry point.

### `<super-editor mode="edit">` says what it is

- The element's edit mode has always mounted the classic editor (a textarea per block), not the interactive `ReportEditor`; the docs said "edit" and left the difference to be found. Now: `data-editor="basic"` on the element while in edit mode (removed in view mode), one `console.warn` per page the first time it mounts the basic editor (`defineSuperEditor({ warn: false })` silences it), a boxed explanation in `docs/INTEGRATION.md` and the element README, and the same note in the accessibility limits. Nothing else about the element changes.
- New `examples/vue/ReportEditor.vue` and `examples/svelte/ReportEditor.svelte`, with the `change`-event pitfall handled (the toolbar's native `change` events bubble through the element). Not compiled in this repository (no Vue or Svelte dependency); `tests/examples-framework.test.ts` fails if they name an attribute, method or event the element does not have.
- **Not done:** a vanilla-DOM interactive editor (so the element becomes the full editor). The interaction store in `-ui` is DOM-independent, so it is feasible; it is a separate, larger change and is listed in the PR as open.

### Paste says what it left out, and notices can be translated

- **`PasteWarning`s from `htmlToBlocks`.** New optional `warnings` array in `HtmlPasteOptions` (existing callers and the return type are unchanged). Seven kinds: blocks, list items, over-long text, table rows and columns over the limits, images that are not https, links with a disallowed address (their text is kept), and HTML over 1,000,000 characters. Each carries `code`, `count`, an English template `message` and `params`. The interactive editor shows one `info` notice after the paste (`FeedbackEvent.warnings` has the structured form). Relative and in-page links, styles and scripts stay silent.
- **Notices are templates.** `'Pasted {count} blocks'` instead of an interpolated string nobody could translate (also copy, duplicate, delete, move, turn into, insert, image upload and size). The translator takes `(text, params)`, fills `{placeholders}` and accepts a function per message for languages with other plural rules (`Intl.PluralRules`). `FeedbackEvent` gains `template` and `params`; new exports `counted`, `MessageParams`, `PasteWarning`, `PasteWarningCode`. A plain-string `messages` dictionary keeps working. Notices that were English-only because of interpolation (the previous `Pasted 2 blocks`, `Turned 2 blocks into heading1`, `Added a block inside the section`) now have keys; `Turned … into {type}` now says "Heading 1" instead of the internal id.
- **Not covered:** messages that come from the core (validation issues) stay English and are mapped by `code`; the `interactionLabels` functions (`blocksSelected`, …) were already translatable and are unchanged.

### A guard against a replace that touches more than you meant

- **`replace_text` takes `expectedMatches` and always reports `replacements`.** The number of replacements you expect (1 means "change exactly one place"); a different count fails with `conflict` at `input.expectedMatches`, changes nothing, and says the real count and what to do. The result now carries `replacements` (and still `matchedBlocks` without `blockId`), dry runs included. It is an action option, not an operation field, so documents and transactions are unchanged; MCP, HTTP and the CLI (`replace --expect <n>`) get it from the shared action table. Cannot be combined with `conflictPolicy: "rebase-safe"` (the count is only true for the revision it was made on); a stale `expectedVersion` is still a `conflict` on the block. Go and Python servers have the same behaviour, pinned by the regenerated `conformance/server.v1.json`.

### Long-lived documents: reserved IDs

- **An edit no longer reads every deleted ID.** The `retiredBlockIds` list is shared between snapshots and validated once, not once per edit: a one-block edit in a document that reserves 99,500 deleted IDs takes 2 ms (median) instead of 51 ms (1.3 ms with none), the 500-block delete 9 ms instead of 87 ms. `benchmarks/apply.ts` measures it, `tests/performance.test.ts` guards it, and `tests/retired-ids.test.ts` pins that a reserved ID is still never reused, also across undo and redo.
- **A warning before the wall.** From 80,000 reserved IDs every successful `apply` carries `warnings: [{ code: 'retired-ids-near-limit', message, hint, used, limit }]` (new `EditorWarning` type, `RETIRED_LIMIT` and `RETIRED_WARNING` exports), and write actions pass it through. TypeScript editor only: the Go and Python editors apply the same rules but do not warn.
- **A hint at the wall.** The edit that would pass 100,000 is refused with a `validation` issue at `document.retiredBlockIds` whose `hint` says what to do. Same text in the TypeScript, Go and Python validators (each backend test reads the TypeScript source to keep it so). Compaction (forgetting old IDs) is not done: it would let an old reference point at new content, so it is the owner's decision.

## 0.7.0

A minor release: two new packages and new exports; nothing existing changes. Document format unchanged (`schemaVersion: 1`).

### Export and import with an honest loss report

- **A format contract in core.** `Exporter`, `Importer`, `FormatRegistry` (`createFormatRegistry`), `FormatWarning`, `FidelityTable`, `scanFeatures`, `lossWarnings` and `chartRowsWarning`. Every result carries `warnings`: one per affected feature (not per block) with a stable `code`, a `hint`, a `count` and the first block ids. Bad documents, unknown options and invalid bytes come back as `issues`, never as a throw. See [FORMATS.md](docs/FORMATS.md).
- **Built-in formats on the contract**: `markdownExporter`, `htmlExporter`, `textFormatExporter` (each with its fidelity table) and `markdownImporter`, which takes the title from `options` or the first `# ` line (never invents one), refuses invalid UTF-8, and reports HTML, setext headings, deep headings, footnotes, flattened inline formatting and non-https images with the source line. `chartFallback` is exported so other formats write charts the same way.
- **New package `@supersolutions/super-editor-opc`**: a dependency-free ZIP and OPC reader and writer (deterministic output, STORE or DEFLATE, CRC, path safety, entry, size and zip-bomb limits, content types and relationships).
- **New package `@supersolutions/super-editor-docx`**: `exportDocx` and `docxExporter` write a Word file in the browser and Node, with real headings, numbering, tables with a repeating header row, hyperlinks, a Sources section, header and footer fields, page setup and fonts and language options. Charts become data tables, images become alt text (nothing is embedded), and each of those is a warning. Checked with python-docx and LibreOffice and against Word's element order; **not opened in Microsoft Word**, and tracked changes and comments are not implemented.
- **Tracked changes**: `exportDocxRedline({ before, after, actor })` and `exportProposalDocx(document, transaction)` in the docx package write the difference between two versions, or what an agent's reviewed proposal would change, as Word tracked changes: inserted and deleted blocks, word-by-word changes in text blocks (each CJK character counts as a word), new title and sources. Accept all gives the new document and reject all the old one (tested). Tables, lists and charts that changed are shown as old deleted and new inserted; moves and page format are not tracked; each limit is a warning (`REDLINE_LIMITS`). Checked in LibreOffice; not in Microsoft Word.
- Release wiring: ten packages in the release contract, build, verify and publish workflow (order core, opc, docx, ui, …). New package names still need npm Trusted Publishing before a release.

## 0.6.0

A minor release: a new block type is added and nothing existing changes. Document format unchanged (`schemaVersion: 1`).

### A document can hold a chat plugin's card

- **New block `card`**: `{ type: 'card', kind, spec, alt, title? }`. `kind` is a namespaced card kind (`super.plot`, `super-chart.chart`), `spec` is that card's own JSON, and `alt` (required) says in words what it shows. The spec is not interpreted but is checked as data: plain objects and arrays, finite numbers, valid text, at most 32 levels and 100,000 values, and a `kind` inside it must match. TypeScript, Go and Python validate it the same way (new conformance cases); `b.card()` builds one; `BLOCK_TYPES` ends with `card`.
- **Drawn by the chat plugin that made it.** `cardMounts` on `renderDocument`, `mountEditor`, `ReportView` and `<super-editor>` maps card kinds to super-protocol `CardMount`s, so a Super Chart chart or a Super Plot figure is live inside a report. Mounts are told placement `document`. Without a mount, or when it fails, the block shows its title and alt text. `releaseCards(root)` destroys mounts in detached DOM.
- **Everywhere else it is its words.** Markdown, HTML and plain-text exports, print, search and replace use the title and alt text (replace changes those, never the spec).
- **Chat plugin**: `createEditorChatPlugin({ cardMounts })` passes them to the document in the chat, and the manifest declares a `panel` capability for `super-editor.document`, so a chat with a side panel can open a document there.

## 0.5.0

Two behaviour changes that make bad input visible instead of quietly accepting it, so this is a minor release. Everything else in this version is internal hardening from 15 audit rounds (correctness, reliability, packaging); see `docs/engineering/improvement-log.md`. Document format unchanged (`schemaVersion: 1`).

### Text that is not valid Unicode is refused

- **Unpaired surrogates are rejected.** A string with half of a surrogate pair (`"a\ud800b"`: valid JSON, not valid text) is refused by validation with an explicit `validation` issue that names the path and the index, in the TypeScript core, the Go server and the Python server (Go refuses it while decoding the request or file, with a 400 and the byte offset). Before, TypeScript and Python stored it and Go silently turned it into U+FFFD. Nothing is replaced: every valid character stays supported, including emoji, rare ideographs and combining sequences, which are surrogate pairs in UTF-16. Hosts that build text by cutting strings should cut at a character boundary (`clipText` does).
- **Files that are not UTF-8 are refused.** The CLI, the MCP server and the Go decoder no longer read a Big5, GBK or truncated file with U+FFFD in place of the bad bytes, which the next save would store. They stop with "is not valid UTF-8 text". (The HTTP adapters already did.)
- The conformance data gained 15 text cases (`validation.v1.json`); Go skips none of them, it refuses the lone-surrogate ones at decode time.

### Chat plugin: safe by default, nothing to configure

- **Service addresses named by a card are judged first.** A `super-editor.document` card can name `service.baseUrl`, and a card is conversation content. `createEditorChatPlugin({ headers })` no longer sends the headers to whatever origin a card names. With no configuration: an address on the page's own origin gets them; any other public `https` address is read anonymously (no headers, cookies or referrer; redirects refused); plain `http`, credentials in the URL, `localhost`, single-label and internal names (`.local`, `.internal`) and private, loopback, link-local, carrier-grade-NAT or metadata IP addresses are refused with a visible message and no request. A URL built with `resolveServiceUrl` is still the host's own decision and gets the headers.
- **`allowedServiceOrigins` is optional.** It is not needed for a service on the page's own origin or on a public `https` host. List an origin only to send it the headers when it is a different origin, or to allow a plain-`http` or private one (an internal service, a local development server). An entry that is not an origin throws at creation.
- Service answers are read through a size-capped reader (`LIMITS.json`); a non-JSON answer gives a clear message.

### Repository

- `npm run bench:core` (timings of the other hot paths) next to `npm run bench`; the Python server saves through a temporary file that keeps the document's permissions and follows symlinks; the README and `docs/engineering/` record the 15 audit rounds.

## 0.4.0

### Chat plugin

- **Approval wording.** The nine tools that ask before changing a document (`set_title`, `update_block_text`, `update_block`, `replace_text`, `delete_blocks`, `import_markdown`, `apply_transaction`, `undo`, `redo`) carry an `approval(input)` that words the host's approval card for the person: what will happen, one question and a verb, such as "This document will be titled “Q3 review”." / "Rename the document?" / Rename. No tool names, ids, versions or JSON. Deleting, removing text and replacing the whole document are marked `danger`. Hosts that do not read it are unaffected; Super Chat 0.3.0 reads it.
- Depends on `@supersolutions/super-protocol` 0.3.0 (was 0.2.0).

## 0.3.0

### Visual refresh

- **Default theme** now follows the Super Solution family: neutral `#fafafa` and `#0e0e10` grounds, one violet accent (`--se-accent`), and softer nested corners (`--se-radius-xs` 4px, `--se-radius-sm` 8px, `--se-radius` 12px, `--se-radius-lg` 16px). Hosts that set their own `--se-*` tokens keep them; hosts relying on the old defaults will see the new colors.
- **New tokens**: `--se-accent-strong` and `--se-accent-tint` (derived from `--se-accent`, so a host that sets only the accent gets matching selection colors), `--se-turn` and its variants, `--se-radius-xs`, `--se-radius-lg`, `--se-radius-pill`, `--se-dur-1` to `--se-dur-3`, `--se-ease-out`, `--se-ease-in-out`.
- **Chart palette**: the ten default series and the heat-map ends changed to the family palette; every series still reaches 3:1 on the surface in both themes.
- **Agent review**: a ready `<ProposalReview>` carries the amber waiting state; the agent badge is violet with a diamond, so it differs from a person's by shape as well as color.
- **No colored side stripes** on callouts, toasts, conflicts, diffs and proposal changes: tinted fills and full hairlines replace them, and moved blocks are dashed.
- **Accessibility**: 44px touch targets and 16px fields under `pointer: coarse`, `color-scheme` follows the chosen theme, and movement is opted into with `prefers-reduced-motion: no-preference`.

### Chat plugin

- **Agent tools**: `createEditorChatPlugin` now exposes the agent actions as `editor_*` tools, plus `editor_list_documents`, `editor_read_document`, `editor_apply_transaction`, `editor_undo` and `editor_redo`. Every write goes through the guarded transaction path, so a stale edit is refused. Each tool declares its authority (`read`, `draft` or `act`); a destructive tool refuses to run until the host reports that the user confirmed it.
- **`resolveDocument` and `agentActor`** options: reach documents that are not on screen and name the actor recorded on the agent's revisions.
- **Host theme**: a card follows the colours and fonts the host passes as `hostTheme`, without remounting.
- **Fix**: edits made in an editable card survive a theme switch and a remount by the host.

## 0.2.0

Additive release: no document-format change (`schemaVersion: 1`) and no breaking change to a public API. Existing code keeps working.

### Persistence

- **`DocumentStore` and `createStoreService`**: documents that live in a database or another service. `load` and a compare-and-swap `save` are all a host implements; the service applies guarded transactions with idempotent retry, serializes writes and reports a lost race as a `conflict` that writes nothing. `AsyncReportService`, `createMemoryStore`, stateless `applyToDocument`, `openSnapshot` and `runAgentActionAsync` come with it; `createHttpHandler` now accepts a `ReportService` or an `AsyncReportService`. The synchronous `ReportService` is unchanged. See `docs/PERSISTENCE.md`.

### Review of agent changes

- **`reviewProposal` and `<ProposalReview>`**: previews an agent's transaction (ready, stale or invalid; a one-sentence summary; blocks added, changed, removed or moved with before and after text) and offers Accept and Reject. `useProposalReview` gives the data without the component.

### Embedding

- **`'use client'`** on every React module that uses React at runtime (Next.js App Router).
- **Container-aware layout**: the document and the editor are size containers; the narrow-width rules are `@container` rules instead of viewport media queries.
- **Theming**: theme selectors have zero specificity (`:where`), so host rules win without tricks. New `theme="host"` follows an ancestor `.dark` class or `data-theme="dark"` (also `data-color-mode`, `data-bs-theme`).
- **Chart palette**: series 2 and 7 of the light palette (`#f97316`, `#ca8a04`) now reach 3:1 against white (`#ea580c`, `#a16207`); every default series color is tested for 3:1 in both themes.
- **Document title** wraps instead of being clipped (a growing text area replaces the single-line input).
- `sideEffects` is declared on the packages (the stylesheet keeps its side effect); the browser packages no longer declare `engines: node >=22`.

### Languages

- `locale` and `timeZone` format timestamp blocks and the "Updated" time (`Intl.DateTimeFormat`); without them the ISO text is shown as before.
- `messages` translates the interaction layer's own strings (notices, block-menu entries, shortcut help); `labels.classic` translates the classic editor controls; `labels.proposal` the review panel.

### Pasting and images

- Pasting HTML (web pages, Word, Google Docs) keeps headings, nested lists, quotes, code, tables, rules, links and inline marks (inert parsing, allow-list, https images only).
- `uploadImage` (and `maxImageBytes`) lets the editor upload pasted or dropped image files and insert image blocks; without it the editor says images cannot be added.

### Performance

- A one-block `apply` no longer re-validates the whole document: 10 ms at the 5,000-block limit (was 139 ms), 0.5 ms at 100 blocks. `npm run bench` measures it; a test guards a budget.

### Chat plugin and web component

- Chat plugin: `debounceMs`, `actor`, `messages`, `labels`; feeding the saved document back into the card no longer remounts the editor or drops the caret; `locale` reaches the renderer.
- `<super-editor>`: `readonly`, `density`, `locale`, `time-zone`, `actor`, `src`, `credentials`, the `labels` property, `reload()` and a `load` event; `theme="host"`.

### Tests and docs

- Real-browser tests (`npm run test:e2e`, Chromium through Playwright), `docs/PERSISTENCE.md`, `docs/INTEGRATION.md`, `CONTRIBUTING.md`, `SECURITY.md`; stale statements in the README, the agent guide and the release notes were corrected.

## 0.1.0

First release of the reset line. The packages move from the `@super-solution` npm scope to `@supersolutions`.

- The repository history and version numbers were reset on 2026-11-07. Earlier prerelease versions published under `@super-solution/editor-*` (`0.1.0-next.0` to `0.3.0-next.2`) were Apache-2.0 licensed for everyone who received them, but are superseded by this line.
- **License change.** `super-editor-core`, `-ui`, `-react`, `-element`, `-chat-plugin` and `-cli` are GPL-3.0-or-later; `super-editor-api` and `super-editor-mcp` are AGPL-3.0-or-later. A commercial license for closed-source use is available from SUPER SOLUTION LABS INC (contact@supersolution.io). Every source file carries an SPDX header, and each package ships the license text that applies to it.
- Install snippets no longer use the `@next` tag; this line publishes to `latest`.

### Go and Python servers

- `backends/go` and `backends/python` now implement the whole core (validation, the 14 operations, nesting, rebase-safe, undo and redo), the read side (Markdown, HTML and text export, markdown import, stats, outline, search) and the HTTP API of `super-editor-api`: the same 21 actions, routes, status codes, headers, OpenAPI document and options. The Go server is `server.NewHandler` and `cmd/super-editor-server`; the Python server is `super_editor.server` (framework-neutral handler, WSGI adapter, `python -m super_editor.server`). Both are AGPL-3.0-or-later and reproduce `conformance/server.v1.json`.

### What the line contains

- **`super-editor-core`**: headless versioned documents, guarded transactions with block versions and revisions, schemas (`schemaVersion: 1`), templates and 21 semantic operations shared by every adapter: `get_outline`, `find_blocks`, `get_block`, `document_stats`, `export_markdown`, `export_html`, `export_text`, `list_revisions`, `list_templates`, `validate_transaction`, `insert_blocks`, `update_block_text`, `update_block`, `replace_text`, `move_blocks`, `delete_blocks`, `add_chart`, `add_citation`, `set_title`, `insert_template`, `import_markdown`.
- **`super-editor-ui` / `super-editor-react`**: DOM and React renderers, an interactive editor (slash menu, block gutter, formatting toolbar, find and replace, history with diff), charts and print/export styles.
- **`super-editor-element`**: the `<super-editor>` web component (`mode`, `theme`, `change`/`error` events). **`super-editor-chat-plugin`**: a super-chat plugin for the `super-editor.document` card (inline documents, editable; service references, read-only), built on the Apache `@supersolutions/super-protocol`.
- **`super-editor-mcp`**: an MCP server and dispatcher exposing 25 tools (`read_document`, `apply_transaction`, `undo`, `redo` plus the 21 operations above), 8 resources, 2 resource templates and 4 prompts.
- **`super-editor-api`**: an HTTP adapter with an OpenAPI document and a typed client. **`super-editor-cli`**: a local JSON CLI.

### Word pictures, and formats for HTTP, MCP and the CLI

- **`resolveImage` for `exportDocx`.** A host-provided function turns an image block's address into PNG, JPEG or GIF bytes, and the picture is embedded (media part, relationship, inline drawing scaled to the text width, alt text kept, caption kept). The package never fetches a URL itself (the address comes from a document an agent can edit: SSRF). Bytes are validated by header, limited (500 pictures, 10 MB each, 64 MB in all, 30,000 px a side), each address is asked once, and the file is byte-identical whatever order the answers arrive in. A failing resolver leaves a link; one `image-not-embedded` warning reports how many, why and which blocks. A redline refuses the option. Checked in python-docx (pictures and alt text) and LibreOffice (drawn into a PDF); not in Microsoft Word.
- **Pluggable extra actions for transports.** `createHttpHandler`, `createMcpDispatcher`, the MCP stdio server and `runCli` take an optional `actions` list (`[...AGENT_ACTIONS, ...formatActions(registry)]`); `resolveActions` validates it at start (duplicate or reserved names, missing `run`, bad schema throw a `TypeError` that says which). `formatActions(registry)` adds `list_formats` and `export_document` (text or base64, warnings included, one block with `blockId`, at most 8 MB). The shared `AGENT_ACTIONS`, the default OpenAPI document and the Go and Python conformance are unchanged: a server that is not given the list behaves exactly as before. New exports: `TransportAction`, `ActionTable`, `resolveActions`, `runTransportAction`, `formatActions`, `FORMAT_EXPORT_BYTES`; in `-docx`: `ResolveImage`, `DocxImageRequest`, `IMAGE_LIMITS`, `sniffImage`.
- **Not done:** the Go and Python servers do not serve format actions (exporters exist only in TypeScript); the chat plugin does not offer them; `.docx` import.

### Proposals: an in-memory review slice (no schema change)

- **`createProposalBox(service, options)` and `proposalActions(box)`** add `propose_transaction`, `list_proposals` and `resolve_proposal` to a transport through the `actions` list. An agent's transaction is checked like an edit and then **waits unapplied**; a person lists what is waiting (`review: ready | stale | invalid`, per-change before and after text) and accepts or rejects. Accepting needs the reviewed `expectedRevision`, applies the proposal's own transaction through the service (so every guard and, over `createStoreService`, the compare-and-swap decide; a lost race leaves it pending), and records the person on the proposal and the author on the revision. A stale proposal is refused, never rebased. Same id and content is idempotent; a different change under the same id is a `duplicate` issue.
- **Only a person resolves.** Default: the call's actor has `kind: "human"`; `canResolve` overrides. Over MCP the server's actor decides and an `actor` argument is refused; over HTTP the `actor` option wins over the body. Actor kinds are provenance, not authentication, and the docs say so.
- **`readOnlyOk` on a transport action** lets a read-only HTTP endpoint or MCP server serve a write action that never touches the document: `propose_transaction` is served there, `resolve_proposal` is not. MCP annotations stay honest (`readOnlyHint: false`).
- Limits: 100 waiting and 200 remembered (configurable), refused with a hint when full. **Not done** (listed in `docs/OPEN-DECISIONS.md`): accepting individual changes of one transaction, word-level diff in core, persistence across restarts, comments, a `ProposalReview` panel bound to the box, the Go and Python servers. No document, schema or `AGENT_ACTIONS` change.

### A Markdown read view with block ids

- **`export_markdown({ withIds: true })`** (and `toMarkdown(document, { withIds: true })`): every block is preceded by `<!-- id=BLOCK_ID v=VERSION -->`, so an editing agent reads the prose and gets the ids and versions in one call instead of a `find_blocks` per section; `blockId` reads one section. A new optional field on an existing action: the Go and Python ports implement it, and `conformance/render.v1.json` (`markdownWithIds`), `conformance/server.v1.json` and the three copies of `server-spec` were regenerated (a private implementation that tests against these files needs the same). The `read_document` tool description now points to it.
- Not done: chunked reading by size (sections are the chunks), a `GET /export.md` option, and the chat plugin's `getSelection` hook.
- Python lint: the earlier retired-ID and `expectedMatches` changes left five `ruff` line-length errors in `backends/python`; fixed (no text changed).
