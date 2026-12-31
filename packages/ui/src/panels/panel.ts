// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
/** The shared shape of the DOM panels: mount one into an element, change its options with `update`, remove it with `destroy`. */
import { h } from '../editor/dom.js';

export type PanelHandle<P> = {
  /** A wrapper that generates no box; the panel is inside it. */
  readonly element: HTMLElement;
  /** What is given replaces that option; `undefined` puts it back to its default. */
  update(options: Partial<P>): void;
  destroy(): void;
};

const controlKey = (node: Element): string => `${node.tagName}|${node.getAttribute('data-se-key') ?? node.getAttribute('aria-label') ?? node.textContent ?? ''}`;

/** Draws `content` into `wrapper`, keeping keyboard focus on the control that has it. */
export function redraw(wrapper: HTMLElement, content: Node | null): void {
  const active = wrapper.ownerDocument.activeElement;
  const kept = active && wrapper.contains(active) ? controlKey(active) : null;
  if (content) wrapper.replaceChildren(content); else wrapper.replaceChildren();
  if (kept) Array.from(wrapper.querySelectorAll<HTMLElement>('button, a, input, textarea, select')).find((node) => controlKey(node) === kept)?.focus({ preventScroll: true });
}

export function panelWrapper(host: HTMLElement): HTMLElement {
  const wrapper = h(host.ownerDocument, 'div', { style: { display: 'contents' } });
  host.append(wrapper);
  return wrapper;
}

/** A panel that is redrawn whole. `draw` gets the current options; `start` may subscribe and returns how to stop. */
export function panel<P extends object>(host: HTMLElement, initial: P, draw: (options: P, dom: Document) => Node | null, start?: (options: () => P, redraw: () => void) => (() => void) | void): PanelHandle<P> {
  const wrapper = panelWrapper(host);
  let options = initial, destroyed = false, stop: (() => void) | void;
  const render = (): void => { if (!destroyed) redraw(wrapper, draw(options, host.ownerDocument)); };
  render();
  stop = start?.(() => options, render);
  return {
    element: wrapper,
    update(next) {
      if (destroyed) return;
      options = { ...options, ...next };
      render();
    },
    destroy() { if (destroyed) return; destroyed = true; stop?.(); wrapper.remove(); },
  };
}
