// The Vue grid editor where it has no Angular counterpart to be compared with (grid.parity.test.mjs covers the
// panel's behaviour): the mount line, the hook guard, the plan's pointer capture and first-press lines, the ngModel
// parser, and the copy rules of the CLAUDE.md sections "Hover help" and "Grid layout constants are hand-mirrored".

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { installDom } from '../lib/dom.mjs';
import { createWorld } from '../lib/world.mjs';
import { loadUiModule, mountVueApp } from '../lib/vue.mjs';
import { appFolderPath, REPO_DIR } from '../lib/vfs.mjs';
import { readGameFile } from '../lib/game.mjs';
import {
    assertFirstPressLines, assertHookGuard, assertMountLine, assertPointerCapture, assertTypingGuard,
    assertTypingGuardFallback, UI_BUILD,
} from './grid.checks.mjs';
import { APP, enableClock } from './grid.scenarios.mjs';

await installDom();

const APP_DIR = appFolderPath(APP);
const MODULE = file => `/ui/modules/apps/${APP}/${file}`;

function vueSources() {
    return fs.readdirSync(APP_DIR).filter(file => file.endsWith('.vue'))
        .map(file => fs.readFileSync(path.join(APP_DIR, file), 'utf8'));
}

test('the mount line proves the Vue panel, its build and the shared helpers', async () => {
    await assertMountLine();
});

test("the panel's UI build is GE's BUILD_MARKER", () => {
    const initLua = fs.readFileSync(path.join(REPO_DIR, 'client/lua/ge/extensions/beamcomp/init.lua'), 'utf8');
    assert.match(initLua, new RegExp(`^local BUILD_MARKER = "${UI_BUILD}"`, 'm'));
    assert.match(fs.readFileSync(path.join(APP_DIR, 'app.vue'), 'utf8'), new RegExp(`const UI_BUILD = '${UI_BUILD}';`));
});

test('a payload that throws stays inside the hook handler', async () => {
    await assertHookGuard();
});

test("every field carries the game's typing guard", async () => {
    await assertTypingGuard();
});

test('without a usable vBngTextInput the fields send setCEFTyping themselves, and the line names why', async () => {
    await assertTypingGuardFallback();
});

