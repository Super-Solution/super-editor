// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import type { AgentActionContext, AgentActionResult } from './actions.js';
import { InputIssue, check, plainCopy, type Schema } from './input-check.js';
import { withHints } from './issues.js';
import { blockText, getBlock, orderedBlocks } from './query.js';
import { copySidecar } from './sidecar-copy.js';
import type { AsyncReportService } from './store.js';
import type { ReportService } from './service.js';
import type { TransportAction } from './transport-actions.js';
import type { Actor, EditorIssue, ResearchDocument } from './types.js';

/**
 * An annotation is a comment pinned on a place in a document: a passage of text, or a whole block. It is for the people and agents
 * working on the document, not part of it. **It lives in an `AnnotationBox` that the host creates next to its service and is not part
 * of `ResearchDocument`**: the document format, the schemas, the Go and Python ports, the shared `AGENT_ACTIONS` and every exporter
 * (Markdown, HTML, text, Word) take the document alone, so an annotation cannot be written into an export. A transport serves the
 * annotation actions only when the host passes `annotationActions(box)` in its `actions` list. The box is in memory; a host that wants
 * annotations to survive a restart saves `box.snapshot()` from `subscribe` and passes it back as `initial`. See docs/ANNOTATIONS.md.
 */
export type AnnotationPart = {
  blockId: string;
  /** The block's version when the annotation was made. Informational: the quote, not the version, finds the place again. */
  blockVersion: number;
  /** The words the annotation is on, whitespace collapsed. Absent: the annotation is on the block as a whole. */
  quote?: string;
  /** Up to `ANNOTATION_LIMITS.context` characters before and after the quote, to tell apart a quote that occurs twice. */
  prefix?: string;
  suffix?: string;
};
export type AnnotationReply = { id: string; author: Actor; text: string; createdAt: string };
export type AnnotationStatus = 'open' | 'resolved';
export type AnnotationRecord = {
  id: string;
  documentId: string;
  /** One part for a passage or a block; several when the selection ran across blocks. */
  parts: AnnotationPart[];
  author: Actor;
  /** The comment, in the author's own words. */
  body: string;
  /** Replies in the thread, oldest first. */
  replies: AnnotationReply[];
  status: AnnotationStatus;
  createdAt: string;
  updatedAt: string;
  /** The document revision the annotation was made on. */
  revision: number;
  resolved?: { by: Actor; at: string };
  /**
   * Whether the annotation rides with the person's next message to an assistant (the host's chat reads `box.pending()`). On by
   * default for an annotation a person makes, off for an agent's. A person turns it off to keep a note to themselves.
   */
  queued: boolean;
  /** When it last went to an assistant with a message. An annotation is sent once; reopening or editing it queues it again. */
  sentAt?: string;
};

export const ANNOTATION_LIMITS = Object.freeze({ body: 4000, quote: 1000, context: 32, parts: 20, replies: 100, maxRecords: 1000, page: 100 });

// ---------------------------------------------------------------------------------------------------- locating
/** Whitespace runs become one space, so a quote selected on screen matches the block text however the lines were broken. */
export function normalizeQuoteText(text: string): string { return text.replace(/\s+/g, ' '); }

/**
 * Where `quote` is in `text` (both already normalized), as a half-open range. A quote that occurs more than once is told apart by the
 * text just before and after it; when that does not decide, the first occurrence wins. Pure: the UI uses the same function to find the
 * words in the rendered page, so both sides agree on the place.
 */
export function findQuote(text: string, quote: string, prefix = '', suffix = ''): { start: number; end: number } | null {
  if (!quote) return null;
  const hits: number[] = [];
  for (let at = text.indexOf(quote); at !== -1 && hits.length < 200; at = text.indexOf(quote, at + 1)) hits.push(at);
  if (hits.length === 0) return null;
  let best = hits[0]!, bestScore = -1;
  for (const start of hits) {
    const end = start + quote.length;
    let score = 0;
    for (let n = 1; n <= prefix.length && start - n >= 0 && text[start - n] === prefix[prefix.length - n]; n++) score++;
    for (let n = 0; n < suffix.length && end + n < text.length && text[end + n] === suffix[n]; n++) score++;
    if (score > bestScore) { best = start; bestScore = score; }
  }
  return { start: best, end: best + quote.length };
}

