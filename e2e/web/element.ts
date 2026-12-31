// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import { defaultInteractionLabels } from '@supersolutions/super-editor-ui';
import { defineSuperEditor, type SuperEditorElement } from '@supersolutions/super-editor-element';
import { seed } from './shared.js';

defineSuperEditor();
const element = document.createElement('super-editor') as SuperEditorElement;
element.setAttribute('mode', 'edit');
const wrapper = document.createElement('div');
wrapper.id = 'editor';
wrapper.append(element);
document.getElementById('app')!.append(wrapper);
element.load(seed().getSnapshot());
window.editor = element.editor!;
window.switches = {
  readOnly: (value) => { element.toggleAttribute('readonly', value); },
  dark: (value) => { if (value) element.setAttribute('theme', 'dark'); else element.removeAttribute('theme'); },
  rename: (undo) => { element.options = { interactionLabels: { ...defaultInteractionLabels, undo } }; },
  unmount: () => element.remove(),
};
