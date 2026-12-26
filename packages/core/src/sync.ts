// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC

/**
 * Keeps a sidecar box (annotations, fields) and a host's store in step while a document is open: what changes here is sent a moment
 * later, one request at a time, and what changes elsewhere is taken in on a timer and when the page comes back into view.
 *
 * The store is the host's: three functions, already bound to one document. The sync holds no document and calls no server of its own.
 */

/** What a box holds: anything with an id and a time of last change. `AnnotationRecord` and `FieldRecord` are both this. */
export type SidecarRecord = { id: string; updatedAt: string };

/** The part of `AnnotationBox` and `FieldBox` the sync uses. */
export type SidecarBox<T extends SidecarRecord> = {
  snapshot(): T[];
  merge(incoming: readonly T[], options?: { prune?: boolean }): unknown;
  subscribe(listener: () => void): () => void;
};

/**
 * A failed call may throw anything. An object with a numeric `status` (an HTTP status) is read: 404 from `list` or `put` means the
 * document is gone and the sync ends; 404 from `remove` means it is already removed; other 4xx (except 401, 408, 425 and 429) are a
 * refusal, so the same record is not sent again until it changes. Everything else is tried again at the next change or poll.
 */
export type SidecarStore<T extends SidecarRecord> = {
  list(): Promise<readonly T[]>;
  /** Creates or replaces one record. Return the record as stored when the store may add to it (a reply this page had not seen). */
  put(record: T): Promise<T | void>;
  remove(id: string): Promise<void>;
};

export type SidecarSyncFailure = { operation: 'list' | 'put' | 'remove'; id?: string; error: unknown };

/** The part of `document` the sync uses to learn that the page is visible again. */
export type SidecarPage = {
  visibilityState: string;
  addEventListener(type: 'visibilitychange', listener: () => void): void;
  removeEventListener(type: 'visibilitychange', listener: () => void): void;
};

export type SidecarTimers = {
  setTimeout(run: () => void, ms: number): unknown;
  clearTimeout(id: unknown): void;
  setInterval(run: () => void, ms: number): unknown;
  clearInterval(id: unknown): void;
};

export type SidecarSyncOptions = {
  /** A change is sent this long after the last one. Default 500. */
  debounceMs?: number;
  /** The store is read again this often while the page is visible. Default 10000; 0 turns the timer off. */
  pollMs?: number;
  /**
   * Record keys that belong to this page only: never compared, so changing one sends nothing. Default `['queued', 'sentAt']`, the
   * annotation box's "send with my next message" state.
   */
  localKeys?: readonly string[];
  /** Every failed call. Without it failures are silent apart from being retried. */
  onError?: (failure: SidecarSyncFailure) => void;
  /** Default: the browser's `document`, when there is one. `null` to ignore visibility. */
  page?: SidecarPage | null;
  /** For tests. */
  timers?: SidecarTimers;
};

export interface SidecarSync {
  /** Read the store, then watch the box and the clock. A no-op while already started. */
  start(): void;
  /** Stop watching and send what has not been sent. Resolves when that is done. */
  stop(): Promise<void>;
  /** Read the store now and take in what is new there. */
  refresh(): Promise<void>;
  /** Send what has changed now. */
  flush(): Promise<void>;
}

const RETRIED = new Set([401, 408, 425, 429]);
const statusOf = (error: unknown): number | undefined =>
  typeof error === 'object' && error !== null && typeof (error as { status?: unknown }).status === 'number' ? (error as { status: number }).status : undefined;

/** The same text for the same content, whatever order a server or database returns the keys in. */
function textOf(record: object, localKeys: ReadonlySet<string>): string {
  const sorted = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(sorted);
    if (typeof value !== 'object' || value === null) return value;
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([key, entry]) => [key, sorted(entry)]));
  };
  return JSON.stringify(sorted(Object.fromEntries(Object.entries(record).filter(([key]) => !localKeys.has(key)))));
}

