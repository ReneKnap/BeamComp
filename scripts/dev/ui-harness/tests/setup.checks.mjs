// Checks of the Vue setup panel that the Angular original has no counterpart for: the mount and probe lines, the typing
// guard on every field, the copy table against the markup, the stylesheet against the original's, the hook guard.
// Plain functions taking a vfs, so the mutation suite can run them against changed copies (and expect them to fail).

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createVfs, REPO_DIR, appFolderPath } from '../lib/vfs.mjs';
import { createWorld } from '../lib/world.mjs';
import { loadUiModule, mountVueApp } from '../lib/vue.mjs';
import { angularOriginal } from '../lib/angular.mjs';
import { SETUP_DATA, STORED_FORM, GRIDS, POOL_NAMES } from './setup.scenarios.mjs';

const APP = 'BeamCompSetup';
const UI_BUILD = '0.11.0-aicontrol-avoidcars-r1/2026-12-20';
const MOUNT_LINE = `[beamcomp.ui] setup panel: vue app mounted (ui ${UI_BUILD}, shared vuebase-r2 from /ui/modules/apps/BeamCompShared)`;
const GUARD_LINE = "[beamcomp.ui] setup panel: fields pause the game keys through the game's vBngTextInput directive";

// What the panel writes to the CEF console (consoleReporter) while `run` runs.
async function consoleLines(run) {
    const lines = [];
    const original = console.info;
    console.info = (...parts) => lines.push(parts.join(' '));
    try {
        await run();
    } finally {
        console.info = original;
    }
    return lines;
}

async function mountPanel({ world = createWorld(), vfs, timers } = {}) {
    return mountVueApp(APP, { world, vfs, timers });
}

// The panel with every kind of field on screen: number fields in several sections, the preset name, and the password
// box (hidden while unlocked, but mounted, as v-show keeps it).
async function openFullPanel(app) {
    await app.emit('BeamCompSetupData', SETUP_DATA);
    await app.emit('BeamCompAiPool', { names: POOL_NAMES });
    await app.emit('BeamCompSetupGrids', { grids: GRIDS });
    await app.emit('BeamCompSetupForm', { form: JSON.stringify({ ...STORED_FORM, f1Start: true, aiAdvanced: true }) });
    await app.emit('BeamCompSetupPresets', { names: ['Friday'] });
}

export async function assertMountLines({ vfs } = {}) {
    const lines = await consoleLines(async () => {
        const app = await mountPanel({ vfs });
        await app.unmount();
    });
    assert.deepEqual(lines, [GUARD_LINE, MOUNT_LINE]);
}

// The UI build constant equals GE's BUILD_MARKER: bump both (ADR-0068 §5).
export function assertBuildMarkerMirrored() {
    const initLua = fs.readFileSync(path.join(REPO_DIR, 'client', 'lua', 'ge', 'extensions', 'beamcomp', 'init.lua'), 'utf8');
    const appVue = fs.readFileSync(path.join(appFolderPath(APP), 'app.vue'), 'utf8');
    assert.match(initLua, new RegExp(`^local BUILD_MARKER = "${UI_BUILD.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}"`, 'm'));
    assert.ok(appVue.includes(`const UI_BUILD = '${UI_BUILD}';`), 'app.vue carries the same build string');
}

function guardedFields(world) {
    const live = new Map();
    for (const record of world.textInput || []) {
        const [what, type] = record.split(' ');
        if (what === 'mounted' || what === 'unmounted') {
            live.set(type, (live.get(type) || 0) + (what === 'mounted' ? 1 : -1));
        }
    }
    return live;
}

// Every text, number and password field carries the game's vBngTextInput, and nothing else does (the Angular input
// directive left checkboxes alone).
export async function assertEveryFieldGuarded({ vfs } = {}) {
    const world = createWorld();
    const app = await mountPanel({ world, vfs });
    await openFullPanel(app);
    await app.click('.bc-preset-actions button');
    const fields = app.queryAll('input');
    const typed = new Map();
    for (const field of fields) {
        if (field.type !== 'checkbox') {
            typed.set(field.type, (typed.get(field.type) || 0) + 1);
        }
    }
    assert.ok(typed.get('number') >= 8 && typed.get('text') === 1 && typed.get('password') === 1, JSON.stringify([...typed]));
    assert.deepEqual(guardedFields(world), typed, 'one guard per field, by type');
    await app.unmount();
    assert.ok([...guardedFields(world).values()].every(count => count === 0), 'every guard let go on unmount');
}

