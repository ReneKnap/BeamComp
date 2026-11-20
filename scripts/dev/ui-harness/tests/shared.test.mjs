// client/ui/modules/apps/BeamCompShared: the GE call wrapper (byte for byte against the Angular apps' own
// helpers), asArray, the guarded hooks, the error boundary, the component probe.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createVfs } from '../lib/vfs.mjs';
import { createWorld } from '../lib/world.mjs';
import { loadUiModule, mountVueApp } from '../lib/vue.mjs';
import { angularOriginal } from '../lib/angular.mjs';
import { installDom } from '../lib/dom.mjs';
import { assertErrorContainedAfterMount, mountBoundaryFixture } from './shared.checks.mjs';

await installDom();

const SHARED = '/ui/modules/apps/BeamCompShared';
const FIXTURE_DIR = '/ui/modules/apps/HarnessFixture';

function loadShared(file, world = createWorld()) {
    return loadUiModule(`${SHARED}/${file}`, { world });
}

function fixtureVfs(files) {
    const vfs = createVfs();
    for (const [name, source] of Object.entries(files)) {
        vfs.overlay.set(`${FIXTURE_DIR}/${name}`, source);
    }
    return vfs;
}

// The source of one top-level helper of an Angular app.js, from `function <name>(` to its closing brace.
function angularHelper(folder, name, bngApi) {
    const source = angularOriginal(folder, 'app.js');
    const start = source.indexOf(`function ${name}(`);
    assert.ok(start >= 0, `${folder}/app.js has no ${name}`);
    let depth = 0;
    let end = source.indexOf('{', start);
    for (; end < source.length; end++) {
        depth += source[end] === '{' ? 1 : source[end] === '}' ? -1 : 0;
        if (depth === 0) {
            break;
        }
    }
    return new Function('bngApi', `${source.slice(start, end + 1)}\nreturn ${name};`)(bngApi);
}

const AWKWARD_ARGUMENTS = ['MainGrid', "it's", 'back\\slash', "both \\' at once", 'ÄÖÜ é ß', '', 42, '{"a":"b"}'];

test('callInit, callInitNumber and the panels\' helpers send the same bytes', async () => {
    const world = createWorld();
    const ge = await loadShared('ge.js', world);
    const angularCalls = [];
    const bngApi = { engineLua: code => angularCalls.push(code) };
    for (const folder of ['BeamCompSetup', 'BeamCompGridEditor']) {
        const geLuaArg = angularHelper(folder, 'geLuaArg', bngApi);
        const geLuaArgs = angularHelper(folder, 'geLuaArgs', bngApi);
        const geCall = angularHelper(folder, 'geCall', bngApi);
        for (const value of AWKWARD_ARGUMENTS) {
            geLuaArg('grid_save', value);
            ge.callInit('grid_save', value);
            geLuaArgs('grid_assign', value, 'x');
            ge.callInit('grid_assign', value, 'x');
        }
        geCall('close_setup');
        ge.callInit('close_setup');
    }
    const geLuaNum = angularHelper('BeamCompGridEditor', 'geLuaNum', bngApi);
    for (const value of [12, '7', 0.25, -3, 'abc', NaN, Infinity]) {
        geLuaNum('grid_set_preview', value);
        ge.callInitNumber('grid_set_preview', value);
    }
    assert.equal(world.lua.length, angularCalls.length);
    assert.deepEqual(world.lua, angularCalls);
});

test("callInitIfLoaded with oneLine sends the controls window's note bytes", async () => {
    const world = createWorld();
    const ge = await loadShared('ge.js', world);
    const angularCalls = [];
    const source = angularOriginal('BeamCompControls', 'app.js');
    const body = source.slice(source.indexOf('function geNote('), source.indexOf('// PROBE 1'));
    const geNote = new Function('geLua', `${body}\nreturn geNote;`)(code => angularCalls.push(code));
    for (const message of ['plain', "it's", 'back\\slash', 'line\r\nbreak\nand\rmore', 'x'.repeat(300)]) {
        geNote(message);
        ge.callInitIfLoaded('note_controls', ge.oneLine(message));
    }
    assert.deepEqual(world.lua, angularCalls);
});

test('the HUD and controls form: if beamcomp_init then ... end', async () => {
    const world = createWorld();
    const ge = await loadShared('ge.js', world);
    ge.callInitIfLoaded('note_hud_alive');
    ge.engineLua('extensions.core_input_bindings.notifyUI("beamcomp controls window")');
    assert.deepEqual(world.lua, [
        'if beamcomp_init then beamcomp_init.note_hud_alive() end',
        'extensions.core_input_bindings.notifyUI("beamcomp controls window")',
    ]);
});