test("the game's vBngTextInput is still the focus / blur setCEFTyping guard the stub stands in for", () => {
    const source = readGameFile('ui/ui-vue/src/common/directives/BngTextInput.js');
    assert.match(source, /setCEFTyping\(true\)/);
    assert.match(source, /setCEFTyping\(false\)/);
    assert.match(source, /export default \{[\s\S]*mounted\(el\)[\s\S]*beforeUnmount\(el\)/);
    assert.match(readGameFile('ui/lib/int/beamng-core.js'), /\.directive\("input"/, 'the Angular side it replaces');
});

test('a press on the plan takes the pointer capture and gives it back', async t => {
    enableClock(t);
    await assertPointerCapture({ timers: t.mock.timers });
});

test('the first three presses of a mount write their proof line', async t => {
    enableClock(t);
    await assertFirstPressLines({ timers: t.mock.timers });
});

test('the panel keeps the Angular slot\'s user-select: none on its root, and is marked as the tooltip root', async () => {
    const app = await mountVueApp(APP, { world: createWorld() });
    const css = [...document.head.querySelectorAll('style')].map(style => style.textContent).join('\n');
    assert.match(css, /\.bc-grid\[data-v-bng-[a-z0-9]+\]\s*\{[^}]*user-select:\s*none/);
    assert.ok(app.query('.bc-grid').hasAttribute('data-bc-tip-root'));
    await app.unmount();
});

test('the knob label column stays capped at min(30%, 126px), and no caption outgrows it', async () => {
    const app = await mountVueApp(APP, { world: createWorld() });
    const css = [...document.head.querySelectorAll('style')].map(style => style.textContent).join(' ');
    assert.match(css, /\.bc-grid\[data-v-bng-[a-z0-9]+\] \.bc-row\.bc-knob > span \{ flex: 0 0 min\(30%, 126px\);/);
    await app.unmount();
    const knobs = await loadUiModule(MODULE('knobs.js'), { world: createWorld() });
    for (const knob of [...knobs.KNOBS, ...knobs.BOOL_KNOBS]) {
        assert.ok(knob.label.length <= 21, `${knob.label} fits the 126px column`);
        assert.ok(knob.tip, `${knob.key} has its help`);
    }
    assert.deepEqual(knobs.BOOL_KNOBS.map(knob => knob.label), ['Mirror', 'Disable downcast', 'Disable slope']);
});

test('every help key the markup asks for exists, and every TIPS entry is asked for', async () => {
    const { TIPS } = await loadUiModule(MODULE('copy.js'), { world: createWorld() });
    const used = new Set();
    for (const source of vueSources()) {
        for (const [, call] of source.matchAll(/editor\.tip\(([^)]*)\)/g)) {
            for (const [, key] of call.matchAll(/'([A-Za-z]+)'/g)) {
                used.add(key);
            }
        }
    }
    const known = new Set(Object.keys(TIPS));
    assert.deepEqual([...used].filter(key => !known.has(key)), [], 'keys in the markup without an entry');
    assert.deepEqual([...known].filter(key => !used.has(key)), [], 'entries no control asks for');
});

test('the help copy carries no dash', async () => {
    const { TIPS } = await loadUiModule(MODULE('copy.js'), { world: createWorld() });
    const knobs = await loadUiModule(MODULE('knobs.js'), { world: createWorld() });
    const context = { savedName: 'A', race: 'r', grids: [{ race: 'r', name: 'B', isDefault: true }] };
    const texts = [
        ...Object.values(TIPS).map(entry => (typeof entry === 'function' ? entry(context) : entry)),
        ...[...knobs.KNOBS, ...knobs.BOOL_KNOBS].flatMap(knob => [knob.label, knob.tip]),
    ];
    assert.deepEqual(texts.filter(text => /--|—|–/.test(text)), []);
});

test('the width pin cap mirrors grid.MAX_AXIS_PIN, the preview bounds grideditor\'s', async () => {
    const gridLua = fs.readFileSync(path.join(REPO_DIR, 'client/lua/ge/extensions/beamcomp/race/grid.lua'), 'utf8');
    const editorLua = fs.readFileSync(path.join(REPO_DIR, 'client/lua/ge/extensions/beamcomp/race/grideditor.lua'), 'utf8');
    const knobs = await loadUiModule(MODULE('knobs.js'), { world: createWorld() });
    assert.equal(knobs.AXIS_PIN_MAX, Number(gridLua.match(/^local MAX_AXIS_PIN = (\d+)/m)[1]));
    assert.equal(knobs.PREVIEW_MIN, Number(editorLua.match(/^local MIN_PREVIEW_COUNT = (\d+)/m)[1]));
    assert.equal(knobs.PREVIEW_MAX, Number(editorLua.match(/^local MAX_PREVIEW_COUNT = (\d+)/m)[1]));
});

test('a typed number becomes the model AngularJS 1.5.8 made of it', async () => {
    const { parseNumberModel } = await loadUiModule(MODULE('knobs.js'), { world: createWorld() });
    const cases = [
        ['', {}, null],
        ['5', {}, 5],
        ['-0.25', {}, -0.25],
        ['1e3', {}, 1000],
        ['.5', {}, 0.5],
        ['12abc', {}, undefined],
        ['', { isBadInput: true }, undefined],
        ['40', { max: 32 }, undefined],
        ['32', { max: 32 }, 32],
        ['0', { min: 1 }, undefined],
        ['', { min: 1 }, null],
    ];
    for (const [text, options, model] of cases) {
        assert.equal(parseNumberModel(text, options), model, `${JSON.stringify(text)} ${JSON.stringify(options)}`);
    }
});

test('no file but app.vue is named app*.vue', () => {
    assert.deepEqual(fs.readdirSync(APP_DIR).filter(file => /^app.*\.vue$/i.test(file)), ['app.vue']);
});