/**
 * How one part of an annotation relates to the document as it is now:
 * `ok` the block is there and holds the quote (or the part is on a whole block);
 * `moved` the block is gone or no longer holds the quote, but the quote occurs once elsewhere, so the annotation follows it;
 * `edited` the block is there but the quoted words are not (someone rewrote them): the annotation stays on the block;
 * `orphaned` the block is gone and the words are nowhere: the annotation has no place.
 */
export type AnchorState = 'ok' | 'moved' | 'edited' | 'orphaned';
export type LocatedPart = {
  /** The part as stored. */
  part: AnnotationPart;
  state: AnchorState;
  /** The block it is on now (the stored one unless `moved`); absent when `orphaned`. */
  blockId?: string;
  /** The range of the quote in the normalized text of that block, when it was found. */
  start?: number;
  end?: number;
};

/** Finds each part of `record` in `document`. Pure, synchronous and DOM-free. */
export function locateAnnotation(document: Pick<ResearchDocument, 'blocks'>, record: Pick<AnnotationRecord, 'parts'>): LocatedPart[] {
  let all: { id: string; text: string }[] | undefined;
  return record.parts.map((part): LocatedPart => {
    const block = getBlock(document, part.blockId);
    if (block && !part.quote) return { part, state: 'ok', blockId: block.id };
    if (block && part.quote) {
      const found = findQuote(normalizeQuoteText(blockText(block)), part.quote, part.prefix, part.suffix);
      if (found) return { part, state: 'ok', blockId: block.id, ...found };
    }
    if (part.quote) {
      all ??= orderedBlocks(document).map(entry => ({ id: entry.id, text: normalizeQuoteText(blockText(entry)) }));
      const hits = all.flatMap(entry => { const found = findQuote(entry.text, part.quote!, part.prefix, part.suffix); return found && entry.text.split(part.quote!).length === 2 ? [{ id: entry.id, ...found }] : []; });
      if (hits.length === 1) return { part, state: 'moved', blockId: hits[0]!.id, start: hits[0]!.start, end: hits[0]!.end };
    }
    return block ? { part, state: 'edited', blockId: block.id } : { part, state: 'orphaned' };
  });
}

// ---------------------------------------------------------------------------------------------------- the box
export type AnnotationPartInput = { blockId: string; quote?: string; prefix?: string; suffix?: string };
export type AddAnnotationInput = { parts: readonly AnnotationPartInput[]; body: string; author: Actor; /** Default: true for a person, false otherwise. */ queued?: boolean };
export type AnnotationResult<T = AnnotationRecord> = { ok: true; value: T } | { ok: false; issues: EditorIssue[] };
export type AnnotationFilter = { status?: AnnotationStatus; authorKind?: Actor['kind']; blockId?: string; queued?: boolean };
export type AnnotationBoxOptions = {
  /** Records to start with: a `snapshot()` the host saved. Anything that is not a well-formed record is dropped. */
  initial?: readonly AnnotationRecord[];
  /** Who may resolve, reopen or delete an annotation that is not their own. Default: a person (`kind: 'human'`). */
  canModerate?: (actor: Actor) => boolean;
  /** Records at most. Default 1000; a further annotation is refused until some are deleted. */
  maxRecords?: number;
  now?: () => string;
  newId?: () => string;
};
export interface AnnotationBox {
  readonly service: ReportService | AsyncReportService;
  get(id: string): AnnotationRecord | undefined;
  /** Copies of the records, oldest first. */
  list(filter?: AnnotationFilter): AnnotationRecord[];
  /** `add` checks the parts against `document`, which the caller has read (an editor's snapshot, or `await service.read()`). */
  add(document: ResearchDocument, input: AddAnnotationInput): AnnotationResult;
  reply(id: string, author: Actor, text: string): AnnotationResult;
  /** Resolve (`true`) or reopen (`false`). A person, the annotation's author, or `canModerate`. */
  setResolved(id: string, actor: Actor, resolved: boolean): AnnotationResult;
  /** Change the comment. Its author only. Queues it again. */
  edit(id: string, actor: Actor, body: string): AnnotationResult;
  setQueued(id: string, queued: boolean): AnnotationResult;
  remove(id: string, actor: Actor): AnnotationResult<{ id: string }>;
  /** Annotations to send with the next message: queued, open, made by a person, not yet sent. */
  pending(): AnnotationRecord[];
  /** Record that these went out with a message. Unknown ids are skipped. */
  markSent(ids: readonly string[], at?: string): void;
  /** Remove every annotation (for a host that swaps the document). */
  clear(): void;
  /**
   * Take in records that changed somewhere else (another tab, a person, an agent working on a server): a host that keeps annotations
   * on a server calls this with what it loaded. A record the box does not have is added; one it has is replaced when the incoming
   * `updatedAt` is later (this box's own `queued` and `sentAt` stay, they are about this person's next message). A malformed record is
   * skipped. With `prune: true` the incoming list is the whole truth and a record that is not in it is removed. One change event for the lot.
   */
  merge(incoming: readonly AnnotationRecord[], options?: { prune?: boolean }): { added: number; updated: number; removed: number };
  /** What to save. Pass it back as `initial`. */
  snapshot(): AnnotationRecord[];
  /** Called after every change. A listener that throws is ignored. Returns the unsubscribe function. */
  subscribe(listener: () => void): () => void;
}

