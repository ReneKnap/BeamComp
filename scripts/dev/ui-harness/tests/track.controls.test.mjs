// The controls window's part of the track editor (ADR-0069, ADR-0061 amendment): a "Track editor" group with the
// placement key, for a race admin only (GE's trackKeys) and only for an action the engine knows. Without trackKeys the
// window is the window the parity suite compares with the Angular original.

import test from 'node:test';
import assert from 'node:assert/strict';
import { installDom } from '../lib/dom.mjs';
import { createWorld } from '../lib/world.mjs';
import { mountVueApp } from '../lib/vue.mjs';
import { PAYLOAD } from './controls.scenarios.mjs';

await installDom();

const ROUTE = 'pause.options.category';

// PAYLOAD plus what the engine reports once BeamMP registered the placement key: the action, and Ctrl+K on it.
function withTrackActions(payload = PAYLOAD) {
    const copy = JSON.parse(JSON.stringify(payload));
    copy.actions = { ...copy.actions, beamcompTrackPlace: {} };
    copy.bindings[0].contents.bindings.push({ action: 'beamcompTrackPlace', control: 'ctrl k' });
    return copy;
}

// PAYLOAD with the action registered but bound to nothing.
function withUnboundTrackAction(payload = PAYLOAD) {
    const copy = JSON.parse(JSON.stringify(payload));
    copy.actions = { ...copy.actions, beamcompTrackPlace: {} };
    return copy;
}

function rowLabels(app) {
    return app.queryAll('.bc-ctl-label').map(label => label.textContent.trim());
}

function hasGroup(app) {
    return app.queryAll('.bc-ctl-group').some(group => group.textContent.trim() === 'Track editor');
}

test('without trackKeys the window lists the two assists only', async () => {
    const app = await mountVueApp('BeamCompControls', { world: createWorld() });
    await app.emit('BeamCompControlsRoute', { route: ROUTE });
    await app.emit('InputBindingsChanged', withTrackActions());
    assert.deepEqual(rowLabels(app), ['Repair', 'Recover']);
    assert.ok(!hasGroup(app));
    await app.unmount();
});

test('for a race admin the placement key follows in its own group, one row with its chip', async () => {
    const app = await mountVueApp('BeamCompControls', { world: createWorld() });
    await app.emit('BeamCompControlsRoute', { route: ROUTE, trackKeys: true });
    await app.emit('InputBindingsChanged', withTrackActions());
    assert.ok(hasGroup(app));
    assert.deepEqual(rowLabels(app), ['Repair', 'Recover', 'Place gate']);
    const placeRow = app.queryAll('.bc-ctl-row')[2];
    assert.deepEqual([...placeRow.querySelectorAll('.bng-binding-stub')].map(stub => stub.dataset.deviceKey), ['ctrl k']);
    await app.unmount();
});

test('the order of the two answers does not matter', async () => {
    const app = await mountVueApp('BeamCompControls', { world: createWorld() });
    await app.emit('InputBindingsChanged', withTrackActions());
    assert.deepEqual(rowLabels(app), ['Repair', 'Recover']);
    await app.emit('BeamCompControlsRoute', { route: ROUTE, trackKeys: true });
    assert.deepEqual(rowLabels(app), ['Repair', 'Recover', 'Place gate']);
    await app.unmount();
});

test('an action the engine does not know gets no row', async () => {
    const app = await mountVueApp('BeamCompControls', { world: createWorld() });
    await app.emit('BeamCompControlsRoute', { route: ROUTE, trackKeys: true });
    await app.emit('InputBindingsChanged', PAYLOAD);
    assert.deepEqual(rowLabels(app), ['Repair', 'Recover']);
    assert.ok(!hasGroup(app), 'no heading over nothing');
    await app.unmount();
});

test('the placement key is bound like an assist: its unassigned chip starts a capture for its action', async () => {
    const world = createWorld();
    const app = await mountVueApp('BeamCompControls', { world });
    await app.emit('BeamCompControlsRoute', { route: ROUTE, trackKeys: true });
    await app.emit('InputBindingsChanged', withUnboundTrackAction());
    const placeRow = app.queryAll('.bc-ctl-row')[2];
    placeRow.querySelector('.bc-ctl-na').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    await app.settle();
    assert.equal(world.storeCalls.filter(call => call.call === 'captureBinding').length, 1);
    assert.ok(app.texts().includes('Press a key for Place gate. Right-click to cancel.'), app.texts().join(' | '));
    world.store.captures[0].resolve({ devName: 'keyboard0', control: 'l', controlType: 'key' });
    await app.settle();
    const written = world.storeCalls.filter(call => call.call === 'addNewBinding');
    assert.equal(written.length, 1);
    assert.equal(written[0].args[0].action, 'beamcompTrackPlace');
    assert.equal(written[0].args[0].control, 'l');
    await app.unmount();
});
