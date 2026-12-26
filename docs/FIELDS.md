# Fields: blanks to fill in, linked

A contract drafted by an agent has blanks: `定作人：___`, `[Client name]`, `【待填：報酬金額】`. A person should be able to fill them in the document itself, and a blank that stands for the same thing as another (the same party, company or amount, said in five places) should fill **together**: fill one, the others follow. The link is not a lock. A person can unlink one blank so it differs, and an agent can define, fill, link and unlink blanks with tools.

## What there is

| Package | Piece | What it does |
|---|---|---|
| `-core` | `createFieldBox(service, options)` | The box beside the document: where each blank is, what it was filled with, which blanks are linked. |
| `-core` | `scanBlanks(document, options)` | Finds blanks by their look (`___`, `[請填寫…]`, `【待填：…】`, `[Insert …]`, empty brackets), guesses a label and a kind. Pure. |
| `-core` | `fieldActions(box)`, `fieldActionsFor(boxOf)` | Six transport actions: `find_blanks`, `list_fields`, `define_fields`, `fill_fields`, `link_fields`, `delete_fields`. HTTP, MCP and the chat plugin serve them like any other action. |
| `-ui` | `attachFields(root, options)` | Click a blank to fill it, a switch to fill the linked blanks together, a list of all blanks for the keyboard. |
| `-react` | `fields` prop on `ReportView`, `<Fields>`, `useFields(box)` | `ReportView` draws the layer for you. |
| `-chat-plugin` | `fields` option, `editor_*` field tools, `plugin.fields` | The same six actions as tools for the model, one box per document. |

## The one rule that matters

**Fields are not part of the document.** The box is a sidecar, like annotations: `ResearchDocument`, `schemaVersion: 1`, the JSON schema, the Go and Python ports and every exporter are unchanged.

**Filling writes the value into the document's text.** One `service.apply`, one transaction, one revision, undoable, with the actor who filled. So Word, PDF, Markdown, HTML and plain text all carry the value, and a blank that was never filled is exported as the blank it was. Nothing exports "a field".

## The model

```ts
type FieldRecord = {
  id: string; documentId: string;
  label: string;          // "定作人": what the blank is for
  kind: 'text' | 'party' | 'person' | 'company' | 'amount' | 'number' | 'date' | 'address' | 'phone' | 'email' | 'id'; // a hint only
  hint?: string;
  blockId: string;        // where it is
  quote: string;          // the words that are this field now: the value when filled, the blank when not
  prefix?: string; suffix?: string; // up to 32 characters around it, to tell identical blanks apart
  blank: string;          // what clearing puts back
  value: string;          // '' = empty
  group?: string;         // the link group
  linked: boolean;        // follows its group (default true)
  // createdBy, createdAt, updatedAt, updatedBy
};
```

Invariant: **linked members of one group always hold the same value.** An unlinked member keeps its group (so it can be linked back) and its own value.

A field is found again by the block and the words around it, not by an offset, so edits elsewhere do not lose it. `box.locate(document)` says for each field whether it is `ok`, `edited` (the block is there, the words are not) or `orphaned` (the block is gone). A field that lost its place cannot be filled; if it was linked it is unlinked and reported, and its group is still filled.

## Linking

- `fill` on a linked field fills the whole group in **one revision**.
- `fill` with `alone: true` unlinks that field first, then fills only it. The order in the list never changes the outcome.
- `link` with `linked: false` unlinks (keeps the group and the values). `link` with `linked: true` puts fields in one group; if they hold different values, `value` says which one wins, otherwise the call is refused with a `conflict` that lists the values.
- Defining a field into a group that has a value adopts the value (the document changes). If the new field already reads something else it is added unlinked, and a note says so.
- Two different values for one group in the same call are a `conflict`; nothing is written. A write is all or nothing, and the box does one write at a time.

## For an agent

Offer the six actions and say so in the prompt. The descriptions already tell a model when to use each: `find_blanks` first, `define_fields` to name the blanks and put the ones that stand for the same thing in one `group`, `fill_fields` only with values the user gave (it must never invent a party, an amount or a date), `link_fields` to unlink one that should differ. They are not destructive (a fill is undone by clearing the field or by undo), so a chat host does not ask first.

```jsonc
// 1. what blanks are there
{ "action": "find_blanks" }
// 2. name them; the same party in two places is one group
{ "action": "define_fields", "fields": [
  { "blockId": "parties", "quote": "___", "label": "定作人", "group": "party-a" },
  { "blockId": "duty",    "quote": "___", "label": "定作人", "group": "party-a" } ] }
// 3. fill one; the group follows
{ "action": "fill_fields", "values": [ { "fieldId": "…", "value": "山川工程有限公司" } ] }
```

## For a person

```tsx
<ReportView document={service.read()} fields={{ box, actor: { id: 'zou', kind: 'human' } }} />
```

A click on a blank opens a small box with the value, a switch **Fill the N linked blanks together** (turn it off to fill only this one, which unlinks it; turn it on for an unlinked blank to link it back with the value typed), **Clear** and **Close**. The list at the bottom corner (`dock`) shows `3 of 8 filled` and a button for each blank, so every blank is reachable by keyboard and screen reader; `Escape` closes the box. Empty, filled and linked blanks are painted with the CSS Custom Highlight API where the browser has it (`--se-field-empty`, `--se-field-filled`, `--se-field-active`); the list and the box work without it. Strings are `labels`; the layer is never in the document's DOM and never prints.

Filling changes the document through the box's service. Give the view the new `service.read()` afterwards, as for any edit.

## Saving

The box is in memory. Save `box.snapshot()` from `box.subscribe(...)` and pass it back as `createFieldBox(service, { initial })`; `box.merge(records, { prune? })` takes in records changed elsewhere (a later `updatedAt` wins). In the chat plugin: `fields: { initial, onChange }`.

To keep the records on a server, `createSidecarSync(box, store)` sends and reads them ([ANNOTATIONS.md](ANNOTATIONS.md#keeping-a-box-and-a-server-in-step)). It saves the field records only. Filling also changes the document's text, which your document saving carries; a host that needs both written together does that in its own save.

## Suggestions and exports

A suggested change (`previewSuggestions`) works on the text as it is, blank or filled. Exporting a document with unfilled blanks is allowed: the blanks go out as they are. Hosts that must not export a half-filled contract check `box.progress(document).empty` first.

## Limits

Label 120, value 2 000, hint 300, quote 500 characters; 100 fields per call; 1 000 records per box. A blank must be found in its block by its exact words, so the same blank may occur several times: give `occurrence`, or let the first one that is not a field yet be taken. Kinds are hints: nothing validates an email or an amount.