const bad = (message: string, hint: string, path?: string, code: EditorIssue['code'] = 'validation'): { ok: false; issues: EditorIssue[] } => ({ ok: false, issues: [{ code, message, hint, ...(path ? { path } : {}) }] });
const sameActor = (a: Actor, b: Actor): boolean => a.id === b.id && a.kind === b.kind;
const isActor = (value: unknown): value is Actor => typeof value === 'object' && value !== null && typeof (value as Actor).id === 'string' && ['human', 'agent', 'system'].includes((value as Actor).kind);
const clean = (text: string): string => text.replace(/\r\n?/g, '\n').trim();

function wellFormed(value: unknown): value is AnnotationRecord {
  if (typeof value !== 'object' || value === null) return false;
  const r = value as Record<string, unknown>;
  return typeof r.id === 'string' && typeof r.documentId === 'string' && typeof r.body === 'string' && isActor(r.author) && Array.isArray(r.parts) && r.parts.length > 0
    && r.parts.every(part => typeof part === 'object' && part !== null && typeof (part as AnnotationPart).blockId === 'string' && (((part as AnnotationPart).quote ?? '') === '' || typeof (part as AnnotationPart).quote === 'string'))
    && Array.isArray(r.replies) && r.replies.every(reply => typeof reply === 'object' && reply !== null && typeof (reply as AnnotationReply).text === 'string' && isActor((reply as AnnotationReply).author))
    && (r.status === 'open' || r.status === 'resolved') && typeof r.createdAt === 'string' && typeof r.updatedAt === 'string' && typeof r.revision === 'number' && typeof r.queued === 'boolean';
}

let counter = 0;
const randomId = (): string => {
  const uuid = (globalThis.crypto as { randomUUID?: () => string } | undefined)?.randomUUID?.();
  return `ann_${uuid ? uuid.replace(/-/g, '').slice(0, 16) : `${Date.now().toString(36)}${(counter++).toString(36)}${Math.random().toString(36).slice(2, 8)}`}`;
};

