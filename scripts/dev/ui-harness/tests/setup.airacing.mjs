// Checks of the setup panel's three AI driving switches: Racing mode and Off-road style (ADR-0036 amendment
// 2026-12-06), and Avoid cars as it works since bug setup-avoid-cars-box-cannot-turn-off (amendment 2026-12-20). The
// Angular original has neither of the first two, so these run on the port alone; the parity suite leaves their rows
// out of its transcripts (setup.scenarios.mjs ADDED_ROWS). Avoid cars is a row of the original, and the parity suite
// still compares it ticked; what the port does with it unticked, and with an old stored aiAvoid, is held here.
//
// What they hold: Avoid cars and Racing mode are on and Off-road style off unless the admin says otherwise; the form
// stores only a deviation, so an untouched panel and a stored form from before a switch hold no key of it; a moved
// switch rides raceRequest() as overrides.ai.params.avoid / .racing / .offroad, which is also what makes the
// staged-grid note see it. Avoid cars rides always, as avoid: true or avoid: false; the other two only off their
// default. A stored aiAvoid, the field the box wrote until this fix, is never read.
// Plain functions taking { timers, vfs }, so the mutation suite can run them against changed copies.

import assert from 'node:assert/strict';
import { createVfs } from '../lib/vfs.mjs';
import { createWorld } from '../lib/world.mjs';
import { loadUiModule, mountVueApp } from '../lib/vue.mjs';
import {
    clickButton, GRIDS, lastArgument, POOL_NAMES, pressEnter, RACE_CIRCUIT, rowByLabel, SETUP_DATA, STORED_FORM,
    toggleCheckbox, typeInto,
} from './setup.scenarios.mjs';

const APP = '/ui/modules/apps/BeamCompSetup';
const AVOID = 'Avoid cars';
const RACING = 'Racing mode';
const OFFROAD = 'Off-road style';

// STORED_FORM is a blob an older build stored: AI on, Advanced open, and no key of any switch.
async function openPanel({ timers, vfs, form = STORED_FORM }) {
    const world = createWorld();
    const app = await mountVueApp('BeamCompSetup', { world, timers, vfs });
    await app.emit('BeamCompSetupData', SETUP_DATA);
    await app.emit('BeamCompAiPool', { names: POOL_NAMES });
    await app.emit('BeamCompSetupGrids', { grids: GRIDS });
    await app.emit('BeamCompSetupForm', { form: JSON.stringify(form) });
    return { app, world };
}

function boxOf(app, caption) {
    return rowByLabel(app, caption).querySelector('input[type=checkbox]');
}

// The request Confirm & Build Grid sends now, as GE receives it.
async function confirmedRequest(app) {
    await clickButton(app, 'Confirm & Build Grid');
    return JSON.parse(lastArgument(app.world, 'start_race_from_ui'));
}

// The AI driving values Confirm & Build Grid sends now (overrides.ai.params, {} when the request carries none).
async function confirmedParams(app) {
    const { overrides } = await confirmedRequest(app);
    assert.ok(overrides.ai, 'the request carries AI');
    return overrides.ai.params || {};
}

// The session form the panel last handed GE (Confirm flushes the pending save first).
function storedForm(app) {
    return JSON.parse(lastArgument(app.world, 'store_setup_form'));
}

// The three rows close the Advanced block, in this order, and open on their defaults for a form that never heard of
// them. Each carries hover help.
export async function assertSwitchRows({ timers, vfs } = {}) {
    const { app } = await openPanel({ timers, vfs });
    assert.equal(boxOf(app, AVOID).checked, true, 'Avoid cars is on by default');
    assert.equal(boxOf(app, RACING).checked, true, 'Racing mode is on by default');
    assert.equal(boxOf(app, OFFROAD).checked, false, 'Off-road style is off by default');
    const captions = app.queryAll('.bc-row.bc-check > span').map(span => span.textContent.trim());
    assert.deepEqual(captions.slice(captions.indexOf(AVOID)), [AVOID, RACING, OFFROAD],
        'Avoid cars, then the two added after the port, at the end of the Advanced block');
    for (const caption of [AVOID, RACING, OFFROAD]) {
        assert.ok(Object.hasOwn(rowByLabel(app, caption), 'bcTip'), `${caption} carries hover help`);
    }
    await toggleCheckbox(app, 'Advanced AI settings');
    assert.ok([AVOID, RACING, OFFROAD].every(caption => !app.texts().includes(caption)),
        'gone with the Advanced block');
    await app.unmount();
}

