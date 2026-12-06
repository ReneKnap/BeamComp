// Checks of the setup panel's two AI driving switches, Racing mode and Off-road style (ADR-0036 amendment
// 2026-12-06). The Angular original has neither, so these run on the port alone; the parity suite leaves the two
// rows out of its transcripts (setup.scenarios.mjs ADDED_ROWS) and keeps proving everything around them.
//
// What they hold: Racing mode is on and Off-road style off unless the admin says otherwise; the form stores only a
// deviation, so an untouched panel and a stored form from before the switches send nothing; a moved switch rides
// raceRequest() as overrides.ai.params.racing / .offroad, which is also what makes the staged-grid note see it.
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
const RACING = 'Racing mode';
const OFFROAD = 'Off-road style';

// STORED_FORM is a blob an older build stored: AI on, Advanced open, and no key of either switch.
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

// The AI driving values Confirm & Build Grid sends now (overrides.ai.params, {} when the request carries none).
async function confirmedParams(app) {
    await clickButton(app, 'Confirm & Build Grid');
    const { overrides } = JSON.parse(lastArgument(app.world, 'start_race_from_ui'));
    assert.ok(overrides.ai, 'the request carries AI');
    return overrides.ai.params || {};
}

// The session form the panel last handed GE (Confirm flushes the pending save first).
function storedForm(app) {
    return JSON.parse(lastArgument(app.world, 'store_setup_form'));
}

// The two rows close the Advanced block, in this order, and open on their defaults for a form that never heard of
// them. Each carries hover help.
export async function assertSwitchRows({ timers, vfs } = {}) {
    const { app } = await openPanel({ timers, vfs });
    assert.equal(boxOf(app, RACING).checked, true, 'Racing mode is on by default');
    assert.equal(boxOf(app, OFFROAD).checked, false, 'Off-road style is off by default');
    const captions = app.queryAll('.bc-row.bc-check > span').map(span => span.textContent.trim());
    assert.deepEqual(captions.slice(captions.indexOf('Avoid cars')), ['Avoid cars', RACING, OFFROAD],
        'under Avoid cars, at the end of the Advanced block');
    for (const caption of [RACING, OFFROAD]) {
        assert.ok(Object.hasOwn(rowByLabel(app, caption), 'bcTip'), `${caption} carries hover help`);
    }
    await toggleCheckbox(app, 'Advanced AI settings');
    assert.ok(!app.texts().includes(RACING) && !app.texts().includes(OFFROAD), 'gone with the Advanced block');
    await app.unmount();
}

// Absent means the default, on the wire too: an untouched panel names neither value.
export async function assertUntouchedSendsNothing({ timers, vfs } = {}) {
    const { app } = await openPanel({ timers, vfs });
    const params = await confirmedParams(app);
    assert.ok(!('racing' in params), 'an untouched Racing mode sends nothing');
    assert.ok(!('offroad' in params), 'an untouched Off-road style sends nothing');
    assert.equal(params.avoid, true, 'the values beside them still ride');
    const stored = storedForm(app);
    assert.ok(!('aiRacing' in stored) && !('aiOffroad' in stored), 'and the stored form gains no key');
    await app.unmount();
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

// A stored form that holds the deviations (the session blob after a UI reload, a preset) restores both.
export async function assertStoredDeviationRestores({ timers, vfs } = {}) {
    const { app } = await openPanel({ timers, vfs, form: { ...STORED_FORM, aiRacing: false, aiOffroad: true } });
    assert.deepEqual([boxOf(app, RACING).checked, boxOf(app, OFFROAD).checked], [false, true]);
    const params = await confirmedParams(app);
    assert.deepEqual([params.racing, params.offroad], [false, true]);
    // A preset from before the switches puts both back on their defaults: the restore replaces the form.
    await app.emit('BeamCompSetupPresetData', { form: JSON.stringify(STORED_FORM) });
    assert.deepEqual([boxOf(app, RACING).checked, boxOf(app, OFFROAD).checked], [true, false]);
    const restored = await confirmedParams(app);
    assert.ok(!('racing' in restored) && !('offroad' in restored));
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
    assert.ok(!('aiRacing' in plain) && !('aiOffroad' in plain), 'on the defaults a preset names neither');
    await toggleCheckbox(app, RACING);
    await toggleCheckbox(app, OFFROAD);
    const moved = await savedPresetForm(app, 'Moved');
    assert.deepEqual([moved.aiRacing, moved.aiOffroad], [false, true], 'a moved switch is saved');
    await app.unmount();
}

function staleNote(app) {
    return app.query('.bc-stale-note');
}

function confirmButton(app) {
    return app.queryAll('button').find(button => button.textContent.trim() === 'Confirm & Build Grid');
}

// A change of either switch after the grid was built is a change of the request: the note shows and Confirm is live;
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
    for (const caption of [RACING, OFFROAD]) {
        await toggleCheckbox(app, caption);
        assert.ok(staleNote(app), `${caption} moved after the build: the note`);
        assert.ok(!confirmButton(app).disabled, `${caption} moved after the build: Confirm is live`);
        await toggleCheckbox(app, caption);
        assert.ok(!staleNote(app) && confirmButton(app).disabled, `${caption} back: idle again`);
    }
    await app.unmount();
}