/** The box for one document. Pass the same service to the transport, so the annotations and the document agree. */
export function createAnnotationBox(service: ReportService | AsyncReportService, options: AnnotationBoxOptions = {}): AnnotationBox {
  if (options.canModerate !== undefined && typeof options.canModerate !== 'function') throw new TypeError('canModerate must be a function (actor) => boolean.');
  const maxRecords = options.maxRecords ?? ANNOTATION_LIMITS.maxRecords;
  if (!Number.isSafeInteger(maxRecords) || maxRecords < 1 || maxRecords > 100_000) throw new TypeError('maxRecords must be a whole number from 1 to 100000.');
  const now = options.now ?? (() => new Date().toISOString()), newId = options.newId ?? randomId;
  const canModerate = options.canModerate ?? ((actor: Actor) => actor.kind === 'human');
  const records = new Map<string, AnnotationRecord>(), listeners = new Set<() => void>();
  for (const entry of options.initial ?? []) if (wellFormed(entry)) records.set(entry.id, copySidecar(entry));
  const changed = (): void => { for (const listener of [...listeners]) { try { listener(); } catch { /* a listener cannot break a change */ } } };
  const copy = copySidecar;
  const missing = (id: string) => bad(`No annotation "${id}".`, 'list_annotations shows the ones that exist. A restarted server forgets annotations it did not save.', 'input.annotationId', 'not-found');
  const mayModify = (actor: Actor, record: AnnotationRecord): boolean => sameActor(actor, record.author) || canModerate(actor);
  const refuse = (actor: Actor, record: AnnotationRecord, what: string) => bad(`${actor.id} may not ${what} an annotation by ${record.author.id}.`, 'Only its author, or a person, can. Add a reply instead.', 'actor');

  const box: AnnotationBox = {
    service,
    get: id => { const record = records.get(id); return record ? copy(record) : undefined; },
    list: filter => [...records.values()]
      .filter(r => (!filter?.status || r.status === filter.status) && (!filter?.authorKind || r.author.kind === filter.authorKind) && (!filter?.blockId || r.parts.some(p => p.blockId === filter.blockId)) && (filter?.queued === undefined || r.queued === filter.queued))
      .map(copy),
    add(document, input) {
      if (!isActor(input.author)) return bad('An annotation needs an author.', 'Pass the actor ({ id, kind }) that makes it.', 'author');
      const body = clean(input.body ?? '');
      if (!body) return bad('An annotation needs a comment.', 'Write what you want to say about this place.', 'body');
      if (body.length > ANNOTATION_LIMITS.body) return bad(`The comment is ${body.length} characters; the limit is ${ANNOTATION_LIMITS.body}.`, 'Shorten it, or split it into replies.', 'body');
      if (!Array.isArray(input.parts) || input.parts.length === 0) return bad('An annotation needs a place.', 'Name a block, with a quote from it for a passage.', 'parts');
      if (input.parts.length > ANNOTATION_LIMITS.parts) return bad(`An annotation spans at most ${ANNOTATION_LIMITS.parts} blocks.`, 'Annotate a smaller selection, or make several annotations.', 'parts');
      if (records.size >= maxRecords) return bad(`There are already ${maxRecords} annotations.`, 'Delete some that are resolved, then add again.', 'input');
      const parts: AnnotationPart[] = [];
      for (const [index, entry] of input.parts.entries()) {
        const at = `parts[${index}]`, block = getBlock(document, entry.blockId);
        if (!block) return bad(`There is no block "${entry.blockId}".`, 'Read the document (outline or blocks) for the current block ids.', `${at}.blockId`, 'not-found');
        const quote = entry.quote === undefined ? '' : normalizeQuoteText(entry.quote).trim();
        const part: AnnotationPart = { blockId: block.id, blockVersion: block.version };
        if (quote) {
          if (quote.length > ANNOTATION_LIMITS.quote) return bad(`The quote is ${quote.length} characters; the limit is ${ANNOTATION_LIMITS.quote}.`, 'Quote the few words the comment is about, not the whole passage.', `${at}.quote`);
          const text = normalizeQuoteText(blockText(block)), found = findQuote(text, quote, entry.prefix ?? '', entry.suffix ?? '');
          if (!found) return bad(`The block "${block.id}" does not contain this quote: "${quote.slice(0, 80)}".`, 'Copy the words exactly as the block has them (read it with get_block), or leave quote out to comment on the whole block.', `${at}.quote`);
          part.quote = quote;
          // The context is taken from the block itself, so a caller never has to guess it and it always matches the place found.
          const before = text.slice(Math.max(0, found.start - ANNOTATION_LIMITS.context), found.start), after = text.slice(found.end, found.end + ANNOTATION_LIMITS.context);
          if (before) part.prefix = before;
          if (after) part.suffix = after;
        }
        parts.push(part);
      }
      const at = now(), record: AnnotationRecord = {
        id: newId(), documentId: document.id, parts, author: copy(input.author), body, replies: [], status: 'open', createdAt: at, updatedAt: at, revision: document.revision,
        queued: input.queued ?? input.author.kind === 'human',
      };
      records.set(record.id, record); changed();
      return { ok: true, value: copy(record) };
    },
    reply(id, author, text) {
      const record = records.get(id);
      if (!record) return missing(id);
      if (!isActor(author)) return bad('A reply needs an author.', 'Pass the actor ({ id, kind }) that replies.', 'author');
      const body = clean(text ?? '');
      if (!body) return bad('A reply needs text.', 'Write the reply.', 'text');
      if (body.length > ANNOTATION_LIMITS.body) return bad(`The reply is ${body.length} characters; the limit is ${ANNOTATION_LIMITS.body}.`, 'Shorten it.', 'text');
      if (record.replies.length >= ANNOTATION_LIMITS.replies) return bad(`The thread already has ${ANNOTATION_LIMITS.replies} replies.`, 'Start a new annotation.', 'input');
      const at = now();
      record.replies.push({ id: newId(), author: copy(author), text: body, createdAt: at }); record.updatedAt = at;
      // A person's reply is something the assistant has not seen yet; an agent's reply is addressed to the person.
      if (author.kind === 'human' && record.status === 'open') { record.queued = true; delete record.sentAt; }
      changed();
      return { ok: true, value: copy(record) };
    },
    setResolved(id, actor, resolved) {
      const record = records.get(id);
      if (!record) return missing(id);
      if (!isActor(actor)) return bad('Resolving needs an actor.', 'Pass the actor ({ id, kind }) that does it.', 'actor');
      if (!mayModify(actor, record)) return refuse(actor, record, resolved ? 'resolve' : 'reopen');
      if ((record.status === 'resolved') === resolved) return { ok: true, value: copy(record) };
      const at = now();
      record.status = resolved ? 'resolved' : 'open'; record.updatedAt = at;
      if (resolved) record.resolved = { by: copy(actor), at }; else { delete record.resolved; if (record.author.kind === 'human') { record.queued = true; delete record.sentAt; } }
      changed();
      return { ok: true, value: copy(record) };
    },
    edit(id, actor, body) {
      const record = records.get(id);
      if (!record) return missing(id);
      if (!sameActor(actor, record.author)) return bad(`${actor.id} did not write this annotation.`, 'Only the author can change the comment. Add a reply instead.', 'actor');
      const text = clean(body ?? '');
      if (!text) return bad('An annotation needs a comment.', 'Write what you want to say, or delete the annotation.', 'body');
      if (text.length > ANNOTATION_LIMITS.body) return bad(`The comment is ${text.length} characters; the limit is ${ANNOTATION_LIMITS.body}.`, 'Shorten it.', 'body');
      record.body = text; record.updatedAt = now();
      if (record.author.kind === 'human') { record.queued = true; delete record.sentAt; }
      changed();
      return { ok: true, value: copy(record) };
    },
    setQueued(id, queued) {
      const record = records.get(id);
      if (!record) return missing(id);
      if (record.queued !== queued) { record.queued = queued; if (queued) delete record.sentAt; changed(); }
      return { ok: true, value: copy(record) };
    },
    remove(id, actor) {
      const record = records.get(id);
      if (!record) return missing(id);
      if (!isActor(actor)) return bad('Deleting needs an actor.', 'Pass the actor ({ id, kind }) that does it.', 'actor');
      if (!mayModify(actor, record)) return refuse(actor, record, 'delete');
      records.delete(id); changed();
      return { ok: true, value: { id } };
    },
    pending: () => [...records.values()].filter(r => r.queued && r.status === 'open' && r.author.kind === 'human' && r.sentAt === undefined).map(copy),
    markSent(ids, at = now()) {
      let any = false;
      for (const id of ids) { const record = records.get(id); if (record) { record.sentAt = at; any = true; } }
      if (any) changed();
    },
    clear() { if (records.size) { records.clear(); changed(); } },
    merge(incoming, options) {
      const result = { added: 0, updated: 0, removed: 0 }, seen = new Set<string>();
      for (const entry of incoming ?? []) {
        if (!wellFormed(entry)) continue;
        seen.add(entry.id);
        const local = records.get(entry.id);
        if (!local) {
          if (records.size >= maxRecords) continue;
          records.set(entry.id, copySidecar(entry)); result.added++;
        } else if (Date.parse(entry.updatedAt) > Date.parse(local.updatedAt)) {
          const next = copySidecar(entry); next.queued = local.queued;
          if (local.sentAt === undefined) delete next.sentAt; else next.sentAt = local.sentAt;
          records.set(entry.id, next); result.updated++;
        }
      }
      if (options?.prune) for (const id of [...records.keys()]) if (!seen.has(id)) { records.delete(id); result.removed++; }
      if (result.added || result.updated || result.removed) changed();
      return result;
    },
    snapshot: () => [...records.values()].map(copy),
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
  };
  return box;
}

