// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { AGENT_ACTIONS, BLOCK_TYPES, DOCUMENT_FEATURES, MARKDOWN_LOSSES, TEMPLATE_KINDS, TRANSPORT_LIMITS, createFormatRegistry, htmlExporter, markdownExporter, markdownImporter, textFormatExporter } from '../packages/core/src/index.js';
import { DOCX_FIDELITY, DOCX_IMPORT_LOSSES, REDLINE_LIMITS, docxExporter, docxImporter } from '../packages/formats/docx/src/index.js';
import { ROUTES } from '../backends/typescript/api/src/index.js';
import { PROMPTS, RESOURCES, RESOURCE_TEMPLATES, listTools } from '../backends/typescript/mcp/src/index.js';
import { COMMANDS } from '../packages/cli/src/commands.js';
// @ts-expect-error -- plain ESM script shared with the release tooling, no declarations
import { packageDirs, packageName, packageOrder } from '../scripts/release-contract.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path: string) => readFile(resolve(root, path), 'utf8');
const spaced = (value: number) => String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

test('docs/API.md documents every action, route, command, resource, prompt and limit', async () => {
  const api = await read('docs/API.md');
  for (const action of AGENT_ACTIONS) assert.ok(api.includes(`\`${action.name}\``), `action ${action.name}`);
  for (const route of ROUTES) assert.ok(api.includes(route.path), `route ${route.path}`);
  for (const command of COMMANDS) assert.ok(api.includes(`\`${command.name}\``), `command ${command.name}`);
  for (const resource of RESOURCES) assert.ok(api.includes(resource.uri) || api.includes(resource.uri.replace('super-editor://', '')), `resource ${resource.uri}`);
  for (const template of RESOURCE_TEMPLATES) assert.ok(api.includes(template.uriTemplate), `resource template ${template.uriTemplate}`);
  for (const prompt of PROMPTS) assert.ok(api.includes(`\`${prompt.name}\``), `prompt ${prompt.name}`);
  for (const [name, value] of Object.entries(TRANSPORT_LIMITS)) assert.ok(api.includes(`\`${name}\``) || api.includes(`\`${name.replace(/Default|Max/, '')}`), `limit ${name}`);
  for (const value of [TRANSPORT_LIMITS.requestBytes, TRANSPORT_LIMITS.stdioMessageBytes, TRANSPORT_LIMITS.fileBytes]) assert.ok(api.includes(spaced(value)), `limit value ${spaced(value)}`);
  assert.ok(api.includes(spaced(TRANSPORT_LIMITS.markdownChars)));
  assert.match(api, /`0` success, `1` I\/O failure[^.]*`2` invalid input[^.]*`3` revision or version conflict, `4` block, citation or text not found/);
  for (const kind of TEMPLATE_KINDS) assert.ok(api.includes(`${kind}Template`) || kind === 'blank' || api.includes(kind), kind);
});

test('the counts quoted in the guides match the code', async () => {
  const tools = listTools().length, resources = RESOURCES.length, templates = RESOURCE_TEMPLATES.length, prompts = PROMPTS.length;
  assert.equal(tools, 4 + AGENT_ACTIONS.length);
  const guide = await read('docs/AGENT-GUIDE.md'), api = await read('docs/API.md'), mcp = await read('backends/typescript/mcp/README.md'), changelog = await read('CHANGELOG.md'), readme = await read('README.md');
  assert.ok(guide.includes(`${tools} tools, ${resources} resources, ${templates} resource templates and ${prompts} prompts`));
  assert.ok(api.includes(`**Tools (${tools}).**`));
  assert.ok(mcp.includes(`**${tools} tools**`) && mcp.includes(`**${resources} resources**`) && mcp.includes(`${templates} templates`) && mcp.includes(`**${prompts} prompts**`));
  assert.ok(mcp.includes(`${AGENT_ACTIONS.length} narrow ones`));
  assert.ok(changelog.includes(`${AGENT_ACTIONS.length} semantic operations`) && changelog.includes(`${tools} tools`));
  assert.ok(readme.includes(`${tools} tools`));
  assert.ok((await read('backends/typescript/api/README.md')).includes(`any of the ${AGENT_ACTIONS.length} semantic actions`));
});

