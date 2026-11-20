// Scenarios of the controls window, written once and run against both the Angular original and the Vue port.
// Each returns a transcript: at every checkpoint the visible text plus the GE payloads and controls-store calls
// sent since the previous checkpoint. The parity test compares the two transcripts line by line.

import assert from 'node:assert/strict';
import { createWorld } from '../lib/world.mjs';
import { mountAngularApp } from '../lib/angular.mjs';
import { mountVueApp } from '../lib/vue.mjs';

const TRANSLATIONS = new Map([['ui.inputActions.vehicle.horn.title', 'Horn']]);

// Chips in document order once PAYLOAD is drawn:
//   0 Repair keyboard0 insert   1 Repair xinput0 btn_y (stored twice)   2 Repair +
//   3 Recover keyboard0 home    4 Recover +                 (xinput0 btn_x is `unused`, so hidden)
export const PAYLOAD = {
    bindings: [
        {
            devname: 'keyboard0',
            contents: {
                devicetype: 'keyboard',
                bindings: [
                    { action: 'recover_vehicle', control: 'insert' },
                    { action: 'recover_vehicle_alt', control: 'home' },
                    { action: 'horn', control: 'h' },
                    { action: 'parkingbrake', control: 'space' },
                ],
            },
        },
        {
            devname: 'xinput0',
            contents: {
                devicetype: 'xinput',
                bindings: [
                    { action: 'recover_vehicle', control: 'btn_y' },
                    { action: 'recover_vehicle', control: 'btn_y' },
                    { action: 'recover_vehicle_alt', control: 'btn_x', unused: true },
                ],
            },
        },
    ],
    bindingTemplate: { isLinear: false, isInverted: false, deadzoneResting: 0 },
    actions: {
        horn: { title: 'ui.inputActions.vehicle.horn.title' },
        parkingbrake: { title: 'ui.inputActions.vehicle.parkingbrake.title' },
    },
};

const RIGHT_CLICK = { devName: 'mouse0', control: 'button1', controlType: 'button', value: 1 };

function key(control, devName = 'keyboard0') {
    return { devName, control, controlType: 'key', value: 0 };
}

function recorder(driver) {
    const { world } = driver;
    const log = [];
    let luaSeen = 0;
    let storeSeen = 0;
    return {
        log,
        checkpoint(label) {
            log.push({
                label,
                texts: driver.texts(),
                lua: world.lua.slice(luaSeen),
                store: world.storeCalls.slice(storeSeen),
            });
            luaSeen = world.lua.length;
            storeSeen = world.storeCalls.length;
        },
    };
}

async function open(driver, { route = 'pause.options.category', payload = PAYLOAD } = {}) {
    await driver.emit('BeamCompControlsRoute', { route });
    await driver.emit('InputBindingsChanged', payload);
}

async function resolveCapture(driver, index, result) {
    driver.world.store.captures[index].resolve(result);
    await driver.settle();
}

