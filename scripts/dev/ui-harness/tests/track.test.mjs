// The Vue track editor (ADR-0069). It has no Angular original, so every promise is a named check (track.checks.mjs),
// plus the rules the CLAUDE.md sections "UI apps run on the game's Vue runtime", "Hover help" and "Grid layout
// constants are hand-mirrored" ask of every BeamComp app, and the three places the placement key name is written.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { installDom } from '../lib/dom.mjs';
import { createWorld } from '../lib/world.mjs';
import { loadUiModule, mountVueApp } from '../lib/vue.mjs';
import { appFolderPath, REPO_DIR } from '../lib/vfs.mjs';
import {
    assertAiVerdict, assertCloseAndStartOver, assertFieldKeepsTyping, assertGates, assertHookGuard, assertKeyLine,
    assertMountLine,
    assertMouseKeyLine, assertMouseRow, assertNameVerdict, assertNewTrack, assertPlaceWith, assertPlacing, assertSave,
    assertSavedList, assertSettings, assertToGrid, assertTypingGuard, assertTypingGuardFallback, assertUndo, UI_BUILD,
    assertEditSwitch, assertEmptyPartLists, assertPartList, assertPartListAskedOnce, assertPartPlacing,
    assertPartSearchGuard, assertSelectedPart,
} from './track.checks.mjs';
import { APP } from './track.fixtures.mjs';

await installDom();

const APP_DIR = appFolderPath(APP);
const MODULE = file => `/ui/modules/apps/${APP}/${file}`;
const CLIENT_LUA = path.join(REPO_DIR, 'client/lua/ge/extensions/beamcomp');

function vueSources() {
    return fs.readdirSync(APP_DIR).filter(file => file.endsWith('.vue'))
        .map(file => fs.readFileSync(path.join(APP_DIR, file), 'utf8'));
}

test('the mount line proves the Vue panel, its build and the shared helpers; the mount asks for its data', async () => {
    await assertMountLine();
});