// ---------------------------------------------------------------------------------------------------- context for the next prompt
/**
 * What a person pinned, as the context of their next message to an assistant. The shape is structurally Super Chat's `AnnotationClip`
 * (`@supersolutions/super-chat-core`), so a chat host hands it to its composer as it is; this package does not depend on Super Chat.
 */
export type AnnotationClipLike = {
  kind: 'annotations'; id: string; docId: string; title: string; revision?: number;
  marks: { id: string; note: string; quote?: string; blockId?: string; author?: string; replies?: { author?: string; text: string }[] }[];
};
/** The annotations waiting to go with the next message (`box.pending()`) as one clip, or null when there are none. */
export function pendingAnnotationClip(box: AnnotationBox, document: Pick<ResearchDocument, 'id' | 'title' | 'revision'>): AnnotationClipLike | null {
  const pending = box.pending();
  if (!pending.length) return null;
  return {
    kind: 'annotations', id: document.id, docId: document.id, title: document.title, revision: document.revision,
    marks: pending.map(record => {
      const quote = record.parts.map(part => part.quote).filter((text): text is string => !!text).join(' … ');
      const blockId = record.parts[0]?.blockId;
      return { id: record.id, note: record.body, ...(quote ? { quote } : {}), ...(blockId ? { blockId } : {}), author: record.author.id, ...(record.replies.length ? { replies: record.replies.map(reply => ({ author: reply.author.id, text: reply.text })) } : {}) };
    }),
  };
}
/** Marks the annotations of a clip (made by `pendingAnnotationClip`) as sent: the chat calls it when the message goes out. */
export const markClipSent = (box: AnnotationBox, clip: { marks: readonly { id: string }[] }): void => box.markSent(clip.marks.map(mark => mark.id));
/** The user took the chip off the composer: the annotations stay, and stop riding with the next message. */
export function dropClip(box: AnnotationBox, clip: { marks: readonly { id: string }[] }): void { for (const mark of clip.marks) box.setQueued(mark.id, false); }