// name -> { prepare(world) before the mount, run(driver, checkpoint) }
export const SCENARIOS = {
    'mount, route answer and bindings push': {
        async run(driver, checkpoint) {
            checkpoint('mounted');
            await driver.emit('BeamCompControlsRoute', { route: 'pause.options.category' });
            checkpoint('route answered');
            await driver.emit('InputBindingsChanged', PAYLOAD);
            checkpoint('bindings drawn');
            await driver.emit('InputBindingsChanged', PAYLOAD);
            checkpoint('bindings again: the duplicate line is not repeated');
        },
    },
    'change a key on its chip': {
        async run(driver, checkpoint) {
            await open(driver);
            checkpoint('open');
            await driver.click('.bc-ctl-chip', 0);
            checkpoint('capturing');
            await resolveCapture(driver, 0, key('f5'));
            checkpoint('written');
        },
    },
    'add a key with +': {
        async run(driver, checkpoint) {
            await open(driver);
            await driver.click('.bc-ctl-add', 1);
            checkpoint('capturing');
            await resolveCapture(driver, 0, key('f6'));
            checkpoint('written');
        },
    },
    'a key the action already holds is refused': {
        async run(driver, checkpoint) {
            await open(driver);
            await driver.click('.bc-ctl-add', 0);
            await resolveCapture(driver, 0, key('insert'));
            checkpoint('refused');
            await driver.click('.bc-ctl-chip', 3);
            await resolveCapture(driver, 1, key('btn_x', 'xinput0'));
            checkpoint('a hidden entry counts as held');
        },
    },
    'a key another action holds is written and named': {
        async run(driver, checkpoint) {
            await open(driver);
            await driver.click('.bc-ctl-add', 0);
            await resolveCapture(driver, 0, key('h'));
            checkpoint('translated name');
            await driver.click('.bc-ctl-add', 0);
            await resolveCapture(driver, 1, key('space'));
            checkpoint('untranslated name falls back to the action');
            await driver.click('.bc-ctl-add', 0);
            await resolveCapture(driver, 2, key('btn_x', 'xinput0'));
            checkpoint('an unused binding of another action is no conflict');
        },
    },
    'an axis and an empty capture write nothing': {
        async run(driver, checkpoint) {
            await open(driver);
            await driver.click('.bc-ctl-chip', 0);
            await resolveCapture(driver, 0, { devName: 'xinput0', control: 'thumblx', controlType: 'axis' });
            checkpoint('axis');
            await driver.click('.bc-ctl-chip', 0);
            await resolveCapture(driver, 1, {});
            checkpoint('nothing captured');
        },
    },
    'the backstop ends a capture after 8 s': {
        async run(driver, checkpoint) {
            await open(driver);
            await driver.click('.bc-ctl-chip', 0);
            await driver.advance(7999);
            checkpoint('still capturing');
            await driver.advance(1);
            checkpoint('timed out');
        },
    },
    'right-click cancels, the late resolution writes nothing': {
        async run(driver, checkpoint) {
            await open(driver);
            await driver.click('.bc-ctl-chip', 0);
            await driver.emit('RawInputChanged', key('a'));
            checkpoint('another key is not a cancel');
            await driver.emit('RawInputChanged', RIGHT_CLICK);
            checkpoint('cancelled');
            await resolveCapture(driver, 0, key('f7'));
            checkpoint('late resolution ignored');
        },
    },
    'a stale capture never writes into the next one': {
        async run(driver, checkpoint) {
            await open(driver);
            await driver.click('.bc-ctl-chip', 0);
            await driver.emit('RawInputChanged', RIGHT_CLICK);
            await driver.click('.bc-ctl-add', 1);
            checkpoint('second capture running');
            await resolveCapture(driver, 0, key('f8'));
            checkpoint('first promise resolved into nothing');
            await resolveCapture(driver, 1, key('f9'));
            checkpoint('second capture written to its own row');
        },
    },
    'the x removes one entry, or every copy of a pair': {
        async run(driver, checkpoint) {
            await open(driver);
            await driver.click('.bc-ctl-del', 0);
            checkpoint('one entry');
            await driver.click('.bc-ctl-del', 1);
            checkpoint('two copies in one call');
        },
    },
    'without deleteBindings the x removes one copy per click': {
        prepare: world => world.store.remove('deleteBindings'),
        async run(driver, checkpoint) {
            await open(driver);
            await driver.click('.bc-ctl-del', 1);
            checkpoint('one of two');
        },
    },
    'throws from the store are reported, not raised': {
        prepare: world => {
            world.store.fail('captureBinding', new Error('capture broke'));
            world.store.fail('deleteBinding', new Error('delete broke'));
        },
        async run(driver, checkpoint) {
            await open(driver);
            await driver.click('.bc-ctl-chip', 0);
            checkpoint('could not start');
            await driver.click('.bc-ctl-del', 0);
            checkpoint('could not remove');
        },
    },
    'a write that throws is reported': {
        prepare: world => world.store.fail('updateBinding', new Error('save broke')),
        async run(driver, checkpoint) {
            await open(driver);
            await driver.click('.bc-ctl-chip', 0);
            await resolveCapture(driver, 0, key('f10'));
            checkpoint('could not save');
        },
    },
    'the gear menu: reset, outside click, hidden during a capture': {
        async run(driver, checkpoint) {
            await open(driver);
            await driver.click('.bc-ctl-gear-head');
            checkpoint('menu open');
            await driver.click('.bc-ctl-menu-act');
            checkpoint('reset sent, menu closed');
            await driver.click('.bc-ctl-gear-head');
            await driver.clickOutside();
            checkpoint('outside click closed it');
            await driver.click('.bc-ctl-gear-head');
            await driver.click('.bc-ctl-chip', 0);
            checkpoint('capture hides the gear');
            await driver.emit('RawInputChanged', RIGHT_CLICK);
            checkpoint('gear back, menu closed');
        },
    },
    'the X and the footer button': {
        async run(driver, checkpoint) {
            await open(driver);
            await driver.click('.bc-ctl-settings');
            checkpoint('settings opened');
            await driver.click('.bc-ctl-x');
            checkpoint('close sent');
        },
    },
    'closing the window mid-capture releases the input': {
        async run(driver, checkpoint) {
            await open(driver);
            await driver.click('.bc-ctl-chip', 0);
            checkpoint('capturing');
            await driver.unmount();
            checkpoint('unmounted');
            await resolveCapture(driver, 0, key('f11'));
            checkpoint('late resolution after unmount writes nothing');
        },
    },
    'without the store functions a chip opens the settings': {
        prepare: world => world.store.remove('captureBinding'),
        async run(driver, checkpoint) {
            checkpoint('mounted');
            await open(driver);
            checkpoint('open, no x and no +');
            await driver.click('.bc-ctl-chip', 0);
            checkpoint('chip opened the settings');
        },
    },
    'no answer from GE: the probe line says so after 2 s': {
        prepare: world => world.store.remove('captureBinding'),
        async run(driver, checkpoint) {
            await driver.emit('InputBindingsChanged', PAYLOAD);
            await driver.click('.bc-ctl-chip', 0);
            checkpoint('a click before any route does nothing');
            await driver.advance(2000);
            checkpoint('probe line written without a route');
            await driver.emit('BeamCompControlsRoute', { route: 'options.category' });
            checkpoint('a late answer changes no line');
        },
    },
    'a build without the options route': {
        async run(driver, checkpoint) {
            await open(driver, { route: '' });
            checkpoint('no settings button');
        },
    },
    'an empty Lua list arrives as {}': {
        async run(driver, checkpoint) {
            await open(driver, { payload: { bindings: {}, bindingTemplate: {} } });
            checkpoint('both rows unassigned');
            await open(driver, { payload: { bindings: [{ devname: 'keyboard0', contents: { bindings: {} } }] } });
            checkpoint('a device without bindings');
        },
    },
};