test('without the bridge api nothing is sent and nothing throws', async () => {
    const world = createWorld();
    const ge = await loadShared('ge.js', world);
    world.bridge.api = null;
    assert.equal(ge.callInit('close_setup'), false);
    assert.equal(ge.engineLua('x()'), false);
    assert.deepEqual(world.lua, []);
});

test('asArray keeps a list and turns everything else into []', async () => {
    const { asArray } = await loadShared('lists.js');
    const list = [1, 2];
    assert.equal(asArray(list), list);
    for (const value of [{}, { 0: 'a' }, null, undefined, 'x', 3]) {
        assert.deepEqual(asArray(value), []);
    }
});

test('sharedLocation names the folder the game runtime loaded the helpers from', async () => {
    const { sharedLocation, SHARED_BUILD } = await loadShared('build.js');
    assert.equal(sharedLocation(), SHARED);
    assert.match(SHARED_BUILD, /^vuebase-r\d+$/);
});

test('componentProblem: missing component, missing prop, usable component', async () => {
    const { componentProblem } = await loadShared('errors.js');
    const binding = { props: { device: String, deviceKey: String, showUnassigned: Boolean } };
    assert.equal(componentProblem(undefined, 'BngBinding', ['device']), "the game's BngBinding component is missing");
    assert.equal(componentProblem(binding, 'BngBinding', ['device', 'control']), "BngBinding has no 'control' prop");
    assert.equal(componentProblem(binding, 'BngBinding', ['device', 'deviceKey']), null);
    assert.equal(componentProblem({ props: ['device'] }, 'X', ['device']), null);
});

test('noteReporter writes one flat line through the GE note function', async () => {
    const world = createWorld();
    const { noteReporter } = await loadShared('errors.js', world);
    noteReporter('note_controls')("first\nsecond 'quoted'");
    assert.deepEqual(world.lua, ["if beamcomp_init then beamcomp_init.note_controls('first second \\'quoted\\'') end"]);
});

const HOOKS_APP = `<template><div class="fx">{{ last }}</div></template>
<script setup>
import { ref } from 'vue';
import { useHooks } from '../BeamCompShared/hooks.js';
const last = ref('none');
const reports = window.__fixtureReports;
const hooks = useHooks(line => reports.push(line));
hooks.on('Boom', () => { throw new Error('kaput'); });
hooks.on('Boom', () => { last.value = 'second listener ran'; });
const off = hooks.on('Once', () => { last.value = 'once'; off(); });
</script>`;

test('a throwing hook handler stays inside: reported once, later listeners still run', async () => {
    window.__fixtureReports = [];
    const world = createWorld();
    const app = await mountVueApp('HarnessFixture', { world, vfs: fixtureVfs({ 'app.vue': HOOKS_APP }) });
    await app.emit('Boom');
    await app.emit('Boom');
    assert.deepEqual(app.texts(), ['second listener ran']);
    assert.deepEqual(window.__fixtureReports, ['hook Boom threw: Error: kaput']);
    await app.emit('Once');
    assert.equal(world.bus.listenerCount('Once'), 0, 'on() returns the function that removes the listener');
    await app.unmount();
    assert.equal(world.bus.listenerCount('Boom'), 0, 'useEvents lets go on unmount');
});

test('the boundary writes the mount line with the UI build and where the shared helpers came from', async () => {
    const app = await mountBoundaryFixture('none');
    assert.deepEqual(window.__fixtureReports, [`vue app mounted (ui test-build, shared vuebase-r1 from ${SHARED})`]);
    await app.unmount();
});

test('after the mount an error is reported and contained, the app stays', async () => {
    await assertErrorContainedAfterMount();
});

test('an error while mounting travels on to the game error box, reported first', async () => {
    const app = await mountBoundaryFixture('setup');
    assert.equal(app.hostErrors.length, 1);
    assert.ok(app.query('.harness-error-box'), 'the host shows its error box');
    assert.deepEqual(window.__fixtureReports, [
        'error while mounting in setup function: Error: setup failed',
        `vue app mounted with 1 error(s), handed to the game (ui test-build, shared vuebase-r1 from ${SHARED})`,
    ]);
    await app.unmount();
});

test('more than 20 different errors end in one line saying so', async () => {
    const app = await mountBoundaryFixture('varied');
    for (let click = 0; click < 25; click++) {
        await app.click('.boom');
    }
    const errorLines = window.__fixtureReports.slice(1);
    assert.equal(errorLines.length, 21);
    assert.equal(errorLines[20], 'more than 20 different errors, the rest are not reported');
    await app.unmount();
});