// Without the game's directive the fields still pause the game keys, the way the Angular directive did, and the
// probe line names why.
export async function assertTypingFallback({ vfs } = {}) {
    const world = createWorld();
    world.components.set('vBngTextInput', undefined);
    let app;
    const lines = await consoleLines(async () => {
        app = await mountPanel({ world, vfs });
    });
    assert.equal(lines[0], "[beamcomp.ui] setup panel: fields pause the game keys through the built-in fallback (the game's vBngTextInput directive is missing)");
    await app.emit('BeamCompSetupData', SETUP_DATA);
    const before = world.lua.length;
    const field = app.query('.bc-row input[type=number]');
    field.dispatchEvent(new window.FocusEvent('focus'));
    field.dispatchEvent(new window.FocusEvent('blur'));
    field.dispatchEvent(new window.FocusEvent('focus'));
    await app.unmount();
    assert.deepEqual(world.lua.slice(before), ['setCEFTyping(true)', 'setCEFTyping(false)', 'setCEFTyping(true)', 'setCEFTyping(false)']);
}

// Every tip('<key>') the markup uses resolves in TIPS, and every TIPS entry is used: a typo in either direction is an
// invisible tooltip or dead copy, and neither throws (CLAUDE.md "Hover help").
export async function assertTipKeysBothWays({ vfs = createVfs() } = {}) {
    const folder = appFolderPath(APP);
    const used = new Set();
    for (const file of fs.readdirSync(folder).filter(name => name.endsWith('.vue'))) {
        const source = vfs.read(`/ui/modules/apps/${APP}/${file}`);
        for (const match of source.matchAll(/tip\('([A-Za-z0-9]+)'\)/g)) {
            used.add(match[1]);
        }
    }
    const { TIPS } = await loadUiModule(`/ui/modules/apps/${APP}/helpText.js`, { world: createWorld(), vfs });
    const keys = new Set(Object.keys(TIPS));
    assert.deepEqual([...used].filter(key => !keys.has(key)), [], 'keys the markup uses that TIPS lacks');
    assert.deepEqual([...keys].filter(key => !used.has(key)), [], 'TIPS entries no markup uses');
}

// A stylesheet as a list of [selector, declarations] in source order, comments dropped, whitespace normalised.
// Keyframes come as one entry with their inner rules.
function cssRules(css) {
    const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
    const rules = [];
    let index = 0;
    while (index < text.length) {
        const open = text.indexOf('{', index);
        if (open === -1) {
            break;
        }
        const selector = text.slice(index, open).replace(/\s+/g, ' ').trim();
        let depth = 1;
        let close = open + 1;
        for (; close < text.length && depth > 0; close++) {
            depth += text[close] === '{' ? 1 : text[close] === '}' ? -1 : 0;
        }
        const body = text.slice(open + 1, close - 1).replace(/\s+/g, ' ').replace(/\s*;\s*/g, ';').replace(/;$/, '').trim();
        rules.push([selector, body]);
        index = close;
    }
    return rules;
}

// The compiled scoped sheet read back in the original's terms: the root's scope attribute and the `.bc-setup`
// prefix :deep() leaves on every rule go, and so does the scope suffix on keyframe names.
function unscope(selector, scope) {
    return selector
        .split(',')
        .map(part => part.trim().replace(`.bc-setup[${scope}] `, '').replace(`.bc-setup[${scope}]`, '.bc-setup'))
        .join(', ');
}

