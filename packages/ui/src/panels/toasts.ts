// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import type { ApplyResult } from '@supersolutions/super-editor-core';
import { h, portal, type PortalContainer } from '../editor/dom.js';
import { resolveLabels, type PartialLabels } from '../render/labels.js';
import { toastFromApplyResult, type Toast, type ToastInput } from './models.js';

export type ToasterOptions = {
  labels?: PartialLabels | undefined;
  /** Most toasts visible at once; the oldest is dropped. Default 4. */
  max?: number | undefined;
  /** Default lifetime of success, info and warning toasts in ms. Default 5000. */
  duration?: number | undefined;
  /** Where the stack sits. Default `bottom-right`. */
  position?: 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left' | 'bottom-center' | undefined;
  /** Mount the stack under another element than the host, so a transformed ancestor cannot trap it. Left out, it stays in the host. */
  portalContainer?: PortalContainer;
};
export type Toaster = {
  readonly toasts: readonly Toast[];
  show(toast: ToastInput): string;
  success(message: string, options?: Omit<ToastInput, 'message' | 'tone'>): string;
  error(message: string, options?: Omit<ToastInput, 'message' | 'tone'>): string;
  info(message: string, options?: Omit<ToastInput, 'message' | 'tone'>): string;
  warning(message: string, options?: Omit<ToastInput, 'message' | 'tone'>): string;
  /** "This document changed" with a Reload action. */
  conflict(options: { onReload: () => void; message?: string }): string;
  /** Turns a failed `editor.apply` into the right toast. Returns null on success. */
  notifyApplyResult(result: ApplyResult, options?: { onReload?: () => void; successMessage?: string }): string | null;
  dismiss(id: string): void;
  clear(): void;
  update(options: Partial<ToasterOptions>): void;
  destroy(): void;
};

let counter = 0;
type Live = { toast: Toast; node: HTMLElement; timer: ReturnType<typeof setTimeout> | null; remaining: number; started: number };

/** A stack of toasts. Success and info are polite; errors and conflicts are alerts and stay until dismissed. */
export function mountToasts(host: HTMLElement, options: ToasterOptions = {}): Toaster {
  const dom = host.ownerDocument;
  let settings = options, labels = resolveLabels(options.labels), destroyed = false;
  const list = h(dom, 'div', { class: 'se-toast-list' });
  const region = h(dom, 'section', { class: 'se-toasts', role: 'region' }, list);
  const dress = (): void => { region.setAttribute('data-position', settings.position ?? 'bottom-right'); region.setAttribute('aria-label', labels.toasts.region); };
  dress();
  const remove = settings.portalContainer === undefined ? (host.append(region), () => region.remove()) : portal(host, region, settings.portalContainer);
  const live = new Map<string, Live>();
  const stop = (entry: Live): void => { if (entry.timer === null) return; clearTimeout(entry.timer); entry.timer = null; entry.remaining -= Date.now() - entry.started; };
  const run = (entry: Live): void => {
    const sticky = entry.toast.duration === undefined && (entry.toast.tone === 'error' || entry.toast.tone === 'conflict');
    if (sticky || entry.timer !== null || entry.remaining <= 0) return;
    entry.started = Date.now();
    entry.timer = setTimeout(() => dismiss(entry.toast.id), entry.remaining);
  };
  function dismiss(id: string): void {
    const entry = live.get(id);
    if (!entry) return;
    stop(entry); entry.node.remove(); live.delete(id);
  }
  function show(input: ToastInput): string {
    if (destroyed) return '';
    const id = `toast-${++counter}`;
    const toast: Toast = { ...input, id, tone: input.tone ?? 'info' };
    if (input.key !== undefined) for (const [other, entry] of [...live]) if (entry.toast.key === input.key) dismiss(other);
    const urgent = toast.tone === 'error' || toast.tone === 'conflict';
    const entry: Live = { toast, node: undefined as unknown as HTMLElement, timer: null, remaining: toast.duration ?? settings.duration ?? 5_000, started: 0 };
    // Each toast is its own live region (a status or an alert), so it is not a list item: a list may only contain list items.
    entry.node = h(dom, 'div', {
      class: 'se-toast', 'data-tone': toast.tone, role: urgent ? 'alert' : 'status',
      onmouseenter: () => stop(entry), onmouseleave: () => run(entry), onfocusin: () => stop(entry), onfocusout: () => run(entry),
      onkeydown: (event: KeyboardEvent) => { if (event.key === 'Escape') dismiss(id); },
    },
    h(dom, 'span', { class: 'se-toast-bar', 'aria-hidden': 'true' }),
    h(dom, 'div', { class: 'se-toast-body' }, toast.title ? h(dom, 'strong', { class: 'se-toast-title' }, toast.title) : null, h(dom, 'span', { class: 'se-toast-message' }, toast.message)),
    toast.action ? h(dom, 'button', { type: 'button', class: 'se-button', 'data-primary': toast.tone === 'conflict', onclick: () => { toast.action!.onClick(); dismiss(id); } }, toast.action.label) : null,
    h(dom, 'button', { type: 'button', class: 'se-toast-close', 'aria-label': labels.toasts.dismiss, onclick: () => dismiss(id) }, '×'));
    live.set(id, entry); list.append(entry.node);
    for (const other of [...live.keys()].slice(0, Math.max(0, live.size - (settings.max ?? 4)))) dismiss(other);
    run(entry);
    return id;
  }
  return {
    get toasts() { return [...live.values()].map((entry) => entry.toast); },
    show, dismiss,
    success: (message, extra) => show({ ...extra, message, tone: 'success' }),
    error: (message, extra) => show({ ...extra, message, tone: 'error' }),
    info: (message, extra) => show({ ...extra, message, tone: 'info' }),
    warning: (message, extra) => show({ ...extra, message, tone: 'warning' }),
    conflict: ({ onReload, message }) => show({ tone: 'conflict', key: 'conflict', title: labels.toasts.conflictTitle, message: message ?? labels.toasts.conflictBody, action: { label: labels.toasts.reload, onClick: onReload } }),
    notifyApplyResult(result, extra) {
      const input = toastFromApplyResult(result, labels, { onReload: extra?.onReload });
      if (!input) return extra?.successMessage ? show({ tone: 'success', message: extra.successMessage }) : null;
      return show(input);
    },
    clear() { for (const id of [...live.keys()]) dismiss(id); },
    update(next) { settings = { ...settings, ...next }; labels = resolveLabels(settings.labels); dress(); },
    destroy() { if (destroyed) return; for (const id of [...live.keys()]) dismiss(id); destroyed = true; remove(); },
  };
}
