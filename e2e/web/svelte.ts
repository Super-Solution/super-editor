// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import { mount, unmount } from 'svelte';
import App from './App.svelte';
import { seed } from './shared.js';

const editor = window.editor = seed();
const app = mount(App, { target: document.getElementById('app')!, props: { editor } }) as unknown as { readOnly(value: boolean): void; dark(value: boolean): void; rename(undo: string): void; notify(message: string): void };
window.switches = {
  readOnly: (value) => app.readOnly(value),
  dark: (value) => app.dark(value),
  rename: (undo) => app.rename(undo),
  notify: (message) => app.notify(message),
  unmount: () => { void unmount(app); },
};
