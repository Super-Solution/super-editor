// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
/** DOM helpers of the interactive editor and the panels. Text is always set as text nodes, never as markup. */
import { watchTheme } from '../charts/live.js';

export type Child = Node | string | null | undefined | false;
export type Attrs = Record<string, unknown>;

/**
 * Creates an element. `on…` attributes are event listeners, `value`, `checked` and `disabled` are set as properties (after the
 * children, so a select can pick its option), `style` takes an object, `false`/`undefined`/`null` attributes are left out.
 */
export function h<K extends keyof HTMLElementTagNameMap>(document: Document, tag: K, attrs: Attrs = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  const later: [string, unknown][] = [];
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null) continue;
    if (key.startsWith('on') && typeof value === 'function') { node.addEventListener(key.slice(2).toLowerCase(), value as EventListener); continue; }
    if (key === 'value' || key === 'checked' || key === 'disabled') { later.push([key, value]); continue; }
    if (value === false) continue;
    if (key === 'style' && typeof value === 'object') { for (const [name, entry] of Object.entries(value as Record<string, unknown>)) if (entry !== undefined) node.style.setProperty(name, String(entry)); continue; }
    node.setAttribute(key, value === true ? '' : String(value));
  }
  for (const child of children) if (child !== null && child !== undefined && child !== false) node.append(child);
  for (const [key, value] of later) (node as unknown as Record<string, unknown>)[key] = value;
  return node;
}

/** Keeps focus (and the text selection) in the editor when a toolbar or menu is pressed. */
export const keepFocus = (event: Event): void => { event.preventDefault(); };

export type Keyed = { key: string; create(): HTMLElement; update?(node: HTMLElement): void };
export type Slot = { set(next: Keyed | null): HTMLElement | null; readonly node: HTMLElement | null };
/** A place in `parent` that holds at most one element, rebuilt only when its key changes, so focus and typing survive updates. */
export function slot(parent: Node): Slot {
  const anchor = (parent.ownerDocument as Document).createComment('');
  parent.appendChild(anchor);
  let key: string | null = null, node: HTMLElement | null = null;
  return {
    get node() { return node; },
    set(next) {
      if (!next) { node?.remove(); node = null; key = null; return null; }
      if (next.key !== key || !node) {
        const created = next.create();
        node?.remove();
        node = created; key = next.key;
        parent.insertBefore(node, anchor);
      }
      next.update?.(node);
      return node;
    },
  };
}

/** Moves a popup fully into the viewport with a transform, leaving its layout position alone. */
export function keepInViewport(node: HTMLElement, base = ''): void {
  node.style.transform = base;
  const view = node.ownerDocument.defaultView;
  if (!view) return;
  const rect = node.getBoundingClientRect();
  if (rect.height === 0 && rect.width === 0) return;
  const overY = rect.bottom - (view.innerHeight - 8), overX = rect.right - (view.innerWidth - 8);
  const y = overY > 0 ? Math.min(overY, Math.max(0, rect.top - 8)) : 0, x = overX > 0 ? Math.min(overX, Math.max(0, rect.left - 8)) : 0;
  if (x || y) node.style.transform = `${base} translate(${-x}px, ${-y}px)`.trim();
}

/** Where layers drawn with `position: fixed` go: `document.body` by default, an element, or `false` to keep them in place. */
export type PortalContainer = HTMLElement | (() => HTMLElement | null | undefined) | null | undefined | false;

const look = (from: Element, name: string): string | null => from.closest(`[${name}]`)?.getAttribute(name) ?? null;
/**
 * Mounts `node` outside the editor (so an ancestor with a `transform` or `container-type` cannot trap it), inside a wrapper that
 * carries the theme, density, direction and language of `from`. Returns a function that removes it again.
 */
export function portal(from: HTMLElement, node: HTMLElement, container: PortalContainer): () => void {
  if (container === false) { from.append(node); return () => node.remove(); }
  const document = from.ownerDocument;
  const target = (typeof container === 'function' ? container() : container) ?? document.body;
  const wrapper = h(document, 'div', { class: 'super-editor se-portal' }, node);
  const read = (): void => {
    for (const name of ['data-se-theme', 'data-se-density', 'dir', 'lang']) {
      const value = look(from, name);
      if (value === null) wrapper.removeAttribute(name); else wrapper.setAttribute(name, value);
    }
  };
  read();
  const stop = watchTheme(from, read);
  target.append(wrapper);
  return () => { stop(); wrapper.remove(); };
}
