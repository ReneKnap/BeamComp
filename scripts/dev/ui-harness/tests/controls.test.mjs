// The Vue controls window where it has no Angular counterpart to be compared with (controls-parity.test.mjs
// covers everything else): drawing with the game's BngBinding, the probes in front of it, the UI build marker,
// the hook guard, and the pieces of the CLAUDE.md section "Borrowing the game's own UI" that live in the window.

import test from 'node:test';
import assert from 'node:assert/strict';
import { installDom } from '../lib/dom.mjs';
import { createWorld } from '../lib/world.mjs';
import { loadUiModule, mountVueApp } from '../lib/vue.mjs';
import {
    assertBindingDrawn,
    assertDrawingProbe,
    assertHookGuard,
    assertMountLine,
    DRAWING_VARIANTS,
} from './controls.checks.mjs';

await installDom();

test('the chips draw with the game BngBinding: device and key handed over, [N/A] asked for', async () => {
    await assertBindingDrawn();
});

for (const [name, { variant, reason }] of Object.entries(DRAWING_VARIANTS)) {
    test(`a broken drawing touchpoint falls back and names it: ${name}`, async () => {
        await assertDrawingProbe(variant, reason);
    });
}

test('the mount line proves the Vue window, its build and the shared helpers', async () => {
    await assertMountLine();
});

test('a payload that throws stays inside the hook handler', async () => {
    await assertHookGuard();
});

test('BINDING_PROPS is what the window probes and what the chips hand over', async () => {
    const { BINDING_PROPS } = await loadUiModule('/ui/modules/apps/BeamCompControls/bindings.js', { world: createWorld() });
    assert.deepEqual(BINDING_PROPS, ['device', 'deviceKey', 'showUnassigned']);
});

test('the window keeps the Angular slot\'s user-select: none on its root', async () => {
    const app = await mountVueApp('BeamCompControls', { world: createWorld() });
    const css = [...document.head.querySelectorAll('style')].map(style => style.textContent).join('\n');
    assert.match(css, /\.bc-controls\[data-v-bng-[a-z0-9]+\]\s*\{[^}]*user-select:\s*none/);
    await app.unmount();
});

test('unmounting without a capture asks GE for nothing more', async () => {
    const world = createWorld();
    const app = await mountVueApp('BeamCompControls', { world });
    const before = world.lua.length;
    await app.unmount();
    assert.equal(world.lua.length, before, 'no release call when nothing was armed');
});

test('the store is read at call time, never cached at mount', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const world = createWorld();
    const app = await mountVueApp('BeamCompControls', { world, timers: t.mock.timers });
    await app.emit('BeamCompControlsRoute', { route: 'pause.options.category' });
    await app.emit('InputBindingsChanged', { bindings: [{ devname: 'keyboard0', contents: { bindings: [{ action: 'recover_vehicle', control: 'insert' }] } }] });
    const later = createWorld();
    window.bngVue = { controls: later.store };
    await app.click('.bc-ctl-chip', 0);
    assert.deepEqual(later.storeCalls.map(call => call.call), ['captureBinding']);
    assert.deepEqual(world.storeCalls, []);
    await app.unmount();
});