export async function runScenario(mount, scenario, { timers }) {
    const world = createWorld();
    for (const [translationKey, text] of TRANSLATIONS) {
        world.translations.set(translationKey, text);
    }
    if (scenario.prepare) {
        scenario.prepare(world);
    }
    const driver = await mount({ world, timers });
    const record = recorder(driver);
    await scenario.run(driver, record.checkpoint);
    return record.log;
}

// Two lines differ by design and are normalised before the comparison: the Vue window's mount line (the UI
// build marker, which the original never wrote) and the probe line's reason for the fallback, which names the
// missing Angular directive on one side and the missing Vue component on the other.
const MOUNT_LINE_PATTERN = /beamcomp_init\.note_controls\('vue app mounted /;
const FALLBACK_REASON = /bindings drawn by the built-in fallback \((?:[^)]|\\\))*\);/;

export function normaliseTranscript(transcript) {
    return transcript.map(checkpoint => ({
        ...checkpoint,
        lua: checkpoint.lua
            .filter(line => !MOUNT_LINE_PATTERN.test(line))
            .map(line => line.replace(FALLBACK_REASON, 'bindings drawn by the built-in fallback (<reason>);')),
    }));
}

// Run one scenario on the Angular original and on the Vue port (served from `vfs`, so a mutation test can hand
// in a changed copy) and fail unless the two transcripts match. Both sides draw the fallback chips: since 0.40
// the game has no Angular <binding> directive, so the Vue side is given no BngBinding to match it.
export async function assertParity(name, { timers, vfs }) {
    const scenario = SCENARIOS[name];
    const original = await runScenario(options => mountAngularApp('BeamCompControls', options), scenario, { timers });
    const port = await runScenario(({ world }) => {
        world.components.set('BngBinding', undefined);
        return mountVueApp('BeamCompControls', { world, timers, vfs });
    }, scenario, { timers });
    assert.ok(original.length > 0, 'the scenario recorded checkpoints');
    assert.deepEqual(normaliseTranscript(port), normaliseTranscript(original));
}
