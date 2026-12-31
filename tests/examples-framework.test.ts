// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { compile } from 'svelte/compiler';
import { compileScript, compileTemplate, parse } from 'vue/compiler-sfc';

const read = (path: string): string => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('the Vue example compiles', () => {
  const { descriptor, errors } = parse(read('examples/vue/ReportEditor.vue'), { filename: 'ReportEditor.vue' });
  assert.deepEqual(errors, []);
  const script = compileScript(descriptor, { id: 'example' });
  const template = compileTemplate({ id: 'example', filename: 'ReportEditor.vue', source: descriptor.template!.content, compilerOptions: script.bindings ? { bindingMetadata: script.bindings } : {} });
  assert.deepEqual(template.errors, []);
});

test('the Svelte example compiles without warnings', () => {
  const out = compile(read('examples/svelte/ReportEditor.svelte'), { filename: 'ReportEditor.svelte', runes: true });
  assert.deepEqual(out.warnings.map((warning) => warning.message), []);
});

// The Solid example is type-checked by the build (tsconfig includes examples/**/*.tsx).
test('each framework package exports everything its example imports', () => {
  for (const [framework, file] of [['vue', 'ReportEditor.vue'], ['svelte', 'ReportEditor.svelte'], ['solid', 'ReportEditor.tsx']] as const) {
    const source = read(`examples/${framework}/${file}`), index = read(`packages/bindings/${framework}/src/index.ts`);
    const names = new RegExp(`import \\{([^}]*)\\} from '@supersolutions/super-editor-${framework}'`).exec(source)?.[1];
    assert.ok(names, `${file} imports from its framework package`);
    for (const name of names.split(',').map((entry) => entry.trim())) assert.match(index, new RegExp(`\\b${name}\\b`), `super-editor-${framework} does not export ${name}`);
  }
});