// ---------------------------------------------------------------------------------------------------- actions
const idS: Schema = { type: 'string', minLength: 1, maxLength: 128, pattern: '^[A-Za-z0-9][A-Za-z0-9._:-]*$', description: 'Letters, digits and . _ : - ; starts with a letter or digit.' };
const objectOf = (properties: Record<string, Schema>, required: string[] = []): Schema => ({ type: 'object', properties, required, additionalProperties: false });
const failure = (revision: number, issues: EditorIssue[]): AgentActionResult => ({ ok: false, issues: withHints(issues), currentRevision: revision });
const revisionOf = async (box: AnnotationBox): Promise<number> => { try { return (await box.service.read()).revision; } catch { return 0; } };
const prepare = (schema: Schema, input: unknown): Record<string, unknown> => {
  const value = plainCopy(input ?? {}, 'input');
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new InputIssue({ code: 'validation', message: 'Input must be a JSON object.', hint: 'Send the arguments as an object.', path: 'input' });
  check(schema, value, 'input');
  return value as Record<string, unknown>;
};
const invalid = (revision: number, error: unknown): AgentActionResult => failure(revision, [error instanceof InputIssue ? error.issue : { code: 'validation', message: 'The action could not be completed safely.', hint: 'Check the input against the action schema and retry.' }]);

/** One annotation as an agent reads it: the thread, and where its place is in the document now. */
function describe(record: AnnotationRecord, document: ResearchDocument): Record<string, unknown> {
  const located = locateAnnotation(document, record);
  return {
    annotationId: record.id, status: record.status, author: record.author, body: record.body, createdAt: record.createdAt, updatedAt: record.updatedAt, madeAtRevision: record.revision,
    ...(record.resolved ? { resolved: record.resolved } : {}),
    places: located.map(entry => ({
      ...(entry.blockId ? { blockId: entry.blockId } : { blockId: entry.part.blockId }), state: entry.state,
      ...(entry.part.quote ? { quote: entry.part.quote } : {}),
      ...(entry.state === 'moved' ? { movedFrom: entry.part.blockId } : {}),
      ...(entry.state === 'edited' ? { note: 'The quoted words were edited; the annotation stays on the block.' } : entry.state === 'orphaned' ? { note: 'The block and the quoted words are gone.' } : {}),
    })),
    replies: record.replies.map(reply => ({ replyId: reply.id, author: reply.author, text: reply.text, createdAt: reply.createdAt })),
  };
}

