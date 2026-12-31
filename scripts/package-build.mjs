// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { licenseFile, packageDirs, packageOrder } from './release-contract.mjs';
import { preProcessFile } from 'typescript';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const nativeImports = /^(?:react(?:\/jsx-runtime)?|react-native|@supersolutions\/super-editor-core)$/;
async function checkNativeModules(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) { await checkNativeModules(path); continue; }
    if (!/\.(?:ts|tsx|js)$/.test(entry.name)) continue;
    const source = await readFile(path, 'utf8');
    for (const { fileName } of preProcessFile(source, true, true).importedFiles) {
      if (!fileName.startsWith('./') && !fileName.startsWith('../') && !nativeImports.test(fileName)) {
        throw new Error(`Native binding import is outside its layer: ${relative(root, path)} -> ${fileName}`);
      }
      if (fileName.startsWith('.') && relative(resolve(root, packageDirs['react-native']), resolve(dirname(path), fileName)).startsWith('..')) {
        throw new Error(`Native binding import leaves its package: ${relative(root, path)} -> ${fileName}`);
      }
    }
    if (/\bwindow\s*\.|\bglobalThis\.document\b|\bdocument\.(?:body|createElement|querySelector)\b|\bHTMLElement\b/.test(source)) {
      throw new Error(`Native binding uses a DOM global or type: ${relative(root, path)}`);
    }
  }
}
/** Inlines relative `@import './x.css';` lines so the published stylesheet is one self-contained file. */
async function inlineCss(file, seen = new Set()) {
  if (seen.has(file)) throw new Error(`Circular CSS import: ${file}`);
  seen.add(file);
  const text = await readFile(file, 'utf8');
  const parts = [];
  let last = 0;
  for (const match of text.matchAll(/@import\s+(?:url\()?['"](\.[^'"]+\.css)['"]\)?\s*;/g)) {
    parts.push(text.slice(last, match.index), await inlineCss(resolve(dirname(file), match[1]), new Set(seen)));
    last = match.index + match[0].length;
  }
  parts.push(text.slice(last));
  return parts.join('');
}
for (const name of packageOrder) {
  const directory = resolve(root, packageDirs[name]);
  const destination = resolve(directory, 'dist');
  if (!isAbsolute(destination) || relative(root, destination).startsWith('..')) throw new Error('Build destination leaves workspace.');
  await rm(destination, { recursive: true, force: true });
  await mkdir(destination, { recursive: true });
  await cp(resolve(root, 'dist', packageDirs[name], 'src'), destination, { recursive: true });
  await cp(resolve(root, licenseFile(name)), resolve(directory, 'LICENSE'));
  // Svelte components are published as source, with their hand-written types; the app's Svelte compiler builds them.
  if (name === 'svelte') for (const file of await readdir(resolve(directory, 'src'))) if (/\.svelte(?:\.d\.ts)?$/.test(file)) await cp(resolve(directory, 'src', file), resolve(destination, file));
  if (name === 'react-native') {
    await checkNativeModules(resolve(directory, 'src'));
    await checkNativeModules(destination);
  }
  if (name === 'ui') await writeFile(resolve(destination, 'styles.css'), await inlineCss(resolve(directory, 'src', 'styles.css')));
}
