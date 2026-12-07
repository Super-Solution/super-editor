# Suggested changes

An agent (or a reviewer) says "change these words to those". A person should watch the change happen in the document itself and decide: the words that would go are struck through, the words that would come are highlighted right after them, and a ✓ and a ✗ stand beside the change. Nothing is applied until the person accepts, and nothing about this is stored in the document.

## What there is

| Package | Piece | What it does |
|---|---|---|
| `-core` | `previewSuggestions(document, suggestions)` | Pure and DOM-free. Returns a **marked copy** of the document (struck words carry `strike: true`, added words `highlight: 'green'`) and, for every suggestion, where it ended up. |
| `-ui` | `attachSuggestions(root, options)` | Draws the ✓ and ✗ beside each change, and paints the struck and added words stronger where the browser has the CSS Custom Highlight API. |
| `-react` | `suggestions` prop on `ReportView`, `<Suggestions>` | `ReportView` renders the marked copy and the layer for you. |

It follows the annotation layer in design: a layer over the page, never in the document's DOM, never in an export, never printed. It does not edit: `onAccept` and `onReject` are the host's, because what accepting means (an `updateBlock`, a `replaceText`, a save to a server, a conflict check) is the host's.

## The input

```ts
type SuggestionInput = {
  id: string;
  quote: string;        // the words to change, as the document has them
  replacement: string;  // what they become; '' deletes them
  blockId?: string;     // where the words were read; used first when the words are in several blocks
};
```

White space does not have to match: a line break the author never wrote does not hide the quote. Only what really changes is marked: the words the quote and the replacement share at the start and the end stay as they are, and a Latin word is never cut in two (`shall pay` → `will pay` shows `shall` struck and `will` added).

## What cannot be shown, and why

`previewSuggestions` never guesses. Every suggestion comes back with a `status`:

| `status` | Meaning |
|---|---|
| `shown` | In the preview. `deleted`, `inserted`, `deletedAt` and `insertedAt` say what and where (offsets in `normalizeQuoteText(blockText(block))` of the preview). |
| `unchanged` | The replacement is the quote. |
| `not-found` | The words are nowhere in the document (it was edited since). |
| `ambiguous` | The words are in more than one place and `blockId` does not decide. |
| `overlap` | An earlier suggestion in the list changes the same words. |
| `unsupported` | The words are in a heading, a list item, a table cell or another block that has no marked words. Paragraphs, quotes and callouts are supported. |

Tell the person about the ones that are not `shown`; they are the host's to handle (React: `onPlacements`).

## React

```tsx
<ReportView
  document={document}                       // the real document; the view draws a marked copy and never saves it
  suggestions={{
    items,                                  // SuggestionInput[]; give a new array when one is decided
    onAccept: id => applyAndSave(id),       // then remove it from `items`
    onReject: id => drop(id),               // then remove it from `items`
    describe: id => reasonOf(id),           // tooltip of the buttons (optional)
    busy,                                   // Set of ids being saved: their buttons are disabled (optional)
    onPlacements: placements => note(placements.filter(p => p.status !== 'shown')),
    labels: { accept: '接受', reject: '拒絕' },
  }}
/>
```

`ReportEditor` does not take `suggestions`: an editor edits the document, and the marked copy is not the document. Show suggestions in a read view, and accept into the document.

## Without React

```ts
const { document: marked, placements } = previewSuggestions(document, items);
const view = renderDocument(container, marked);
const layer = attachSuggestions(container, { placements, onAccept, onReject });
// after a decision: layer.set(previewSuggestions(next, rest).placements) and re-render the marked copy
layer.destroy();
```

## Where the buttons stand

In the margin to the right of the page, level with the line of the change (the same place as annotation pins), hidden when that line is scrolled out of the box it scrolls in. Hovering or focusing a pair paints its words stronger. The colours are `--se-suggestion-del`, `--se-suggestion-ins` and `--se-suggestion-active`.

## Limits

- Words in headings, list items and table cells are reported `unsupported`, not shown.
- One block can carry several suggestions; two that change the same words cannot both be shown.
- The buttons are drawn at the page's right edge; a layout with no margin to the right of the page overlaps what is there.
- Accessibility: the buttons are real `<button>`s with a spoken name that includes the words; the struck and highlighted words are the browser's `<s>` and `<mark>`. Not yet checked with a screen reader.