// Absent means the default, on the wire too: an untouched panel names neither Racing mode nor Off-road style, and
// Avoid cars as on, which is what the request always carried for the ticked box.
export async function assertUntouchedSendsNothing({ timers, vfs } = {}) {
    const { app } = await openPanel({ timers, vfs });
    const params = await confirmedParams(app);
    assert.ok(!('racing' in params), 'an untouched Racing mode sends nothing');
    assert.ok(!('offroad' in params), 'an untouched Off-road style sends nothing');
    assert.equal(params.avoid, true, 'an untouched Avoid cars sends avoid: true');
    const stored = storedForm(app);
    assert.ok(!['aiAvoidCars', 'aiRacing', 'aiOffroad'].some(key => key in stored), 'and the stored form gains no key');
    assert.ok(!('aiAvoid' in stored), 'nor the old Avoid cars field');
    await app.unmount();
}

// The bug: unticked, Avoid cars sends avoid: false, which the owner's resolver turns into ai.setAvoidCars('off').
// Ticked again, the request is the untouched one byte for byte and the form holds no key of it.
export async function assertAvoidCarsRidesTheRequest({ timers, vfs } = {}) {
    const { app } = await openPanel({ timers, vfs });
    const before = JSON.stringify(await confirmedRequest(app));

    await toggleCheckbox(app, AVOID);
    assert.equal(boxOf(app, AVOID).checked, false);
    const params = await confirmedParams(app);
    assert.equal(params.avoid, false, 'Avoid cars off sends avoid: false');
    assert.ok(!('racing' in params) && !('offroad' in params), 'and moves neither other switch');
    assert.equal(storedForm(app).aiAvoidCars, false, 'the form holds the deviation');

    await toggleCheckbox(app, AVOID);
    assert.equal(boxOf(app, AVOID).checked, true);
    assert.equal(JSON.stringify(await confirmedRequest(app)), before, 'ticked again: the untouched request');
    assert.ok(!('aiAvoidCars' in storedForm(app)), 'and the form holds no key again');
    await app.unmount();
}

// A form stored before this fix, whatever its aiAvoid says, opens with the box ticked and sends the default request:
// the old field is ambiguous (its default was false until 2026-06-26) and is no longer read.
export async function assertOldAvoidIgnored({ timers, vfs } = {}) {
    const { app: plain } = await openPanel({ timers, vfs });
    const expected = JSON.stringify(await confirmedRequest(plain));
    await plain.unmount();
    for (const aiAvoid of [false, true]) {
        const { app } = await openPanel({ timers, vfs, form: { ...STORED_FORM, aiAvoid } });
        assert.equal(boxOf(app, AVOID).checked, true, `a stored aiAvoid: ${aiAvoid} opens the box ticked`);
        assert.equal(JSON.stringify(await confirmedRequest(app)), expected, `aiAvoid: ${aiAvoid} sends the default`);
        await app.unmount();
    }
}

// A moved switch rides the request, and back on its default it leaves the request and the form again.
export async function assertSwitchesRideTheRequest({ timers, vfs } = {}) {
    const { app } = await openPanel({ timers, vfs });
    await toggleCheckbox(app, RACING);
    assert.equal(boxOf(app, RACING).checked, false);
    let params = await confirmedParams(app);
    assert.equal(params.racing, false, 'Racing mode off sends racing: false');
    assert.ok(!('offroad' in params));
    assert.equal(storedForm(app).aiRacing, false, 'the form holds the deviation');

    await toggleCheckbox(app, OFFROAD);
    assert.equal(boxOf(app, OFFROAD).checked, true);
    params = await confirmedParams(app);
    assert.deepEqual([params.racing, params.offroad], [false, true], 'both moved, both sent');
    assert.equal(storedForm(app).aiOffroad, true);

    await toggleCheckbox(app, RACING);
    await toggleCheckbox(app, OFFROAD);
    assert.deepEqual([boxOf(app, RACING).checked, boxOf(app, OFFROAD).checked], [true, false]);
    params = await confirmedParams(app);
    assert.ok(!('racing' in params) && !('offroad' in params), 'back on the defaults nothing is sent');
    const stored = storedForm(app);
    assert.ok(!('aiRacing' in stored) && !('aiOffroad' in stored), 'and the form holds no key again');
    await app.unmount();
}

function boxStates(app) {
    return [AVOID, RACING, OFFROAD].map(caption => boxOf(app, caption).checked);
}