test('package READMEs and the changelog name every tool and command', async () => {
  const mcp = await read('backends/typescript/mcp/README.md'), cli = await read('packages/cli/README.md'), changelog = await read('CHANGELOG.md'), core = await read('packages/core/README.md');
  for (const action of AGENT_ACTIONS) { assert.ok(mcp.includes(`\`${action.name}\``), `mcp README ${action.name}`); assert.ok(changelog.includes(`\`${action.name}\``), `changelog ${action.name}`); }
  for (const name of ['read_document', 'apply_transaction', 'undo', 'redo']) assert.ok(mcp.includes(`\`${name}\``), name);
  for (const command of COMMANDS) assert.ok(cli.includes(`\`${command.name}\``), `cli README ${command.name}`);
  for (const kind of TEMPLATE_KINDS) assert.ok(core.includes(kind), `core README ${kind}`);
  for (const prompt of PROMPTS) assert.ok(mcp.includes(`\`${prompt.name}\``), `mcp README ${prompt.name}`);
});

test('the agent guide covers every tool, every template and the error codes', async () => {
  const guide = await read('docs/AGENT-GUIDE.md');
  for (const action of AGENT_ACTIONS) assert.ok(guide.includes(action.name), `guide ${action.name}`);
  for (const name of ['apply_transaction', 'undo', 'redo', 'read_document']) assert.ok(guide.includes(name), name);
  for (const kind of TEMPLATE_KINDS) assert.ok(guide.includes(kind), `guide ${kind}`);
  for (const code of ['validation', 'conflict', 'not-found', 'duplicate', 'history']) assert.ok(guide.includes(`\`${code}\``), code);
  for (const kind of ['line', 'trend', 'area', 'bar', 'pie', 'donut', 'histogram', 'waterfall', 'scatter', 'candlestick', 'heatmap']) assert.ok(guide.includes(`\`${kind}\``), `chart kind ${kind}`);
});

