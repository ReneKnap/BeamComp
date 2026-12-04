// The controls window's part of the track editor (ADR-0069, ADR-0061 amendment): a "Track editor" group with the three
// placement keys, for a race admin only (GE's trackKeys) and only for actions the engine knows. Without trackKeys the
// window is the window the parity suite compares with the Angular original.

import test from 'node:test';
import assert from 'node:assert/strict';
import { installDom } from '../lib/dom.mjs';
import { createWorld } from '../lib/world.mjs';
import { mountVueApp } from '../lib/vue.mjs';
import { PAYLOAD } from './controls.scenarios.mjs';

await installDom();

const ROUTE = 'pause.options.category';

// PAYLOAD plus what the engine reports once BeamMP registered the three keys: the actions, and Ctrl+K on the start.
function withTrackActions(payload = PAYLOAD) {
    const copy = JSON.parse(JSON.stringify(payload));
    copy.actions = { ...copy.actions, beamcompTrackStart: {}, beamcompTrackCheckpoint: {}, beamcompTrackFinish: {} };
    copy.bindings[0].contents.bindings.push({ action: 'beamcompTrackStart', control: 'ctrl k' });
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

test('for a race admin the three keys follow in their own group, with their chips', async () => {
    const app = await mountVueApp('BeamCompControls', { world: createWorld() });
    await app.emit('BeamCompControlsRoute', { route: ROUTE, trackKeys: true });
    await app.emit('InputBindingsChanged', withTrackActions());
    assert.ok(hasGroup(app));
    assert.deepEqual(rowLabels(app), ['Repair', 'Recover', 'Track start', 'Track checkpoint', 'Track finish']);
    const startRow = app.queryAll('.bc-ctl-row')[2];
    assert.deepEqual([...startRow.querySelectorAll('.bng-binding-stub')].map(stub => stub.dataset.deviceKey), ['ctrl k']);
    await app.unmount();
});

test('the order of the two answers does not matter', async () => {
    const app = await mountVueApp('BeamCompControls', { world: createWorld() });
    await app.emit('InputBindingsChanged', withTrackActions());
    assert.deepEqual(rowLabels(app), ['Repair', 'Recover']);
    await app.emit('BeamCompControlsRoute', { route: ROUTE, trackKeys: true });
    assert.deepEqual(rowLabels(app), ['Repair', 'Recover', 'Track start', 'Track checkpoint', 'Track finish']);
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

test('a track key is rebound like an assist: its unassigned chip starts a capture for its action', async () => {
    const world = createWorld();
    const app = await mountVueApp('BeamCompControls', { world });
    await app.emit('BeamCompControlsRoute', { route: ROUTE, trackKeys: true });
    await app.emit('InputBindingsChanged', withTrackActions());
    const finishRow = app.queryAll('.bc-ctl-row')[4];
    finishRow.querySelector('.bc-ctl-na').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    await app.settle();
    assert.equal(world.storeCalls.filter(call => call.call === 'captureBinding').length, 1);
    assert.ok(app.texts().includes('Press a key for Track finish. Right-click to cancel.'), app.texts().join(' | '));
    world.store.captures[0].resolve({ devName: 'keyboard0', control: 'l', controlType: 'key' });
    await app.settle();
    const written = world.storeCalls.filter(call => call.call === 'addNewBinding');
    assert.equal(written.length, 1);
    assert.equal(written[0].args[0].action, 'beamcompTrackFinish');
    assert.equal(written[0].args[0].control, 'l');
    await app.unmount();
});