// Rules for features added after the port (ADR-0069 and its amendments), at the end of the sheet and in this order,
// read back like the rest. Everything before them is still the original's, rule for rule.
const ADDED_RULES = [
    ['.bc-dd-opt.bc-dd-off', 'color: #777;cursor: default'],
    ['.bc-dd-opt.bc-dd-off:hover', 'background: none'],
    ['.bc-route-verdict', 'font-size: 12px;color: #9aa3ad;margin: -2px 0 4px 0'],
    ['.bc-row:has(> .bc-pick)', 'position: relative'],
    ['.bc-pick', 'position: static'],
    ['.bc-pick > .bc-dd-head', 'position: relative;display: flex;align-items: center'],
    ['.bc-pick-box', 'position: absolute;left: 0;right: 0;top: 100%;z-index: 50;margin-top: 2px;box-shadow: 0 4px 10px rgba(0,0,0,0.5)'],
    ['.bc-pic', 'flex: 0 0 auto;width: 48px;height: 27px;margin-right: 6px;object-fit: cover;border-radius: 2px;vertical-align: middle'],
    ['.bc-row > span.bc-roster-carshown:has(> .bc-pic)', 'white-space: normal'],
];

// The one other sheet, the shared tile grid's, reaches only its own elements: every rule names a tile class and carries
// the grid's scope, which is not the panel's.
function assertTileSheetStaysOut(css) {
    const [, scope] = css.match(/\.bc-tiles\[(data-v-[a-z0-9-]+)\]/);
    assert.ok(!css.includes('.bc-setup'), 'the tile sheet names nothing of the panel');
    for (const [selector] of cssRules(css)) {
        for (const part of selector.split(',')) {
            assert.ok(part.trim().startsWith('.bc-tile') && part.includes(`[${scope}]`), `"${part.trim()}" is scoped to the tiles`);
        }
    }
}

// The panel's own sheet is the Angular sheet, rule for rule and in the same order: every selector the original had,
// each declaration block word for word. Three changes, all checked: the root's user-select: none, no .bc-tip rule
// (the tooltip box is styled by BeamCompShared/tips.js), and the rules added after the port at the end (ADDED_RULES).
export async function assertStylesheetVerbatim({ vfs } = {}) {
    const html = angularOriginal(APP, 'app.html');
    const original = cssRules(html.slice(html.indexOf('<style scoped>') + 14, html.indexOf('</style>')));
    // Only the sheets this mount added: every mount runs a fresh runtime, and the earlier ones' sheets stay in the head.
    const earlier = document.head.querySelectorAll('style').length;
    const app = await mountPanel({ vfs });
    const sheets = [...document.head.querySelectorAll('style')].slice(earlier).map(style => style.textContent);
    await app.unmount();
    const [tiles, ...others] = sheets;
    assertTileSheetStaysOut(tiles);
    const compiled = others.join('\n');
    const scope = compiled.match(/\.bc-setup\[(data-v-[a-z0-9-]+)\]/)[1];
    const suffix = scope.replace('data-v-', '-');
    const ported = cssRules(compiled)
        .map(([selector, body]) => [unscope(selector, scope).split(suffix).join(''), body.split(suffix).join('')]);
    const [rootSelector, rootBody] = ported[0];
    assert.equal(rootSelector, '.bc-setup');
    assert.ok(rootBody.endsWith(';user-select: none'), 'the root keeps user-select: none');
    ported[0] = [rootSelector, rootBody.replace(/;user-select: none$/, '')];
    const tipIndex = original.findIndex(([selector]) => selector === '.bc-tip');
    assert.ok(tipIndex > 0, 'the original styled .bc-tip');
    original.splice(tipIndex, 1);
    assert.deepEqual(ported.slice(-ADDED_RULES.length), ADDED_RULES, 'the rules added after the port close the sheet');
    assert.deepEqual(ported.slice(0, -ADDED_RULES.length), original);
}

// A payload that throws while the panel reads it stays inside its hook (BeamCompShared/hooks.js): one console line,
// the panel standing and still listening.
export async function assertHookGuard({ vfs } = {}) {
    let app;
    const lines = await consoleLines(async () => {
        app = await mountPanel({ vfs });
        await app.emit('BeamCompSetupData', { ...SETUP_DATA, races: [null] });
        await app.emit('BeamCompSetupData', { ...SETUP_DATA, races: [null] });
    });
    assert.deepEqual(lines.slice(2), ["[beamcomp.ui] setup panel: hook BeamCompSetupData threw: TypeError: Cannot read properties of null (reading 'id')"]);
    assert.ok(app.texts().includes('Basics'), 'the panel is still there');
    await app.emit('BeamCompPlayers', { players: [{ id: 1, name: 'Ada' }] });
    assert.ok(app.texts().includes('Ada'), 'and still listening');
    await app.unmount();
}
