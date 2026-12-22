// Checks of the Vue grid editor that the Angular original has no counterpart for: the mount line, the hook guard,
// the pointer capture of the plan's drag and the first-press proof lines. Plain functions, so the normal suite runs
// them against the real files and the mutation suite runs them against changed copies (and expects them to fail).

import assert from 'node:assert/strict';
import { createWorld } from '../lib/world.mjs';
import { createVfs } from '../lib/vfs.mjs';
import { mountVueApp } from '../lib/vue.mjs';
import { gridData, gridList, gridState } from './grid.fixtures.mjs';
import { APP, find, pointer } from './grid.scenarios.mjs';

export const UI_BUILD = '0.11.0-aicontrol-avoidcars-r1/2026-12-20';
export const MOUNT_LINE = `[beamcomp.ui] grid editor: vue app mounted (ui ${UI_BUILD}, shared vuebase-r2 from /ui/modules/apps/BeamCompShared)`;

// Mount with the CEF console captured: consoleReporter writes there, and BeamNG copies it into beamng.log.
export async function mountCapturingConsole({ world = createWorld(), timers, vfs = createVfs() } = {}) {
    const lines = [];
    const original = console.info;
    console.info = (...args) => lines.push(args.join(' '));
    try {
        const app = await mountVueApp(APP, { world, timers, vfs });
        return { app, world, lines, restore: () => { console.info = original; } };
    } catch (error) {
        console.info = original;
        throw error;
    }
}

async function openSession(app) {
    await app.emit('BeamCompGridData', gridData());
    await app.emit('BeamCompGridList', gridList());
    await app.emit('BeamCompGridState', gridState());
}

export const GUARD_LINE = "[beamcomp.ui] grid editor: fields pause the game keys through the game's vBngTextInput directive";

export async function assertMountLine({ timers, vfs } = {}) {
    const mounted = await mountCapturingConsole({ timers, vfs });
    try {
        assert.deepEqual(mounted.lines, [GUARD_LINE, MOUNT_LINE]);
        assert.deepEqual(mounted.world.lua, ['beamcomp_init.request_grid_data()']);
        await mounted.app.unmount();
    } finally {
        mounted.restore();
    }
}

// A payload that throws while the panel reads it: the guard keeps it off the game's bus, says so once, and the panel
// stays standing and listening.
export async function assertHookGuard({ timers, vfs } = {}) {
    const mounted = await mountCapturingConsole({ timers, vfs });
    const { app, lines } = mounted;
    try {
        await openSession(app);
        const poisoned = { ...gridState(), get segments() { throw new Error('poisoned payload'); } };
        await app.emit('BeamCompGridState', poisoned);
        await app.emit('BeamCompGridState', poisoned);
        assert.deepEqual(lines.filter(line => line.includes('threw')),
            ['[beamcomp.ui] grid editor: hook BeamCompGridState threw: Error: poisoned payload']);
        assert.ok(app.texts().includes('Grid Editor'), 'the panel is still there');
        await app.emit('BeamCompGridState', gridState({ direction: 'reverse' }));
        assert.ok(app.query('.bc-seg button.on').textContent.includes('Reverse'), 'and still listening');
        await app.unmount();
    } finally {
        mounted.restore();
    }
}

// Every field of the panel carries the game's typing guard (the Angular panel's fields got it from the game's global
// input directive), and focus and blur reach it.
export async function assertTypingGuard({ timers, vfs } = {}) {
    const mounted = await mountCapturingConsole({ timers, vfs });
    const { app, world } = mounted;
    try {
        await openSession(app);
        const fields = app.queryAll('input');
        assert.equal(fields.length, 12, 'seven layout knobs, two height knobs, the preview count, the breakpoint, the name');
        assert.equal((world.textInput || []).filter(entry => entry.startsWith('mounted')).length, fields.length);
        world.textInput.length = 0;
        const name = app.query('input[type=text]');
        name.focus();
        name.blur();
        assert.deepEqual(world.textInput, ['focus text', 'blur text']);
        await app.unmount();
    } finally {
        mounted.restore();
    }
}

// Without a usable game directive the fields fall back to what the Angular directive sent, and the line says why.
export async function assertTypingGuardFallback({ timers, vfs } = {}) {
    const world = createWorld();
    world.components.set('vBngTextInput', { mounted() {} });
    const mounted = await mountCapturingConsole({ world, timers, vfs });
    const { app } = mounted;
    try {
        assert.equal(mounted.lines[0], '[beamcomp.ui] grid editor: fields pause the game keys through the built-in fallback (vBngTextInput has no beforeUnmount hook)');
        await openSession(app);
        const before = world.lua.length;
        const rowGap = app.queryAll('input')[3];
        rowGap.focus();
        rowGap.blur();
        rowGap.focus();
        await app.emit('BeamCompGridState', { active: false, segments: {} });
        assert.deepEqual(world.lua.slice(before), ['setCEFTyping(true)', 'setCEFTyping(false)', 'setCEFTyping(true)', 'setCEFTyping(false)'],
            'focus, blur, focus, and the field going away with the session');
        await app.unmount();
    } finally {
        mounted.restore();
    }
}

// The plan's press takes the pointer capture, the way the game's drag.js does, and gives it back at the release.
export async function assertPointerCapture({ timers, vfs } = {}) {
    const mounted = await mountCapturingConsole({ timers, vfs });
    const { app } = mounted;
    try {
        await openSession(app);
        const strip = find(app, '.bc-plan');
        const calls = [];
        strip.setPointerCapture = id => calls.push(`capture ${id}`);
        strip.releasePointerCapture = id => calls.push(`release ${id}`);
        await pointer(app, strip, 'pointerdown', { pointerId: 9 });
        await pointer(app, strip, 'pointermove', { pointerId: 9, clientX: 150 });
        await pointer(app, strip, 'pointerup', { pointerId: 9, clientX: 150, buttons: 0 });
        assert.deepEqual(calls, ['capture 9', 'release 9']);
        await app.unmount();
    } finally {
        mounted.restore();
    }
}

// The first three presses of a mount log whatever they did, the in-game proof of the drag; the fourth does not.
export async function assertFirstPressLines({ timers, vfs } = {}) {
    const mounted = await mountCapturingConsole({ timers, vfs });
    const { app, world } = mounted;
    try {
        await openSession(app);
        const strip = find(app, '.bc-plan');
        for (let press = 0; press < 4; press++) {
            await pointer(app, strip, 'pointerdown');
            await pointer(app, strip, 'pointermove', { clientX: 150 });
            await pointer(app, strip, 'pointerup', { clientX: 150, buttons: 0 });
        }
        const proofs = world.lua.filter(line => line.includes("note_grid_plan('first press "));
        assert.equal(proofs.length, 3, proofs.join(' | '));
        proofs.forEach((line, index) => assert.ok(
            line.startsWith(`beamcomp_init.note_grid_plan('first press ${index + 1} of 3, press via pointer: 1 move (button reported held), 50 px from the press, ended by pointerup, `),
            line));
        await app.unmount();
    } finally {
        mounted.restore();
    }
}