test("the panel's UI build is GE's BUILD_MARKER", () => {
    const initLua = fs.readFileSync(path.join(CLIENT_LUA, 'init.lua'), 'utf8');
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

test('a new track goes to GE with its trimmed name and its kind', async () => {
    await assertNewTrack();
});

test('placing from the car: one button that puts the next gate after the last; the key and the recording', async () => {
    await assertPlacing();
});

test('the key line names the keyboard key GE registered, never a switched-off one', async () => {
    await assertKeyLine();
});

test('the gates: select, step, the knobs, delete (the start too) and insert', async () => {
    await assertGates();
});

test('a number field keeps what the admin types and shows GE\'s answer after it', async () => {
    await assertFieldKeepsTyping();
});

test('undo: greyed out with nothing to undo, one call to GE when there is', async () => {
    await assertUndo();
});

test('the Place with switch shows both ways, lights the one GE names, and the place row follows it', async () => {
    await assertPlaceWith();
});

test("the mouse's row: Place at crosshair places, nothing is armed, the hints say what a click does", async () => {
    await assertMouseRow();
});

test('the mouse key line names the keys the shipped input map binds', async () => {
    await assertMouseKeyLine();
});

test('the mouse keys are the same in the panel, the action file, both input maps and GE', async () => {
    const { MOUSE_CLICK, MOUSE_KEYS } = await loadUiModule(MODULE('keys.js'), { world: createWorld() });
    const read = file => JSON.parse(fs.readFileSync(path.join(REPO_DIR, 'client', file), 'utf8'));
    const actions = read('lua/ge/extensions/core/input/actions/beamcomp_trackmouse.json');
    const bound = Object.fromEntries([
        ...read('settings/inputmaps/mouse_beamcomp_trackmouse.json').bindings,
        ...read('settings/inputmaps/keyboard_beamcomp_trackmouse.json').bindings,
    ].map(binding => [binding.action, binding.control]));
    assert.equal(bound[MOUSE_CLICK.action], MOUSE_CLICK.control, 'the click');
    assert.equal(actions[MOUSE_CLICK.action].onChange, 'if beamcomp_init then beamcomp_init.track_mouse_button(VALUE) end');
    for (const key of MOUSE_KEYS) {
        assert.equal(bound[key.action], key.control, `${key.what} on the shipped control`);
        assert.equal(actions[key.action].onDown, `if beamcomp_init then beamcomp_init.track_mouse_key('${key.what}') end`);
    }
    assert.deepEqual(Object.keys(actions).sort(), [MOUSE_CLICK, ...MOUSE_KEYS].map(key => key.action).sort());
    const initLua = fs.readFileSync(path.join(CLIENT_LUA, 'init.lua'), 'utf8');
    assert.match(initLua, /^function M\.track_mouse_button\(value\)/m);
    assert.match(initLua, /^function M\.track_mouse_key\(what\)/m);
    const handlers = initLua.match(/^M\.tracks\.MOUSE_KEY_ACTIONS = \{([\s\S]*?)^\}/m)[1];
    assert.deepEqual([...handlers.matchAll(/^ {4}([a-z]+) = function/gm)].map(match => match[1]),
        MOUSE_KEYS.map(key => key.what), 'GE handles each key the panel names, in the same order');
});

test("the Undo help names the step GE would take back, and nothing once there is none", async () => {
    const { createTrackEditor } = await loadUiModule(MODULE('track.js'), { world: createWorld() });
    const track = createTrackEditor();
    track.onState({ active: true, canUndo: true, undoWhat: 'move CP 2' });
    assert.equal(track.tip('undo'), 'Undo the last change: move CP 2.');
    track.onState({ active: true, canUndo: false, undoWhat: 'move CP 2' });
    assert.equal(track.tip('undo'), 'Undo the last change.');
});

test("GE's AI route verdict stands under the AI route row", async () => {
    await assertAiVerdict();
});

test("the track's own settings apply as they change", async () => {
    await assertSettings();
});

test('save: refused with a problem, one click under a new name, twice over a stored one', async () => {
    await assertSave();
});

test('the Save field\'s name is judged by GE: an empty New, a typed name, a stale answer, a load', async () => {
    await assertNameVerdict();
});

test('the grid editor opens on a saved track without unsaved changes', async () => {
    await assertToGrid();
});

test('the saved list: open, delete twice, disarm a row that left', async () => {
    await assertSavedList();
});

test('close and a new track ask twice over unsaved changes', async () => {
    await assertCloseAndStartOver();
});

test('the panel keeps user-select: none on its root, and is marked as the tooltip root', async () => {
    const app = await mountVueApp(APP, { world: createWorld() });
    const css = [...document.head.querySelectorAll('style')].map(style => style.textContent).join('\n');
    assert.match(css, /\.bc-track\[data-v-bng-[a-z0-9]+\]\s*\{[^}]*user-select:\s*none/);
    assert.ok(app.query('.bc-track').hasAttribute('data-bc-tip-root'));
    await app.unmount();
});

test('the knob label column is capped at min(30%, 126px), and no caption outgrows it', async () => {
    const app = await mountVueApp(APP, { world: createWorld() });
    const css = [...document.head.querySelectorAll('style')].map(style => style.textContent).join(' ');
    assert.match(css, /\.bc-track\[data-v-bng-[a-z0-9]+\] \.bc-row\.bc-knob > span \{ flex: 0 0 min\(30%, 126px\);/);
    await app.unmount();
    const { KNOBS } = await loadUiModule(MODULE('track.js'), { world: createWorld() });
    for (const knob of KNOBS) {
        assert.ok(knob.label.length <= 21, `${knob.label} fits the 126px column`);
        assert.ok(!/\(|\bm\b|°/.test(knob.label), `${knob.label} carries no unit: units live in the help`);
    }
});

test('the Edit switch chooses gates or parts, in the mouse mode only, gates by default', async () => {
    await assertEditSwitch();
});

test('parts are placed single or as a row, the crosshair takes a single one, and a nearly full track says so', async () => {
    await assertPartPlacing();
});

test('the selected part has its heading, its height and Delete; a row says its length and its pieces', async () => {
    await assertSelectedPart();
});

test('the parts list is asked for once per map and never shown on another', async () => {
    await assertPartListAskedOnce();
});

test('the parts list opens the race parts first, shows 100 rows at a time and searches names and folders', async () => {
    await assertPartList();
});

test('the search field of the parts pauses the game keys', async () => {
    await assertPartSearchGuard();
});

test('an empty Lua list of categories or files breaks nothing', async () => {
    await assertEmptyPartLists();
});

test('every help key the markup and the knob tables ask for exists, and every TIPS entry is asked for', async () => {
    const { TIPS } = await loadUiModule(MODULE('copy.js'), { world: createWorld() });
    const { KNOBS, PART_KNOBS } = await loadUiModule(MODULE('track.js'), { world: createWorld() });
    const used = new Set([...KNOBS, ...PART_KNOBS].map(knob => knob.tip));
    for (const source of vueSources()) {
        for (const [, key] of source.matchAll(/track\.tip\('([A-Za-z]+)'\)/g)) {
            used.add(key);
        }
        // A KnobRow names its help key as a plain attribute.
        for (const [, key] of source.matchAll(/<KnobRow[^>]*\stip="([A-Za-z]+)"/g)) {
            used.add(key);
        }
    }
    const known = new Set(Object.keys(TIPS));
    assert.deepEqual([...used].filter(key => !known.has(key)), [], 'keys asked for without an entry');
    assert.deepEqual([...known].filter(key => !used.has(key)), [], 'entries nothing asks for');
});

test('the shipped copy carries no dash', async () => {
    const { TIPS } = await loadUiModule(MODULE('copy.js'), { world: createWorld() });
    const { KNOBS, PART_KNOBS } = await loadUiModule(MODULE('track.js'), { world: createWorld() });
    const texts = [
        ...Object.values(TIPS).flatMap(entry => (typeof entry === 'function'
            ? [entry({ dirty: true, overwriteArmed: true, undoWhat: 'move CP 2' }),
                entry({ dirty: false, overwriteArmed: false, undoWhat: '' })]
            : [entry])),
        ...[...KNOBS, ...PART_KNOBS].map(knob => knob.label),
    ];
    for (const source of vueSources()) {
        const template = source.slice(0, source.indexOf('</template>'));
        texts.push(...template.replace(/<!--[\s\S]*?-->/g, '').split(/<[^>]*>/).map(part => part.trim()).filter(Boolean));
    }
    const json = JSON.parse(fs.readFileSync(path.join(APP_DIR, 'app.json'), 'utf8'));
    texts.push(json.name, json.description);
    assert.deepEqual(texts.filter(text => /--|—|–/.test(text)), []);
});

test('app.json: the directive uilayout derives the folder from, the plugin version, interactive, the shared corner', () => {
    const json = JSON.parse(fs.readFileSync(path.join(APP_DIR, 'app.json'), 'utf8'));
    assert.equal(json.directive, 'beamCompTrackEditor');
    assert.equal(json.domElement, '<beam-comp-track-editor></beam-comp-track-editor>');
    const mainLua = fs.readFileSync(path.join(REPO_DIR, 'server/main.lua'), 'utf8');
    assert.equal(json.version, mainLua.match(/^local PLUGIN_VERSION = "([^"]+)"/m)[1]);
    assert.ok(!('interactive' in json), 'every row is a control, so the frame takes the mouse');
    assert.equal(json.css.top, '90px');
    assert.equal(json.css.left, '50px');
});

test('Reset UI layout and the session sweep cover the track editor too', () => {
    const uilayout = fs.readFileSync(path.join(CLIENT_LUA, 'race/uilayout.lua'), 'utf8');
    const apps = uilayout.match(/^local BEAMCOMP_APPS = \{([^}]*)\}/m)[1];
    assert.ok(apps.includes('"beamCompTrackEditor"'), 'reset and swept with the others');
    const initLua = fs.readFileSync(path.join(CLIENT_LUA, 'init.lua'), 'utf8');
    assert.ok(initLua.includes('M.uilayout.ensure_visible("beamCompTrackEditor")'), 'GE shows the app by its directive');
});

test('the placement key name is the same in GE, the track editor and the controls window', async () => {
    const initLua = fs.readFileSync(path.join(CLIENT_LUA, 'init.lua'), 'utf8');
    const block = initLua.match(/^M\.tracks\.KEYS = \{([\s\S]*?)^\}/m)[1];
    const geActions = [...block.matchAll(/action = "([A-Za-z]+)"/g)].map(match => match[1]);
    const geWhats = [...block.matchAll(/what = "([a-z]+)"/g)].map(match => match[1]);
    const { TRACK_ACTIONS } = await loadUiModule(MODULE('keys.js'), { world: createWorld() });
    const { TRACK_KEYS } = await loadUiModule('/ui/modules/apps/BeamCompControls/bindings.js', { world: createWorld() });
    assert.deepEqual(geActions, ['beamcompTrackPlace'], 'one key: the order decides what a gate is');
    assert.deepEqual(TRACK_ACTIONS.map(entry => entry.action), geActions);
    assert.deepEqual(TRACK_ACTIONS.map(entry => entry.what), geWhats);
    assert.deepEqual(TRACK_KEYS.map(entry => entry.action), geActions);
});

test('no file but app.vue is named app*.vue', () => {
    assert.deepEqual(fs.readdirSync(APP_DIR).filter(file => /^app.*\.vue$/i.test(file)), ['app.vue']);
});
