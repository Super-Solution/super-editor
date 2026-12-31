// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import type { Component } from 'svelte';
import type { ToasterOptions, Toaster } from '@supersolutions/super-editor-ui';

/** A stack of notices; call the handle to show one. */
declare const Toasts: Component<ToasterOptions & { class?: string; style?: string; handle?: Toaster | null }, {}, 'handle'>;
export default Toasts;
