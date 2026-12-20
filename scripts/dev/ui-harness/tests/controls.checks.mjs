// Checks of the Vue controls window that the Angular original has no counterpart for: the BngBinding drawing
// path, the probes that guard it, the mount line, the hook guard. Plain functions, so the normal suite runs them
// against the real files and the mutation suite runs them against changed copies (and expects them to fail).

import assert from 'node:assert/strict';
import { createWorld } from '../lib/world.mjs';
import { mountVueApp } from '../lib/vue.mjs';
import { PAYLOAD } from './controls.scenarios.mjs';

export const MOUNT_LINE = "if beamcomp_init then beamcomp_init.note_controls('vue app mounted (ui 0.11.0-aicontrol-avoidcars-r1/2026-12-20, shared vuebase-r1 from /ui/modules/apps/BeamCompShared)') end";

// Repair holds keyboard0 insert, Recover holds nothing: one bound chip and one unassigned chip.
const ONE_KEY = {
    bindings: [{ devname: 'keyboard0', contents: { bindings: [{ action: 'recover_vehicle', control: 'insert' }] } }],
    bindingTemplate: {},
};

function probeLineOf(world) {
    return world.lua.find(line => line.includes('bindings drawn by')) || null;
}

async function openWindow({ world = createWorld(), timers, vfs, payload = PAYLOAD } = {}) {
    const app = await mountVueApp('BeamCompControls', { world, timers, vfs });
    await app.emit('BeamCompControlsRoute', { route: 'pause.options.category' });
    await app.emit('InputBindingsChanged', payload);
    return app;
}

export async function assertBindingDrawn({ timers, vfs } = {}) {
    const world = createWorld();
    const app = await openWindow({ world, timers, vfs, payload: ONE_KEY });
    const drawn = app.queryAll('.bng-binding-stub')
        .map(stub => [stub.dataset.device, stub.dataset.deviceKey, stub.dataset.showUnassigned]);
    assert.deepEqual(drawn, [
        ['keyboard0', 'insert', 'false'],
        [undefined, undefined, 'true'],
    ], 'a bound chip hands over device and key, the unassigned chip asks for [N/A]');
    assert.equal(app.queryAll('.bc-ctl-dev').length, 0, 'no fallback chip next to the game component');
    assert.equal(probeLineOf(world), "if beamcomp_init then beamcomp_init.note_controls('bindings drawn by the game\\'s own BngBinding component; rebinding in the window; settings open the new options ui (\\'pause.options.category\\')') end");
    await app.unmount();
}

// `variant` breaks the drawing touchpoint the way a game update could; the window must fall back and say why.
export async function assertDrawingProbe(variant, expectedReason, { timers, vfs } = {}) {
    const world = createWorld();
    variant(world);
    const app = await openWindow({ world, timers, vfs, payload: ONE_KEY });
    assert.equal(app.queryAll('.bng-binding-stub').length, 0, 'the broken component is not used');
    assert.deepEqual(app.texts().slice(3, 7), ['Repair', 'Repairs your car.', 'keyboard0', 'Insert']);
    assert.ok(probeLineOf(world).includes(`bindings drawn by the built-in fallback (${expectedReason});`), probeLineOf(world));
    await app.unmount();
}

export const DRAWING_VARIANTS = {
    'component missing': {
        variant: world => world.components.set('BngBinding', undefined),
        reason: "the game\\'s BngBinding component is missing",
    },
    'prop renamed': {
        variant: world => world.components.set('BngBinding', {
            name: 'BngBinding',
            props: { device: [String, Array], control: String, showUnassigned: Boolean },
            render: () => null,
        }),
        reason: "BngBinding has no \\'deviceKey\\' prop",
    },
    'store cannot draw': {
        variant: world => world.store.remove('makeViewerObj'),
        reason: 'window.bngVue.controls.makeViewerObj is missing',
    },
};

export async function assertMountLine({ timers, vfs } = {}) {
    const world = createWorld();
    const app = await mountVueApp('BeamCompControls', { world, timers, vfs });
    assert.deepEqual(world.lua, [
        'extensions.core_input_bindings.notifyUI("beamcomp controls window")',
        'if beamcomp_init then beamcomp_init.request_controls_route() end',
        MOUNT_LINE,
    ]);
    await app.unmount();
}

// A payload that throws while the window reads it: the hook handler must not let that reach the game's bus,
// must say so once in the client log, and must leave the window standing.
export async function assertHookGuard({ timers, vfs } = {}) {
    const world = createWorld();
    const app = await mountVueApp('BeamCompControls', { world, timers, vfs });
    const poisoned = {
        bindings: [{
            devname: 'keyboard0',
            contents: { bindings: [{ action: 'recover_vehicle', get control() { throw new Error('poisoned payload'); } }] },
        }],
    };
    await app.emit('InputBindingsChanged', poisoned);
    await app.emit('InputBindingsChanged', poisoned);
    const reports = world.lua.filter(line => line.includes('threw'));
    assert.deepEqual(reports, ["if beamcomp_init then beamcomp_init.note_controls('hook InputBindingsChanged threw: Error: poisoned payload') end"]);
    assert.ok(app.texts().includes('BeamComp assist keys'), 'the window is still there');
    await app.emit('InputBindingsChanged', ONE_KEY);
    assert.ok(app.texts().includes('Insert') || app.queryAll('.bng-binding-stub').length > 0, 'and still listening');
    await app.unmount();
}