// A stored form that holds the deviations (the session blob after a UI reload, a preset) restores all three, and a
// preset that holds them restores them over a form that did not.
export async function assertStoredDeviationRestores({ timers, vfs } = {}) {
    const moved = { ...STORED_FORM, aiAvoidCars: false, aiRacing: false, aiOffroad: true };
    const { app } = await openPanel({ timers, vfs, form: moved });
    assert.deepEqual(boxStates(app), [false, false, true], 'the session blob restores all three');
    const params = await confirmedParams(app);
    assert.deepEqual([params.avoid, params.racing, params.offroad], [false, false, true]);
    // A preset from before the switches puts all three back on their defaults: the restore replaces the form.
    await app.emit('BeamCompSetupPresetData', { form: JSON.stringify(STORED_FORM) });
    assert.deepEqual(boxStates(app), [true, true, false], 'a preset from before them: the defaults');
    const restored = await confirmedParams(app);
    assert.equal(restored.avoid, true);
    assert.ok(!('racing' in restored) && !('offroad' in restored));
    // And a preset that holds them moves them again.
    await app.emit('BeamCompSetupPresetData', { form: JSON.stringify(moved) });
    assert.deepEqual(boxStates(app), [false, false, true], 'a preset with all three moved');
    assert.equal((await confirmedParams(app)).avoid, false, 'a loaded Avoid cars off is sent');
    await app.unmount();
}

// The form a preset saved under `name` holds (save_preset carries it as a JSON string of its own).
async function savedPresetForm(app, name) {
    await clickButton(app, 'Save');
    await typeInto(app, 'Name', name);
    await pressEnter(app, 'Name');
    return JSON.parse(JSON.parse(lastArgument(app.world, 'save_preset')).form);
}

// A saved preset carries a moved switch, and nothing for one on its default.
export async function assertPresetCarriesDeviation({ timers, vfs } = {}) {
    const { app } = await openPanel({ timers, vfs });
    await app.emit('BeamCompSetupPresets', { names: ['Friday'] });
    const plain = await savedPresetForm(app, 'Plain');
    assert.ok(!['aiAvoidCars', 'aiRacing', 'aiOffroad', 'aiAvoid'].some(key => key in plain),
        'on the defaults a preset names none of them');
    await toggleCheckbox(app, AVOID);
    await toggleCheckbox(app, RACING);
    await toggleCheckbox(app, OFFROAD);
    const moved = await savedPresetForm(app, 'Moved');
    assert.deepEqual([moved.aiAvoidCars, moved.aiRacing, moved.aiOffroad], [false, false, true],
        'a moved switch is saved');
    await app.unmount();
}

function staleNote(app) {
    return app.query('.bc-stale-note');
}

function confirmButton(app) {
    return app.queryAll('button').find(button => button.textContent.trim() === 'Confirm & Build Grid');
}

// A change of any switch after the grid was built is a change of the request: the note shows and Confirm is live;
// back on the built values Confirm idles again.
export async function assertStagedGridSeesSwitches({ timers, vfs } = {}) {
    const { app } = await openPanel({ timers, vfs });
    await app.emit('BeamCompChampionship', { active: false });
    await app.emit('BeamCompTournament', { active: false });
    await app.emit('BeamCompRaceMeta', { id: RACE_CIRCUIT, closed: true, defaultLaps: 3 });
    await clickButton(app, 'Confirm & Build Grid');
    const built = lastArgument(app.world, 'start_race_from_ui');
    await app.emit('BeamCompSetupPhase', { phase: 'staging' });
    await app.emit('BeamCompSetupBuild', { request: built });
    assert.ok(!staleNote(app) && confirmButton(app).disabled, 'built from these settings: Confirm idle');
    for (const caption of [AVOID, RACING, OFFROAD]) {
        await toggleCheckbox(app, caption);
        assert.ok(staleNote(app), `${caption} moved after the build: the note`);
        assert.ok(!confirmButton(app).disabled, `${caption} moved after the build: Confirm is live`);
        await toggleCheckbox(app, caption);
        assert.ok(!staleNote(app) && confirmButton(app).disabled, `${caption} back: idle again`);
    }
    await app.unmount();
}

const ROSTER = [{ name: 'Ada', car: 'etk800', carLabel: 'ETK 800', color: 'ff0000' }];

