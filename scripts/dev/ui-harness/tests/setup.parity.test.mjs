// The refactor contract for the setup panel: every scenario produces the same GE payloads, the same visible text and
// the same visible elements with the same state in the Angular original and in the Vue port (setup.scenarios.mjs).

import test from 'node:test';
import assert from 'node:assert/strict';
import { installDom } from '../lib/dom.mjs';
import { createWorld } from '../lib/world.mjs';
import { mountVueApp } from '../lib/vue.mjs';
import {
    ADDED_ROWS, assertParity, CHANGED_TIP_ROWS, comparedTexts, GRIDS, POOL_NAMES, RETIRED_FORM_KEYS, runScenario,
    SCENARIOS, SETUP_DATA, snapshot, STORED_FORM, withoutRetiredKeys,
} from './setup.scenarios.mjs';

await installDom();

for (const name of Object.keys(SCENARIOS)) {
    test(`parity: ${name}`, async t => {
        t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
        await assertParity(name, { timers: t.mock.timers });
    });
}

// What a filter took out of `all`, given what it `kept`: every entry of `all` without a partner left in `kept`,
// sorted. Equal entries cannot be told apart (most elements of a panel are a bare `span`), so this is a count of
// each kind, not a list of positions.
function takenOut(all, kept) {
    const rest = [...kept];
    return all.filter(entry => {
        const index = rest.indexOf(entry);
        if (index === -1) {
            return true;
        }
        rest.splice(index, 1);
        return false;
    }).sort();
}

test('the transcripts leave out the two rows added after the port, and nothing else', async t => {
    t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
    const world = createWorld();
    const app = await mountVueApp('BeamCompSetup', { world, timers: t.mock.timers });
    await app.emit('BeamCompSetupData', SETUP_DATA);
    await app.emit('BeamCompAiPool', { names: POOL_NAMES });
    await app.emit('BeamCompSetupGrids', { grids: GRIDS });
    await app.emit('BeamCompSetupForm', { form: JSON.stringify(STORED_FORM) });
    assert.deepEqual(ADDED_ROWS, ['Racing mode', 'Off-road style']);
    // Each row is a label, its checkbox and its caption: six elements, one box ticked (Racing mode), one not.
    assert.deepEqual(takenOut(snapshot(app, { keepAdded: true }), snapshot(app)), [
        'input[type=checkbox]{false}', 'input[type=checkbox]{true}',
        'label.bc-check.bc-row', 'label.bc-check.bc-row', 'span', 'span',
    ]);
    assert.deepEqual(takenOut(app.texts(), comparedTexts(app)), [...ADDED_ROWS].sort());
    assert.ok(comparedTexts(app).includes('Avoid cars'), 'the row above them is still compared');
    await app.unmount();
});

test('the hover walk passes over the added rows and names the Skill row in place of its changed help', async t => {
    t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
    const transcript = await runScenario(({ world }) => mountVueApp('BeamCompSetup', { world, timers: t.mock.timers }),
        SCENARIOS['hover help on every control'], { timers: t.mock.timers });
    const tips = transcript.find(checkpoint => checkpoint.label === 'a full panel, collapsed drivers').tips;
    assert.deepEqual(CHANGED_TIP_ROWS, ['Skill']);
    assert.equal(tips.filter(entry => entry.endsWith("(the Skill row's help, changed after the port)")).length, 1,
        'the Skill row is hovered, shows its help, and is named instead of quoted');
    assert.ok(tips.some(entry => entry.includes('How hard they fight for position')), 'the row above it is quoted');
    assert.ok(tips.some(entry => entry.includes('Let them steer around other cars')), 'and so is Avoid cars');
    assert.ok(!tips.some(entry => entry.includes('rough ground') || entry.includes('own races')),
        'the added rows are not part of the walk');
});

// A GE call as BeamCompShared/ge.js callInit writes it (luaQuote: backslashes doubled, quotes escaped).
function geCall(fn, argument) {
    return `beamcomp_init.${fn}('${argument.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}')`;
}

test('the stored-form calls are compared without the retired aiAvoid, and nothing else is', () => {
    assert.deepEqual(RETIRED_FORM_KEYS, { aiAvoid: true });
    // The original's form holds aiAvoid where the port's does not; aiAvoidCars is a key of its own.
    const race = "it's \\ quoted";
    const original = { race, aiRubber: '', aiAvoid: true, aiRoster: [{ name: 'Ada' }], aiAvoidCars: false };
    const port = { race, aiRubber: '', aiRoster: [{ name: 'Ada' }], aiAvoidCars: false };
    const blob = form => geCall('store_setup_form', JSON.stringify(form));
    const preset = form => geCall('save_preset', JSON.stringify({ name: 'Friday', form: JSON.stringify(form) }));
    assert.equal(withoutRetiredKeys(blob(original)), blob(port), 'the session blob');
    assert.equal(withoutRetiredKeys(preset(original)), preset(port), 'a preset, a JSON string inside the JSON');
    assert.equal(withoutRetiredKeys(blob(port)), blob(port), 'the port\'s own call is left as it is');
    // An old blob's aiAvoid rides at the end of the port's form, after the keys of the fresh form.
    assert.equal(withoutRetiredKeys(blob({ race: 'r1', olderKey: 'x', aiAvoid: false })),
        blob({ race: 'r1', olderKey: 'x' }), 'the last key of its object');
    const request = geCall('start_race_from_ui', JSON.stringify({ race: 'r1', aiAvoid: true }));
    assert.equal(withoutRetiredKeys(request), request, 'a call that carries no stored form is left as it is');
});