const ROSTER = [{ name: 'Ada', car: 'etk800', carLabel: 'ETK 800', color: 'ff0000' }];

// form.js on its own: the defaults, what counts as a switch, and the request for every state of the two fields.
export async function assertFormLogic({ vfs = createVfs() } = {}) {
    const form = await loadUiModule(`${APP}/form.js`, { world: createWorld(), vfs });
    assert.deepEqual(form.AI_SWITCH_DEFAULTS, { aiRacing: true, aiOffroad: false });
    assert.ok(!('aiRacing' in form.freshForm()) && !('aiOffroad' in form.freshForm()), 'a fresh form holds neither');
    for (const junk of [undefined, null, '', 'off', 0, 1, {}]) {
        assert.equal(form.isAiSwitchOn({ aiRacing: junk }, 'aiRacing'), true, `racing ${String(junk)} is the default`);
        assert.equal(form.isAiSwitchOn({ aiOffroad: junk }, 'aiOffroad'), false, `off-road ${String(junk)} is the default`);
    }
    assert.equal(form.isAiSwitchOn({ aiRacing: false }, 'aiRacing'), false);
    assert.equal(form.isAiSwitchOn({ aiOffroad: true }, 'aiOffroad'), true);

    const paramsOf = patch => {
        const ai = form.buildOverrides({ ...form.freshForm(), aiEnabled: true, aiRoster: ROSTER, ...patch }).ai;
        return ai.params || {};
    };
    assert.deepEqual(paramsOf({}), { avoid: true }, 'a fresh form: nothing of either switch');
    assert.deepEqual(paramsOf({ aiRacing: true, aiOffroad: false }), { avoid: true }, 'the defaults spelled out: nothing');
    assert.deepEqual(paramsOf({ aiRacing: false }), { avoid: true, racing: false });
    assert.deepEqual(paramsOf({ aiOffroad: true }), { avoid: true, offroad: true });
    assert.deepEqual(paramsOf({ aiRacing: false, aiOffroad: true, aiAvoid: false, aiRoute: 'direct' }),
        { racing: false, offroad: true, route: 'direct' });
    assert.deepEqual(paramsOf({ aiRacing: 'off', aiOffroad: 'on' }), { avoid: true }, 'only a boolean moves a switch');
    const noAi = form.buildOverrides({ ...form.freshForm(), aiRacing: false, aiOffroad: true });
    assert.ok(!('ai' in noAi), 'without AI in the race nothing of them is sent');
    // A stored form from before the switches merges to a form without them.
    const restored = form.formOver({ race: 'r1', aiEnabled: true, aiRoster: ROSTER });
    assert.ok(!('aiRacing' in restored) && !('aiOffroad' in restored));
    assert.deepEqual(form.buildOverrides(restored).ai.params, { avoid: true });
}

// The three help texts of this change, by the owner's copy rules: a plain sentence, no dash, American spelling.
export async function assertCopyRules({ vfs = createVfs() } = {}) {
    const { TIPS } = await loadUiModule(`${APP}/helpText.js`, { world: createWorld(), vfs });
    for (const key of ['aiRacing', 'aiOffroad', 'aiSkill']) {
        const text = TIPS[key];
        assert.equal(typeof text, 'string', key);
        assert.ok(!/--|—|–/.test(text), `${key}: no dash in the copy`);
        assert.ok(text.endsWith('.'), `${key}: ends as a sentence`);
        assert.ok(text.length <= 160, `${key}: short`);
    }
    assert.match(TIPS.aiSkill, /0 to 1/, 'Skill still names its range');
    assert.match(TIPS.aiSkill, /Empty uses the value from the difficulty setting\.$/, 'and what an empty field means');
}