export function createSidecarSync<T extends SidecarRecord>(box: SidecarBox<T>, store: SidecarStore<T>, options: SidecarSyncOptions = {}): SidecarSync {
  const debounceMs = options.debounceMs ?? 500, pollMs = options.pollMs ?? 10_000;
  const localKeys = new Set(options.localKeys ?? ['queued', 'sentAt']);
  // Wrapped, not passed as they are: a browser's timers throw "Illegal invocation" when called as methods of another object.
  const timers: SidecarTimers = options.timers ?? {
    setTimeout: (run, ms) => setTimeout(run, ms), clearTimeout: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
    setInterval: (run, ms) => setInterval(run, ms), clearInterval: (id) => clearInterval(id as ReturnType<typeof setInterval>),
  };
  const page = options.page === undefined ? (globalThis as { document?: SidecarPage }).document ?? null : options.page;
  const text = (record: T): string => textOf(record, localKeys);
  const current = (id: string): T | undefined => box.snapshot().find((record) => record.id === id);

  /** What the store is known to have, by id. */
  let known = new Map<string, string>();
  /** Records the store refused, as they were then. */
  const refused = new Map<string, string>();
  let loaded = false, gone = false, started = false;
  let unsubscribe: (() => void) | null = null, debounce: unknown = null, poll: unknown = null;
  let chain: Promise<void> = Promise.resolve(), reading: Promise<void> | null = null;

  const report = (failure: SidecarSyncFailure): void => { try { options.onError?.(failure); } catch { /* a listener cannot stop the sync */ } };
  const enqueue = (job: () => Promise<void>): Promise<void> => {
    const next = chain.then(job);
    chain = next.catch(() => undefined);
    return next;
  };
  const schedule = (): void => {
    // Before the first read, what is here may be what the store has not been asked about yet: wait for it.
    if (!started || !loaded || gone) return;
    if (debounce !== null) timers.clearTimeout(debounce);
    debounce = timers.setTimeout(() => { debounce = null; void flush(); }, debounceMs);
  };

  const read = async (): Promise<void> => {
    if (gone) return;
    let remote: readonly T[];
    try { remote = await store.list(); }
    catch (error) {
      if (statusOf(error) === 404) gone = true;
      report({ operation: 'list', error });
      return;
    }
    const local = box.snapshot();
    const localIds = new Set(local.map((record) => record.id)), remoteIds = new Set(remote.map((record) => record.id));
    // Removed here and not sent yet: it must not come back before the removal goes out.
    const removing = new Set([...known.keys()].filter((id) => !localIds.has(id)));
    // Here and never sent: new on this page, not removed elsewhere.
    const unsent = local.filter((record) => !remoteIds.has(record.id) && !known.has(record.id));
    box.merge([...remote.filter((record) => !removing.has(record.id)), ...unsent], { prune: true });
    const merged = new Map(box.snapshot().map((record) => [record.id, record]));
    const next = new Map<string, string>();
    for (const record of remote) {
      const mine = merged.get(record.id);
      if (removing.has(record.id)) next.set(record.id, known.get(record.id)!);
      // A record the box would not take (malformed, or over its limit) is not listed, so it is never mistaken for one removed here.
      else if (mine) next.set(record.id, text(Date.parse(mine.updatedAt) > Date.parse(record.updatedAt) || text(mine) === text(record) ? record : mine));
    }
    known = next;
    loaded = true;
    schedule();
  };

  const send = async (): Promise<void> => {
    for (const record of box.snapshot()) {
      if (gone) return;
      const sent = text(record);
      if (known.get(record.id) === sent || refused.get(record.id) === sent) continue;
      try {
        const saved = await store.put(record);
        refused.delete(record.id);
        const now = current(record.id);
        // Changed or removed while the request was out: that goes next, so the answer is not merged over it.
        if (!now || text(now) !== sent || !saved) { known.set(record.id, sent); continue; }
        box.merge([saved]);
        known.set(record.id, text(current(record.id) ?? saved));
      } catch (error) {
        const status = statusOf(error);
        if (status === 404) gone = true;
        else if (status !== undefined && status >= 400 && status < 500 && !RETRIED.has(status)) refused.set(record.id, sent);
        report({ operation: 'put', id: record.id, error });
      }
    }
    const here = new Set(box.snapshot().map((record) => record.id));
    for (const id of [...known.keys()]) {
      if (gone) return;
      if (here.has(id)) continue;
      try { await store.remove(id); known.delete(id); }
      catch (error) {
        const status = statusOf(error);
        // Refused: forget that it was removed, so the next read brings it back.
        if (status !== undefined && status >= 400 && status < 500 && !RETRIED.has(status)) known.delete(id);
        if (status !== 404) report({ operation: 'remove', id, error });
      }
    }
  };

  const refresh = (): Promise<void> => {
    reading ??= enqueue(read).finally(() => { reading = null; });
    return reading;
  };
  const flush = (): Promise<void> => enqueue(async () => {
    if (!loaded) await read();
    if (loaded) await send();
  });
  const visible = (): void => { if (page?.visibilityState !== 'hidden') void refresh(); };

  return {
    start() {
      if (started) return;
      started = true;
      unsubscribe = box.subscribe(schedule);
      if (pollMs > 0) poll = timers.setInterval(visible, pollMs);
      page?.addEventListener('visibilitychange', visible);
      void refresh();
    },
    stop() {
      if (!started) return chain;
      started = false;
      unsubscribe?.(); unsubscribe = null;
      if (poll !== null) timers.clearInterval(poll);
      if (debounce !== null) timers.clearTimeout(debounce);
      poll = debounce = null;
      page?.removeEventListener('visibilitychange', visible);
      return flush();
    },
    refresh,
    flush,
  };
}