/**
 * `add_annotation`, `list_annotations`, `reply_annotation`, `resolve_annotation` and `delete_annotation` for a box, to pass to a
 * transport in its `actions` list:
 *
 *     const box = createAnnotationBox(service);
 *     createHttpHandler(service, { actions: [...AGENT_ACTIONS, ...annotationActions(box)] });
 *
 * An agent reads the annotations people left, answers them, adds its own and resolves what it dealt with. None of it changes the
 * document, so a read-only endpoint serves the five too (`readOnlyOk`). The author of an annotation is the call's actor.
 */
export function annotationActions(box: AnnotationBox): readonly TransportAction[] { return annotationActionsFor(() => box); }

/**
 * The same five actions for a host that serves several documents and keeps one box for each (a chat plugin, a multi-document server):
 * `boxOf` is called with the service the action runs on and returns that document's box. `annotationActions(box)` is this with one box.
 */
export function annotationActionsFor(boxOf: (service: ReportService) => AnnotationBox): readonly TransportAction[] {
  const author = (context: AgentActionContext): Actor => context.actor ?? { id: 'agent', kind: 'agent' };
  const unwrap = <T>(revision: number, result: AnnotationResult<T>, done: (value: T) => Record<string, unknown>): AgentActionResult => result.ok ? { ok: true, revision, ...done(result.value) } : failure(revision, result.issues);
  const partSchema = objectOf({
    blockId: { ...idS, description: 'The block the comment is on (from the outline or get_block).' },
    quote: { type: 'string', minLength: 1, maxLength: ANNOTATION_LIMITS.quote, description: 'The words in that block the comment is about, copied exactly (spaces and line breaks do not matter). Leave out to comment on the whole block.' },
  }, ['blockId']);
  const add: TransportAction = Object.freeze({
    name: 'add_annotation', title: 'Comment on a place in the document',
    description: 'Pin a comment on a passage or a block, like a margin comment. The document itself does not change, and annotations are never part of an export. Name the block (blockId) and, for a passage, the exact words (quote) from that block. One annotation can have several places when the comment is about passages in different blocks. Use it to flag a question, a missing source or a doubt for the person, rather than editing the text. The call is refused when the block does not exist or does not contain the quote: read the block again and copy the words exactly. Returns annotationId; people reply and resolve it.',
    access: 'write' as const, readOnlyOk: true, destructive: false, idempotent: false,
    inputSchema: objectOf({ anchors: { type: 'array', minItems: 1, maxItems: ANNOTATION_LIMITS.parts, items: partSchema, description: 'The place or places the comment is on.' }, body: { type: 'string', minLength: 1, maxLength: ANNOTATION_LIMITS.body, description: 'The comment.' } }, ['anchors', 'body']),
    async run(service, input, context: AgentActionContext = {}) {
      const box = boxOf(service);
      let values: Record<string, unknown>;
      try { values = prepare(this.inputSchema, input); } catch (error) { return invalid(await revisionOf(box), error); }
      const document = await box.service.read();
      return unwrap(document.revision, box.add(document, { parts: values.anchors as AnnotationPartInput[], body: values.body as string, author: author(context) }), record => describe(record, document));
    },
  });
  const list: TransportAction = Object.freeze({
    name: 'list_annotations', title: 'List the annotations on the document',
    description: 'List the comments pinned on the document, oldest first, each with its thread and where its place is now: state "ok" (the words are where they were), "moved" (the passage moved to another block), "edited" (the quoted words were rewritten; the comment stays on the block) or "orphaned" (the place is gone). status defaults to "open". Pass annotationId for one annotation, or blockId for the ones on a block. Read-only. Annotations are not part of the document text.',
    access: 'read' as const, destructive: false, idempotent: true,
    inputSchema: objectOf({
      annotationId: { ...idS, description: 'Only this annotation.' }, blockId: { ...idS, description: 'Only annotations on this block.' },
      status: { enum: ['open', 'resolved', 'all'], description: 'Default "open".' }, author: { enum: ['human', 'agent', 'all'], description: 'Default "all".' },
      limit: { type: 'integer', minimum: 1, maximum: ANNOTATION_LIMITS.page }, offset: { type: 'integer', minimum: 0 },
    }),
    async run(service, input) {
      const box = boxOf(service);
      let values: Record<string, unknown>;
      try { values = prepare(this.inputSchema, input); } catch (error) { return invalid(await revisionOf(box), error); }
      const document = await box.service.read();
      if (typeof values.annotationId === 'string') {
        const record = box.get(values.annotationId);
        return record ? { ok: true, revision: document.revision, total: 1, offset: 0, count: 1, annotations: [describe(record, document)] } : failure(document.revision, [{ code: 'not-found', message: `No annotation "${values.annotationId}".`, path: 'input.annotationId', hint: 'list_annotations without annotationId shows the ones that exist.' }]);
      }
      const status = (values.status as string | undefined) ?? 'open', authorKind = (values.author as string | undefined) ?? 'all';
      const matching = box.list({
        ...(status === 'all' ? {} : { status: status as AnnotationStatus }), ...(authorKind === 'all' ? {} : { authorKind: authorKind as Actor['kind'] }), ...(typeof values.blockId === 'string' ? { blockId: values.blockId } : {}),
      });
      const offset = (values.offset as number | undefined) ?? 0, limit = (values.limit as number | undefined) ?? 50, page = matching.slice(offset, offset + limit);
      return { ok: true, revision: document.revision, total: matching.length, offset, count: page.length, ...(offset + page.length < matching.length ? { truncated: true } : {}), annotations: page.map(record => describe(record, document)) };
    },
  });
  const reply: TransportAction = Object.freeze({
    name: 'reply_annotation', title: 'Reply to an annotation',
    description: 'Add a reply to an annotation\'s thread: answer the question, say what you changed, or ask back. Does not change the document and does not resolve the annotation (use resolve_annotation when it is dealt with).',
    access: 'write' as const, readOnlyOk: true, destructive: false, idempotent: false,
    inputSchema: objectOf({ annotationId: { ...idS, description: 'From list_annotations.' }, text: { type: 'string', minLength: 1, maxLength: ANNOTATION_LIMITS.body } }, ['annotationId', 'text']),
    async run(service, input, context: AgentActionContext = {}) {
      const box = boxOf(service);
      let values: Record<string, unknown>;
      try { values = prepare(this.inputSchema, input); } catch (error) { return invalid(await revisionOf(box), error); }
      const document = await box.service.read();
      return unwrap(document.revision, box.reply(values.annotationId as string, author(context), values.text as string), record => describe(record, document));
    },
  });
  const resolve: TransportAction = Object.freeze({
    name: 'resolve_annotation', title: 'Resolve or reopen an annotation',
    description: 'Mark an annotation dealt with (resolved: true, the default) or open it again (resolved: false). You can resolve your own annotations; to close one a person made, reply and let them resolve it. Resolved annotations drop out of list_annotations unless status is "resolved" or "all".',
    access: 'write' as const, readOnlyOk: true, destructive: false, idempotent: true,
    inputSchema: objectOf({ annotationId: { ...idS, description: 'From list_annotations.' }, resolved: { type: 'boolean', description: 'Default true.' } }, ['annotationId']),
    async run(service, input, context: AgentActionContext = {}) {
      const box = boxOf(service);
      let values: Record<string, unknown>;
      try { values = prepare(this.inputSchema, input); } catch (error) { return invalid(await revisionOf(box), error); }
      const document = await box.service.read();
      return unwrap(document.revision, box.setResolved(values.annotationId as string, author(context), values.resolved !== false), record => describe(record, document));
    },
  });
  const remove: TransportAction = Object.freeze({
    name: 'delete_annotation', title: 'Delete an annotation',
    description: 'Delete an annotation and its thread. Only for your own annotations (or when a person asks); to finish with a comment, resolve it instead, so the thread stays readable.',
    access: 'write' as const, readOnlyOk: true, destructive: true, idempotent: true,
    inputSchema: objectOf({ annotationId: { ...idS, description: 'From list_annotations.' } }, ['annotationId']),
    async run(service, input, context: AgentActionContext = {}) {
      const box = boxOf(service);
      let values: Record<string, unknown>;
      try { values = prepare(this.inputSchema, input); } catch (error) { return invalid(await revisionOf(box), error); }
      const revision = await revisionOf(box), id = values.annotationId as string;
      if (!box.get(id)) return { ok: true, revision, duplicate: true, annotationId: id, deleted: true };
      return unwrap(revision, box.remove(id, author(context)), () => ({ annotationId: id, deleted: true }));
    },
  });
  return Object.freeze([add, list, reply, resolve, remove]);
}