// form.js on its own: the defaults, what counts as a switch, and the request for every state of the three fields.
export async function assertFormLogic({ vfs = createVfs() } = {}) {
    const form = await loadUiModule(`${APP}/form.js`, { world: createWorld(), vfs });
    assert.deepEqual(form.AI_SWITCH_DEFAULTS, { aiRacing: true, aiOffroad: false, aiAvoidCars: true });
    const fresh = form.freshForm();
    assert.ok(!['aiAvoidCars', 'aiRacing', 'aiOffroad'].some(key => key in fresh), 'a fresh form holds none of them');
    assert.ok(!('aiAvoid' in fresh), 'nor the old Avoid cars field');
    for (const junk of [undefined, null, '', 'off', 0, 1, {}]) {
        assert.equal(form.isAiSwitchOn({ aiAvoidCars: junk }, 'aiAvoidCars'), true,
            `avoid ${String(junk)} is the default`);
        assert.equal(form.isAiSwitchOn({ aiRacing: junk }, 'aiRacing'), true, `racing ${String(junk)} is the default`);
        assert.equal(form.isAiSwitchOn({ aiOffroad: junk }, 'aiOffroad'), false, `off-road ${String(junk)} is the default`);
    }
    assert.equal(form.isAiSwitchOn({ aiAvoidCars: false }, 'aiAvoidCars'), false);
    assert.equal(form.isAiSwitchOn({ aiRacing: false }, 'aiRacing'), false);
    assert.equal(form.isAiSwitchOn({ aiOffroad: true }, 'aiOffroad'), true);

    const paramsOf = patch => {
        const ai = form.buildOverrides({ ...form.freshForm(), aiEnabled: true, aiRoster: ROSTER, ...patch }).ai;
        return ai.params || {};
    };
    assert.deepEqual(paramsOf({}), { avoid: true }, 'a fresh form: avoid on, nothing of the other two');
    assert.deepEqual(paramsOf({ aiAvoidCars: true, aiRacing: true, aiOffroad: false }), { avoid: true },
        'the defaults spelled out: the same');
    assert.deepEqual(paramsOf({ aiAvoidCars: false }), { avoid: false }, 'Avoid cars off: avoid: false');
    assert.deepEqual(paramsOf({ aiRacing: false }), { avoid: true, racing: false });
    assert.deepEqual(paramsOf({ aiOffroad: true }), { avoid: true, offroad: true });
    assert.deepEqual(paramsOf({ aiAvoidCars: false, aiRacing: false, aiOffroad: true, aiRoute: 'direct' }),
        { avoid: false, racing: false, offroad: true, route: 'direct' });
    assert.deepEqual(paramsOf({ aiAvoidCars: 'off', aiRacing: 'off', aiOffroad: 'on' }), { avoid: true },
        'only a boolean moves a switch');
    for (const aiAvoid of [false, true, undefined]) {
        assert.deepEqual(paramsOf({ aiAvoid }), { avoid: true }, `the old aiAvoid: ${String(aiAvoid)} is not read`);
    }
    const noAi = form.buildOverrides({ ...form.freshForm(), aiAvoidCars: false, aiRacing: false, aiOffroad: true });
    assert.ok(!('ai' in noAi), 'without AI in the race nothing of them is sent');
    // A stored form from before the switches merges to a form without them, and an old aiAvoid: false rides along
    // unread like any other unknown key.
    const restored = form.formOver({ race: 'r1', aiEnabled: true, aiRoster: ROSTER, aiAvoid: false });
    assert.ok(!['aiAvoidCars', 'aiRacing', 'aiOffroad'].some(key => key in restored));
    assert.equal(restored.aiAvoid, false, 'kept as it was stored');
    assert.deepEqual(form.buildOverrides(restored).ai.params, { avoid: true });
}

// The help texts of the switches and of Skill, by the owner's copy rules: a plain sentence, no dash, American spelling.
export async function assertCopyRules({ vfs = createVfs() } = {}) {
    const { TIPS } = await loadUiModule(`${APP}/helpText.js`, { world: createWorld(), vfs });
    for (const key of ['aiAvoid', 'aiRacing', 'aiOffroad', 'aiSkill']) {
        const text = TIPS[key];
        assert.equal(typeof text, 'string', key);
        assert.ok(!/--|—|–/.test(text), `${key}: no dash in the copy`);
        assert.ok(text.endsWith('.'), `${key}: ends as a sentence`);
        assert.ok(text.length <= 160, `${key}: short`);
    }
    assert.match(TIPS.aiSkill, /0 to 1/, 'Skill still names its range');
    assert.match(TIPS.aiSkill, /Empty uses the value from the difficulty setting\.$/, 'and what an empty field means');
}
