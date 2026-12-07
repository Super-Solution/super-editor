// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC

/** Detached sidecar and preview data in runtimes where the global structured clone is unavailable. */
export function copySidecar<T>(value: T): T {
  if (typeof globalThis.structuredClone === 'function') return globalThis.structuredClone(value);

  const copies = new WeakMap<object, object>();
  const copy = (entry: unknown): unknown => {
    if (typeof entry === 'function' || typeof entry === 'symbol') throw new TypeError('Sidecar data must be serializable.');
    if (entry === null || typeof entry !== 'object') return entry;
    const previous = copies.get(entry);
    if (previous) return previous;
    const isArray = Array.isArray(entry);
    const prototype = Object.getPrototypeOf(entry);
    if (!isArray && prototype !== Object.prototype && prototype !== null) throw new TypeError('Sidecar data must be plain.');

    // Keep absent indexes distinct from explicit undefined values.
    const result = isArray ? new Array<unknown>(entry.length) : {};
    copies.set(entry, result);
    for (const key of Object.keys(entry)) {
      const descriptor = Object.getOwnPropertyDescriptor(entry, key);
      if (!descriptor || !('value' in descriptor)) throw new TypeError('Sidecar data must not contain accessors.');
      Object.defineProperty(result, key, {
        value: copy(descriptor.value), enumerable: true, configurable: true, writable: true,
      });
    }
    return result;
  };
  return copy(value) as T;
}