test('relative links in the docs point at files that exist', async () => {
  for (const file of ['README.md', 'CHANGELOG.md', 'docs/AGENT-GUIDE.md', 'docs/API.md', 'docs/SECURITY.md', 'docs/RELEASING.md', 'docs/API-CONTRACT.md', 'docs/FORMATS.md', 'docs/ARCHITECTURE.md', 'packages/formats/opc/README.md', 'packages/formats/docx/README.md', 'examples/README.md', 'backends/typescript/api/README.md', 'backends/typescript/mcp/README.md', 'packages/cli/README.md', 'packages/core/README.md']) {
    const text = await read(file);
    for (const match of text.matchAll(/\]\((?!https?:|mailto:|#)([^)#\s]+)(?:#[^)\s]*)?\)/g)) {
      assert.ok(existsSync(resolve(root, dirname(file), match[1]!)), `${file} links to missing ${match[1]}`);
    }
  }
});

test('SECURITY.md documents image and embed URL handling and the transport boundaries', async () => {
  const security = await read('docs/SECURITY.md');
  for (const needle of ['## Image and embed URLs', '## Transports', 'https://', 'data:', 'javascript:', 'img-src', 'frame-src', 'sandbox', 'no-referrer', 'SSRF', 'Content-Security-Policy', 'tracking', 'readOnlyHint', 'not instructions']) assert.ok(security.includes(needle), needle);
});

test('docs/FORMATS.md names every document feature, format, warning code and package, and every feature row matches the fidelity tables', async () => {
  const formats = await read('docs/FORMATS.md');
  for (const feature of DOCUMENT_FEATURES) assert.ok(formats.includes(`\`${feature}\``), `feature ${feature}`);
  const registry = createFormatRegistry();
  for (const exporter of [markdownExporter, htmlExporter, textFormatExporter, docxExporter]) registry.addExporter(exporter);
  registry.addImporter(markdownImporter); registry.addImporter(docxImporter);
  for (const info of registry.exporters()) assert.ok(formats.includes(`\`${info.id}\``), `exporter ${info.id}`);
  for (const info of registry.importers()) assert.ok(formats.includes(`\`${info.id}\``), `importer ${info.id}`);
  for (const code of ['feature-degraded', 'feature-dropped', 'chart-rows-omitted', 'invalid-xml-characters', ...Object.keys(MARKDOWN_LOSSES), ...Object.keys(DOCX_IMPORT_LOSSES), ...Object.keys(REDLINE_LIMITS)]) assert.ok(formats.includes(`\`${code}\``), `warning code ${code}`);
  for (const name of ['super-editor-core', 'super-editor-opc', 'super-editor-docx']) assert.ok(formats.includes(name), name);
  // The Word column of the feature table: a feature the table lists as degraded must be called degraded on its row, one it omits must not.
  for (const feature of DOCUMENT_FEATURES) {
    const row = formats.split('\n').find(line => line.startsWith(`| \`${feature}\``) || line.includes(`\`${feature}\`,`) && line.startsWith('|'));
    if (!row) continue;
    const word = row.split('|').filter(cell => cell.trim() !== '').pop()!.trim();
    const level = DOCX_FIDELITY[feature]?.level;
    assert.equal(word.startsWith('degraded'), level === 'degraded', `FORMATS.md Word column for ${feature}: "${word}" vs table ${level ?? 'carried'}`);
    assert.equal(word.startsWith('dropped'), level === 'dropped', `FORMATS.md Word column for ${feature}`);
  }
  for (const file of ['README.md', 'docs/ARCHITECTURE.md', 'docs/API-CONTRACT.md', 'packages/core/README.md', 'packages/formats/docx/README.md']) assert.ok((await read(file)).includes('FORMATS.md'), `${file} links FORMATS.md`);
  assert.ok((await read('docs/RELEASING.md')).includes('super-editor-opc') && (await read('docs/RELEASING.md')).includes('super-editor-docx'));
  assert.ok(existsSync(resolve(root, 'packages/formats/opc/README.md')) && existsSync(resolve(root, 'packages/formats/docx/README.md')));
});

test('the README cannot drift from the code: version, package list, folder layout and what it says is not implemented', async () => {
  const readme = await read('README.md');
  const workspace = JSON.parse(await read('package.json')) as { version: string };
  const version = /Version `([^`]+)`/.exec(readme)?.[1];
  assert.equal(version, workspace.version, `README says Version \`${version}\` but package.json is ${workspace.version}: update the README line when you bump the version`);
  for (const short of packageOrder as string[]) {
    assert.ok(readme.includes(`\`${packageName(short)}\``), `README package table lacks ${packageName(short)}`);
    const manifest = JSON.parse(await read(`${(packageDirs as Record<string, string>)[short]}/package.json`)) as { version: string };
    assert.equal(manifest.version, workspace.version, `${short} is at ${manifest.version}`);
  }
  // The folder map names every role folder that holds a published package (a role folder such as packages/formats/, or a top-level package such as packages/core).
  for (const directory of Object.values(packageDirs as Record<string, string>)) {
    const parts = directory.split('/');
    const named = parts.length > 2 ? readme.includes(`${parts[0]}/${parts[1]}/`) : readme.includes(`${parts[0]}/`) && readme.includes(parts[1]!);
    assert.ok(named, `README layout does not mention ${directory}`);
  }
  const count = (packageOrder as string[]).length;
  assert.ok(readme.includes('all ten artifacts') === (count === 10), `the README says "all ten artifacts" and there are ${count} packages`);
  assert.doesNotMatch(readme, /\b(?:two|three|four|five|six|seven|eight|nine) (?:published )?(?:packages|artifacts)\b/i, 'a stale package count');
  // A format that ships must not be listed as missing. Word export exists, so the "does not implement" sentence cannot claim otherwise.
  const registry = createFormatRegistry();
  for (const exporter of [markdownExporter, htmlExporter, textFormatExporter, docxExporter]) registry.addExporter(exporter);
  assert.ok(registry.exporters().some((info) => info.id === 'docx'));
  assert.doesNotMatch(readme, /does not implement[^.]*\b(?:Word-compatible )?(?:rich text\/)?import\/export/i, 'the README says Word import/export is not implemented while docx export ships');
  assert.match(readme, /Word export exists/);
});

test('the agent guide names every block type', async () => {
  const guide = await read('docs/AGENT-GUIDE.md');
  for (const type of BLOCK_TYPES) assert.ok(guide.includes(`\`${type}\``), `AGENT-GUIDE.md does not name the ${type} block`);
});

test('every source file carries an SPDX-License-Identifier header, as the README says', async (t) => {
  let listing: string;
  try { listing = execFileSync('git', ['ls-files', '*.ts', '*.tsx', '*.go', '*.rs', '*.py', '*.mjs'], { cwd: root, encoding: 'utf8' }); }
  catch { return t.skip('not a git checkout'); }
  const files = listing.split('\n').filter((file) => file && !/node_modules|\/dist\/|\.d\.ts$|^examples\/|\/fixtures\/|\.config\.|generated/.test(file));
  const missing: string[] = [];
  for (const file of files) if (!/SPDX-License-Identifier:\s*\S+/.test((await readFile(resolve(root, file), 'utf8')).split('\n', 5).join('\n'))) missing.push(file);
  assert.deepEqual(missing, []);
});
