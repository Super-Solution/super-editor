# Annotations: comments pinned on a document

An annotation is a comment pinned on a passage or a block, like a margin comment. An agent can flag a doubt or a missing source without editing the text, and a person can mark a place (select words, or click a spot) and have the mark ride along with their next message to the agent.

```text
person selects words ─► "Comment" ─► annotation ─► chip "1 annotation" above the chat input ─► next prompt
agent  add_annotation ─► annotation ─► pin and highlight on the document ─► person replies / resolves
```

## The guarantee: annotations are never part of the document

Annotations live in an `AnnotationBox`, a **sidecar** the host owns, the way it owns a `ProposalBox`. They are not blocks, not part of `ResearchDocument`, not in a revision, and not in `schemaVersion: 1`. So:

- **No export carries them.** Word, PDF, Markdown, HTML and JSON exports read the document; they never see the box. Nothing in an exporter, the schema or the Go and Python ports changed.
- Adding, answering or resolving an annotation does not create a revision and never conflicts with an edit.
- Print hides the annotation layer.

The box is in memory. To keep annotations, save `box.snapshot()` (a plain array of records) when `box.subscribe` fires and pass it back as `initial`. A host that keeps them on a server, where an agent or another person may change them too, loads them with `box.merge(records, { prune: true })` as often as it likes: it adds the records the box lacks, replaces the ones whose `updatedAt` is later (this box's own `queued` and `sentAt` stay, they are about this person's next message), skips malformed ones, and fires one change event.

## Where an annotation sits

Each annotation has one or more **parts**: `{ blockId, blockVersion, quote?, prefix?, suffix? }`.

- `quote` is the exact words, matched with whitespace runs treated as one space, so the match survives line wrapping. `prefix` and `suffix` (up to 32 characters each) tell apart a quote that occurs twice. A part without `quote` is on the whole block.
- Several parts mean one comment about passages in different blocks.

When the document changes, `locateAnnotation(document, record)` says where each part is now:

| State | Meaning |
| --- | --- |
| `ok` | the words are in the same block |
| `moved` | the words (one match) are in another block |
| `edited` | the block exists but the quoted words were rewritten; the comment stays on the block |
| `orphaned` | the block is gone; the comment is kept and listed, with no place on the page |

## Who may do what

- A person can do anything: comment, reply, edit, resolve, reopen, delete.
- Anyone can change their own annotation.
- An **agent** can add, read and reply, but cannot resolve, reopen or delete a person's annotation. Pass `canModerate` to `createAnnotationBox` to change who is trusted.
- The author of a change comes from the transport's actor (the agent's identity), never from the request body.

## Agent actions

Five actions, usable through any transport (`annotationActions(box)`), and as chat tools in the chat plugin:

| Action | Access | What it does |
| --- | --- | --- |
| `add_annotation` | write (works on a read-only document) | `{ anchors: [{ blockId, quote? }], body }` pins a comment. Refused when the block does not exist or does not contain the quote. Returns `annotationId`. |
| `list_annotations` | read | Optional `annotationId`, `blockId`, `status` (`open` default, `resolved`, `all`), `author`, `limit`, `offset`. Each result has its thread and its state (`ok`, `moved`, `edited`, `orphaned`). |
| `reply_annotation` | write | `{ annotationId, text }` adds to the thread. |
| `resolve_annotation` | write | `{ annotationId, resolved? }` resolves or reopens (subject to the rules above). |
| `delete_annotation` | write | `{ annotationId }` deletes one the agent made. |

In the chat plugin the same actions are the tools `editor_add_annotation`, `editor_list_annotations`, `editor_reply_annotation`, `editor_resolve_annotation` and `editor_delete_annotation`.

```ts
import { createAnnotationBox, annotationActions } from '@supersolutions/super-editor-core';

const box = createAnnotationBox(service, { initial: saved });
box.subscribe(() => save(box.snapshot()));
const transportActions = annotationActions(box); // add them to your transport's action list
```

## What a person sees (UI and React)

`attachAnnotations(root, { box, getDocument })` in `@supersolutions/super-editor-ui` adds a layer to a rendered document:

- **Select words → a "Comment" bubble** opens a draft. **Comment mode** (the dock button) lets a person click any block to comment on it as a whole.
- Commented words are highlighted (the CSS Custom Highlight API; a browser without it shows pins only), agent comments in one colour and a person's in another. A pin at the end of the place opens the thread, where a person replies, resolves, reopens or deletes.
- A dock at the bottom right shows the open count and a list, with resolved ones behind a toggle.
- The layer is a fixed layer under `<body>` so no host layout can clip it. It follows the host's theme, is keyboard-operable (the bubble, the pins and the thread are real buttons and a labelled dialog), and survives the document being redrawn.

In React, pass the box to `ReportView` or `ReportEditor`:

```tsx
<ReportEditor editor={editor} annotations={{ box, actor: { id: user.id }, authorName: (a) => names[a.id] ?? a.id }} />
```

`useAnnotations(box)` gives the live list for a panel of your own, and `<Annotations document={doc} box={box} />` puts the layer on a document you render another way. Strings are in `labels` for translation. `canAdd: false` makes the layer read-and-reply only; `dock: false` and `highlight: false` turn those parts off.

## Annotations as the context of the next prompt

A person's annotation is **queued** by default. `box.pending()` returns the queued, open, person-made ones not yet sent; `box.markSent(ids)` records that a message took them (a person's follow-up reply or a reopen queues the annotation again; an agent's reply does not), and `box.setQueued(id, false)` is the person taking it off.

`pendingAnnotationClip(box, document)` packs the pending ones as **one clip per document** in the shape of Super Chat's `AnnotationClip` (an attachment chip such as "1 annotation", with each place and its words, and the comment). The chat plugin does this for every document on screen and exposes it as `plugin.annotations`.

Connect it to Super Chat (a release that has context clips, `ContextClipProvider` and `useContextClips`) in a few lines:

```tsx
import { useEffect, useSyncExternalStore } from 'react';
import { useContextClips } from '@supersolutions/super-chat-ui';
import type { EditorChatPlugin } from '@supersolutions/super-editor-chat-plugin';

function AnnotationClips({ plugin }: { plugin: EditorChatPlugin }) {
  // `provide` keeps its identity; the bus object changes with every clip, so depend on `provide`, never on `bus`.
  const provide = useContextClips()?.provide;
  const clips = useSyncExternalStore(plugin.annotations.subscribe, plugin.annotations.clips, plugin.annotations.clips);
  useEffect(() => provide?.('annotations', { clips, remove: plugin.annotations.remove, sent: plugin.annotations.sent }), [provide, clips, plugin]);
  return null;
}
```

Mount it inside the composer's provider. The chip appears above the input; removing it keeps the annotation but stops sending it; sending the message marks it sent.

## Limits

`ANNOTATION_LIMITS`: comment 4000 characters, quote 1000, 20 parts, 100 replies per annotation, 1000 annotations per box (a further one is refused until some are deleted), 100 per `list_annotations` page.

## Persistence and several documents

One box belongs to one document. A host with several documents keeps one box for each (`annotationActionsFor(service => boxes.get(service))` serves them all from one action list, and the chat plugin does exactly this). `box.clear()` is for a host that replaces the document.

## Keeping a box and a server in step

`createSidecarSync(box, store, options?)` from `-core` runs the loop a host would otherwise write. The store is yours, three functions already bound to one document:

```ts
const sync = createSidecarSync(box, {
  list: () => api.annotations(documentId),                 // AnnotationRecord[]
  put: (record) => api.putAnnotation(documentId, record),  // create or replace; return the stored record
  remove: (id) => api.deleteAnnotation(documentId, id),
}, { onError: ({ operation, error }) => report(operation, error) });
sync.start();          // reads, then follows the box
// …when the document is closed:
await sync.stop();     // sends what is left
```

- A change is sent 500 ms later (`debounceMs`), one request at a time. The store is read every 10 s while the page is visible (`pollMs`, 0 to turn off) and again when the page comes back.
- Conflicts are per record and follow `box.merge`: **the later `updatedAt` wins**, so two replies written to the same annotation at the same moment keep only one. A store that needs more must merge replies itself in `put` and return the result.
- `queued` and `sentAt` are this page's own (`localKeys`) and send nothing.
- Failures are read from a numeric `status` on what your functions throw. 404 from `list` or `put` ends the sync (the document is gone). Other 4xx, except 401, 408, 425 and 429, are a refusal: the record is not sent again until it changes, and a refused removal comes back on the next read. Anything else is retried.
- The same function serves a `FieldBox` (see [FIELDS.md](FIELDS.md#saving)). Without `onError` a failing store is silent, so pass one.
