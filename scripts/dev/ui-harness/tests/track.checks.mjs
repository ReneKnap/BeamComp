// Checks of the Vue track editor (ADR-0069). The app has no Angular original, so there is no parity: each promise the
// panel makes is a plain function here, run by track.test.mjs against the real files and by track.mutations.test.mjs
// against changed copies (where it must fail). Each takes `{ vfs }` and mounts its own panel.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createWorld } from '../lib/world.mjs';
import { createVfs, REPO_DIR } from '../lib/vfs.mjs';
import { mountVueApp } from '../lib/vue.mjs';
import { APP, BARRIER, BINDINGS, idleState, partList, partsState, trackList, trackState } from './track.fixtures.mjs';

export const UI_BUILD = '0.11.0-props-pictures-r1/2026-12-22';
export const MOUNT_LINE = `[beamcomp.ui] track editor: vue app mounted (ui ${UI_BUILD}, shared vuebase-r2 from /ui/modules/apps/BeamCompShared)`;
export const GUARD_LINE = "[beamcomp.ui] track editor: fields pause the game keys through the game's vBngTextInput directive";

// What a mount asks for: GE's session and list, and the engine's key bindings.
const MOUNT_CALLS = ['beamcomp_init.request_track_data()', 'extensions.core_input_bindings.notifyUI("beamcomp track editor")'];

// ----- Driving the panel --------------------------------------------------------------------------------------------

// Mount with the CEF console captured: consoleReporter writes there, and BeamNG copies it into beamng.log. A hook that
// threw fails the check unless it says it expects one (`allowThrows`): the guard keeps the panel standing, so a throw
// is otherwise easy to miss, and everything after it in that handler was skipped.
async function withPanel({ world = createWorld(), vfs = createVfs(), allowThrows = false } = {}, body) {
    const lines = [];
    const original = console.info;
    console.info = (...args) => lines.push(args.join(' '));
    let app = null;
    try {
        app = await mountVueApp(APP, { world, vfs });
        await body({ app, world, lines });
        if (!allowThrows) {
            assert.deepEqual(lines.filter(line => line.includes('threw')), [], 'no hook threw');
        }
    } finally {
        if (app) {
            await app.unmount();
        }
        console.info = original;
    }
}

function textOf(element) {
    return element.textContent.replace(/\s+/g, ' ').trim();
}

function buttonsNamed(app, caption) {
    return app.queryAll('button').filter(button => textOf(button) === caption);
}

function button(app, caption) {
    const found = buttonsNamed(app, caption);
    assert.equal(found.length, 1, `one button "${caption}"`);
    return found[0];
}

async function press(app, element) {
    element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    await app.settle();
}

async function pressButton(app, caption) {
    await press(app, button(app, caption));
}

// The `index`-th row whose label span reads `label`.
function labelRow(app, label, index = 0) {
    const rows = app.queryAll('.bc-row').filter(row => {
        const span = row.querySelector(':scope > span');
        return span && textOf(span) === label;
    });
    assert.ok(rows[index], `row "${label}" #${index}`);
    return rows[index];
}

// The field of that row.
function rowField(app, label, index = 0) {
    const input = labelRow(app, label, index).querySelector('input');
    assert.ok(input, `a field in "${label}"`);
    return input;
}

// Typing a value, then leaving the field: the input event a keystroke fires, then the change event.
async function commit(app, input, value) {
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await app.settle();
}

// Every GE call since `mark`, without the bindings refresh the panel sends on its own.
function sentSince(world, mark) {
    return world.lua.slice(mark);
}

async function openSession(app, state = trackState(), list = trackList()) {
    await app.emit('BeamCompTrackList', list);
    await app.emit('BeamCompTrackState', state);
}

// GE's answer to track_check_name, as init.lua M.track_check_name pushes it: the text it judged and the rule it
// breaks, if any. The rule itself is Lua's (customtrack.name_problem); the panel only shows it.
async function judge(app, name, problem = undefined) {
    await app.emit('BeamCompTrackName', problem === undefined ? { name } : { name, problem });
}

// The rule named under the Save field, or ''.
function problemUnderName(app) {
    const line = app.query('.bc-name-problem');
    return line ? textOf(line) : '';
}

// ----- The shell ----------------------------------------------------------------------------------------------------

export async function assertMountLine({ vfs } = {}) {
    await withPanel({ vfs }, async ({ world, lines }) => {
        assert.deepEqual(lines, [GUARD_LINE, MOUNT_LINE]);
        assert.deepEqual(world.lua, MOUNT_CALLS);
    });
}

// A payload that throws while the panel reads it: the guard keeps it off the game's bus, says so once, and the panel
// stays standing and listening.
export async function assertHookGuard({ vfs } = {}) {
    await withPanel({ vfs, allowThrows: true }, async ({ app, lines }) => {
        await openSession(app);
        const poisoned = { ...trackState(), get course() { throw new Error('poisoned payload'); } };
        await app.emit('BeamCompTrackState', poisoned);
        await app.emit('BeamCompTrackState', poisoned);
        assert.deepEqual(lines.filter(line => line.includes('threw')),
            ['[beamcomp.ui] track editor: hook BeamCompTrackState threw: Error: poisoned payload']);
        assert.ok(app.texts().includes('Track Editor'), 'the panel is still there');
        await app.emit('BeamCompTrackState', trackState({ name: 'Other' }));
        assert.equal(rowField(app, 'Name').value, 'Other', 'and still listening');
    });
}

// Every field carries the game's typing guard: the new track's name with no session; with one, the laps, the width of
// the next gates, the five knobs and the name the track is saved under.
export async function assertTypingGuard({ vfs } = {}) {
    await withPanel({ vfs }, async ({ app, world }) => {
        await app.emit('BeamCompTrackState', idleState());
        assert.equal(app.queryAll('input').length, 1, 'the new track name');
        await openSession(app);
        const fields = app.queryAll('input');
        assert.equal(fields.length, 8, 'laps, width, five knobs, name');
        const live = (world.textInput || []).filter(entry => entry.startsWith('mounted')).length
            - (world.textInput || []).filter(entry => entry.startsWith('unmounted')).length;
        assert.equal(live, fields.length, 'one guard per field');
        world.textInput.length = 0;
        const name = rowField(app, 'Name');
        name.focus();
        name.blur();
        assert.deepEqual(world.textInput, ['focus text', 'blur text']);
    });
}

// Without a usable game directive the fields send setCEFTyping themselves, and the line says why.
export async function assertTypingGuardFallback({ vfs } = {}) {
    const world = createWorld();
    world.components.set('vBngTextInput', { mounted() {} });
    await withPanel({ world, vfs }, async ({ app, lines }) => {
        assert.equal(lines[0], '[beamcomp.ui] track editor: fields pause the game keys through the built-in fallback (vBngTextInput has no beforeUnmount hook)');
        await openSession(app);
        const mark = world.lua.length;
        const along = rowField(app, 'Along');
        along.focus();
        along.blur();
        along.focus();
        await app.emit('BeamCompTrackState', trackState({ selected: null, knobs: undefined }));
        assert.deepEqual(sentSince(world, mark), ['setCEFTyping(true)', 'setCEFTyping(false)', 'setCEFTyping(true)', 'setCEFTyping(false)'],
            'focus, blur, focus, and the field going away with the selection');
    });
}

// ----- Building -----------------------------------------------------------------------------------------------------

// The new-track form: the typed name (trimmed) and the picked kind go to GE.
export async function assertNewTrack({ vfs } = {}) {
    await withPanel({ vfs }, async ({ app, world }) => {
        await app.emit('BeamCompTrackState', idleState());
        await commit(app, rowField(app, 'Name'), '  Hillclimb ');
        await pressButton(app, 'Sprint');
        const mark = world.lua.length;
        await pressButton(app, 'New track');
        assert.deepEqual(sentSince(world, mark), ["beamcomp_init.track_new('Hillclimb', 'sprint')"]);
    });
}

// Placing from the car: ONE button, before the start as after it and on either kind; GE puts the gate after the last
// (ADR-0069 amendment 2026-12-05). The line under the gates says what the order makes of them, per kind. No start,
// checkpoint or finish button of its own is left.
export async function assertPlacing({ vfs } = {}) {
    await withPanel({ vfs }, async ({ app, world }) => {
        await openSession(app, trackState({ course: [], selected: null, knobs: undefined }));
        for (const gone of ['Set start', 'Checkpoint here', 'Set finish']) {
            assert.equal(buttonsNamed(app, gone).length, 0, `no ${gone}`);
        }
        assert.ok(!button(app, 'Place gate').disabled, 'the first gate is placed like any other');
        let mark = world.lua.length;
        await pressButton(app, 'Place gate');
        assert.deepEqual(sentSince(world, mark), ['beamcomp_init.track_place()']);
        assert.equal(textOf(app.query('.bc-order-hint')), 'The first gate is the start, and the laps finish on it.');
        await app.emit('BeamCompTrackState', trackState({ kind: 'sprint' }));
        assert.equal(buttonsNamed(app, 'Set finish').length, 0, 'a sprint has no finish button either');
        assert.equal(textOf(app.query('.bc-order-hint')), 'The first gate is the start, the last one the finish.');
        mark = world.lua.length;
        await pressButton(app, 'Place gate');
        assert.deepEqual(sentSince(world, mark), ['beamcomp_init.track_place()']);
        mark = world.lua.length;
        await pressButton(app, 'Keys…');
        await pressButton(app, 'Stop');
        assert.deepEqual(sentSince(world, mark), ['beamcomp_init.track_open_keys()', 'beamcomp_init.track_stop_recording()']);
        assert.ok(app.texts().includes('Recording the driven line: 14 points'));
    });
}

// The line under the button names the keyboard key of the placement key, never one the engine switched off nor one
// on another device.
export async function assertKeyLine({ vfs } = {}) {
    await withPanel({ vfs }, async ({ app }) => {
        await openSession(app);
        assert.ok(app.texts().includes('No key bound yet.'));
        await app.emit('InputBindingsChanged', BINDINGS);
        assert.ok(app.texts().includes('Key: K'), app.texts().join(' | '));
        const offOnly = JSON.parse(JSON.stringify(BINDINGS));
        offOnly.bindings[0].contents.bindings.splice(1, 1);
        await app.emit('InputBindingsChanged', offOnly);
        assert.ok(app.texts().includes('No key bound yet.'), 'a key the engine switched off is no key');
        await app.emit('BeamCompTrackState', trackState({ keys: false }));
        assert.ok(app.texts().includes('The key is not available. Use the button.'));
    });
}

// The gates: a click selects (GE counts from 1), previous / next step, a stepper moves the value GE last pushed, a typed
// number applies on leaving the field, any gate can be deleted, the start included.
export async function assertGates({ vfs } = {}) {
    await withPanel({ vfs }, async ({ app, world }) => {
        await openSession(app);
        const chips = app.queryAll('.bc-gate');
        assert.deepEqual(chips.map(textOf), ['Start', 'CP 1', 'CP 2']);
        assert.deepEqual(chips.map(chip => chip.classList.contains('sel')), [false, true, false]);
        let mark = world.lua.length;
        await press(app, chips[2]);
        await press(app, app.queryAll('.bc-gate-nav button')[0]);
        await press(app, app.queryAll('.bc-gate-nav button')[1]);
        assert.deepEqual(sentSince(world, mark), ['beamcomp_init.track_select(3)', 'beamcomp_init.track_step(-1)', 'beamcomp_init.track_step(1)']);
        mark = world.lua.length;
        const alongRow = rowField(app, 'Along').closest('.bc-row');
        await press(app, [...alongRow.querySelectorAll('button')].find(element => textOf(element) === '+1'));
        await press(app, [...alongRow.querySelectorAll('button')].find(element => textOf(element) === '−'));
        await commit(app, rowField(app, 'Turn'), '-35');
        await commit(app, rowField(app, 'Width', 1), 'wide');
        assert.deepEqual(sentSince(world, mark), [
            "beamcomp_init.track_knob('along', 2.5)",
            "beamcomp_init.track_knob('along', 1.4)",
            "beamcomp_init.track_knob('turn', -35)",
        ], 'an unreadable number sends nothing');
        assert.equal(rowField(app, 'Width', 1).value, '12', 'and shows the pushed value again');
        assert.ok(!button(app, 'Delete').disabled);
        await app.emit('BeamCompTrackState', trackState({ selected: 1 }));
        assert.ok(!button(app, 'Delete').disabled, 'the start can go too: the next gate becomes the start');
        mark = world.lua.length;
        await pressButton(app, 'Delete');
        await pressButton(app, 'Add after');
        assert.deepEqual(sentSince(world, mark),
            ['beamcomp_init.track_delete_gate()', 'beamcomp_init.track_insert_gate()']);
    });
}

// Undo sits in the toolbar: greyed out while GE has nothing to undo (no session, or no change yet), one call to GE when
// it has.
export async function assertUndo({ vfs } = {}) {
    await withPanel({ vfs }, async ({ app, world }) => {
        await app.emit('BeamCompTrackState', idleState());
        assert.ok(button(app, 'Undo').disabled, 'no session, nothing to undo');
        await openSession(app);
        assert.ok(button(app, 'Undo').disabled, 'no change yet');
        await app.emit('BeamCompTrackState', trackState({ canUndo: true, undoWhat: 'turn of CP 2' }));
        assert.ok(!button(app, 'Undo').disabled, 'a change to undo');
        const mark = world.lua.length;
        await pressButton(app, 'Undo');
        assert.deepEqual(sentSince(world, mark), ['beamcomp_init.track_undo()']);
        await app.emit('BeamCompTrackState', trackState({ canUndo: false }));
        assert.ok(button(app, 'Undo').disabled, 'the last step went');
    });
}

// ----- The parts (ADR-0069 amendment 2026-12-22) ---------------------------------------------------------------------

const ASK_FOR_PARTS = 'beamcomp_init.request_track_parts()';

function partRows(app) {
    return app.queryAll('.bc-part:not(.bc-more)').map(textOf);
}

async function openParts(app, state = partsState(), list = partList()) {
    await openSession(app, state);
    await app.emit('BeamCompTrackParts', list);
}

function category(app, name) {
    const found = app.queryAll('.bc-part-category').filter(element => textOf(element).startsWith(name));
    assert.equal(found.length, 1, `one category "${name}"`);
    return found[0];
}

// The Edit switch shows while the mouse mode edits a track, and only then. Gates is the default and today's panel;
// with Parts the gates' sections go and the parts' come, and a state without parts is a gate state.
export async function assertEditSwitch({ vfs } = {}) {
    await withPanel({ vfs }, async ({ app, world }) => {
        const lit = () => app.queryAll('.bc-editbar button').filter(element => element.classList.contains('on')).map(textOf);
        await app.emit('BeamCompTrackState', idleState({ mouse: true }));
        assert.equal(app.query('.bc-editbar'), null, 'no track, nothing to edit');
        await openSession(app, trackState({ mouse: true }));
        assert.deepEqual(lit(), ['Gates'], 'gates by default');
        assert.ok(sectionTitles(app).includes('Gates'));
        const mark = world.lua.length;
        await pressButton(app, 'Parts');
        await pressButton(app, 'Gates');
        assert.deepEqual(sentSince(world, mark), ["beamcomp_init.track_edit_what('parts')",
            "beamcomp_init.track_edit_what('gates')"]);
        await app.emit('BeamCompTrackState', partsState());
        assert.deepEqual(lit(), ['Parts']);
        assert.ok(!sectionTitles(app).includes('Gates'), 'the gates went');
        assert.ok(!sectionTitles(app).includes('Place with the mouse'));
        assert.ok(sectionTitles(app).includes('Place parts with the mouse'));
        await app.emit('BeamCompTrackState', partsState({}, { mouse: false }));
        assert.equal(app.query('.bc-editbar'), null, 'from the car there are gates only');
        assert.ok(sectionTitles(app).includes('Gates'));
        assert.ok(!sectionTitles(app).includes('Place parts with the mouse'));
    });
}

// Placing: single or row, the chosen part's name, the crosshair for a single chosen part only, the key line in the
// parts' words, and how full the track is.
export async function assertPartPlacing({ vfs } = {}) {
    await withPanel({ vfs }, async ({ app, world }) => {
        await openParts(app);
        const litForm = () => app.queryAll('.bc-form-seg button').filter(element => element.classList.contains('on')).map(textOf);
        assert.deepEqual(litForm(), ['Single']);
        assert.equal(textOf(app.query('.bc-chosen')), 'Chosen: s_concrete_race_barrier');
        assert.ok(app.texts().includes('Keys: Delete deletes the selected part, Ctrl+Z undoes, Enter places at the crosshair.'));
        assert.equal(textOf(app.query('.bc-parts-count')), '7 of 697 pieces placed.');
        const mark = world.lua.length;
        await pressButton(app, 'Row');
        await pressButton(app, 'Single');
        await pressButton(app, 'Place at crosshair');
        assert.deepEqual(sentSince(world, mark), ["beamcomp_init.track_part_form('row')",
            "beamcomp_init.track_part_form('single')", 'beamcomp_init.track_crosshair()']);
        const singleHint = textOf(app.query('.bc-parts-hint'));
        await app.emit('BeamCompTrackState', partsState({ form: 'row', fill: 0.918, nearlyFull: true, pieces: 640 }));
        assert.deepEqual(litForm(), ['Row']);
        assert.ok(button(app, 'Place at crosshair').disabled, 'a row needs two points');
        assert.equal(textOf(app.query('.bc-parts-count')), '640 of 697 pieces placed. The track is nearly full (91 %).');
        const rowHint = textOf(app.query('.bc-parts-hint'));
        assert.notEqual(rowHint, singleHint, 'the hint follows the form');
        assert.doesNotMatch(`${singleHint} ${rowHint}`, /--|—|–/);
        await app.emit('BeamCompTrackState', partsState({ file: null, name: null }));
        assert.equal(textOf(app.query('.bc-chosen')), 'Choose a part in the list below.');
        assert.ok(button(app, 'Place at crosshair').disabled, 'nothing chosen');
        await app.emit('BeamCompTrackState', partsState({}, { mouseKeys: false }));
        assert.ok(app.texts().includes('The click and the keys are not available. Use Place at crosshair.'));
    });
}

// The selected part: its name, a row with its length and pieces, the slope switch, the knobs, delete. Only a single part
// can be tilted by hand.
export async function assertSelectedPart({ vfs } = {}) {
    await withPanel({ vfs }, async ({ app, world }) => {
        await openParts(app);
        assert.ok(!sectionTitles(app).includes('Selected part'), 'nothing selected');
        await app.emit('BeamCompTrackState', partsState({
            selected: { name: 'cone', row: false, heading: 90, height: 0, tiltForward: 0, tiltSideways: -12.4,
                followSlope: true, pieces: 1 },
        }));
        assert.equal(textOf(app.query('.bc-part-name')), 'cone');
        const slope = () => [...labelRow(app, 'Follow slope').querySelectorAll('button')];
        const litSlope = () => slope().filter(element => element.classList.contains('on')).map(textOf);
        assert.deepEqual(litSlope(), ['On']);
        assert.equal(rowField(app, 'Tilt sideways').value, '-12.4');
        const mark = world.lua.length;
        const stepper = label => [...rowField(app, label).closest('.bc-row').querySelectorAll('button')];
        await press(app, stepper('Heading').find(element => textOf(element) === '+5'));
        await press(app, stepper('Height').find(element => textOf(element) === '+'));
        await commit(app, rowField(app, 'Heading'), '-12.5');
        await commit(app, rowField(app, 'Height'), 'high');
        await press(app, stepper('Tilt forward').find(element => textOf(element) === '+5'));
        await commit(app, rowField(app, 'Tilt sideways'), '90');
        await press(app, slope()[0]);
        await press(app, slope()[1]);
        await pressButton(app, 'Delete');
        assert.deepEqual(sentSince(world, mark), ["beamcomp_init.track_part_knob('heading', 95)",
            "beamcomp_init.track_part_knob('height', 0.05)", "beamcomp_init.track_part_knob('heading', -12.5)",
            "beamcomp_init.track_part_knob('tiltForward', 5)", "beamcomp_init.track_part_knob('tiltSideways', 90)",
            "beamcomp_init.track_part_knob('followSlope', 0)", "beamcomp_init.track_part_knob('followSlope', 1)",
            'beamcomp_init.track_part_delete()'], 'an unreadable number sends nothing');
        await app.emit('BeamCompTrackState', partsState({
            selected: { name: 'row of s_concrete_race_barrier', row: true, heading: 45, height: 0, followSlope: false,
                length: 27.456, pieces: 7 },
        }));
        assert.equal(textOf(app.query('.bc-part-name')), 'row of s_concrete_race_barrier, 27.46 m, 7 pieces');
        assert.deepEqual(litSlope(), ['Off'], 'a row has the switch');
        assert.deepEqual(app.queryAll('.bc-knob > span').map(textOf), ['Heading', 'Height'], 'and no tilt');
    });
}

// The list is asked for once per map, when the parts are first shown, and never with a push; a list of another map is
// not shown.
export async function assertPartListAskedOnce({ vfs } = {}) {
    await withPanel({ vfs }, async ({ app, world }) => {
        const asked = () => world.lua.filter(line => line === ASK_FOR_PARTS).length;
        await openSession(app, trackState({ mouse: true, parts: { what: 'gates', map: 'west_coast_usa' } }));
        assert.equal(asked(), 0, 'gates need no list');
        await app.emit('BeamCompTrackState', partsState());
        await app.emit('BeamCompTrackState', partsState());
        assert.equal(asked(), 1, 'one question while the answer is out');
        assert.ok(app.texts().includes('Reading the parts of this map.'));
        await app.emit('BeamCompTrackParts', partList());
        await app.emit('BeamCompTrackState', trackState({ mouse: true }));
        await app.emit('BeamCompTrackState', partsState());
        assert.equal(asked(), 1, 'the list stands for the whole map');
        assert.ok(app.queryAll('.bc-part-category').length > 0);
        await app.emit('BeamCompTrackState', partsState({ map: 'utah' }));
        assert.equal(asked(), 2, 'another map has other parts');
        assert.equal(app.queryAll('.bc-part-category').length, 0, 'the old list is not shown on it');
    });
}

// Choosing: the race parts are open first, one category at a time, 100 rows and then more, a search over all
// categories by name and folder, and a click tells GE the file.
export async function assertPartList({ vfs } = {}) {
    await withPanel({ vfs }, async ({ app, world }) => {
        await openParts(app);
        assert.deepEqual(app.queryAll('.bc-part-category').map(element => textOf(element.firstElementChild)),
            ['Race', 'Map: Buildings', 'Objects']);
        assert.deepEqual(partRows(app), ['s_concrete_race_barrier', 'cone'], 'the race parts are open');
        assert.deepEqual(app.queryAll('.bc-part.sel').map(textOf), ['s_concrete_race_barrier'], 'the chosen one is lit');
        const mark = world.lua.length;
        await press(app, app.queryAll('.bc-part')[1]);
        assert.deepEqual(sentSince(world, mark), ["beamcomp_init.track_part_choose('/art/shapes/race/cone.dae')"]);
        await press(app, category(app, 'Objects'));
        assert.equal(partRows(app).length, 100, 'one category open, 100 rows of it');
        await press(app, app.query('.bc-more'));
        assert.equal(partRows(app).length, 200);
        assert.equal(textOf(app.query('.bc-more')), 'Show more (30 left)');
        await press(app, app.query('.bc-more'));
        assert.equal(partRows(app).length, 230);
        assert.equal(app.query('.bc-more'), null);
        await press(app, category(app, 'Objects'));
        assert.equal(partRows(app).length, 0, 'a second click closes it');
        await commit(app, rowField(app, 'Search'), ' Barrier ');
        assert.deepEqual(partRows(app), ['s_concrete_race_barrier', 'barrier_wall'], 'over all categories, any case');
        assert.equal(app.queryAll('.bc-part-category').length, 0, 'a search is one list');
        await commit(app, rowField(app, 'Search'), 'barrier buildings');
        assert.deepEqual(partRows(app), ['barrier_wall'], 'all words, the folder counts');
        await commit(app, rowField(app, 'Search'), 'crate');
        assert.equal(partRows(app).length, 100, 'a long answer comes in pages too');
        await commit(app, rowField(app, 'Search'), 'nosuchpart');
        assert.ok(app.texts().includes('No part has this in its name or folder.'));
    });
}

// Typing in the search field pauses the game's keys like every other field, or Delete would delete the selected part.
export async function assertPartSearchGuard({ vfs } = {}) {
    await withPanel({ vfs }, async ({ app, world }) => {
        await openParts(app);
        world.textInput.length = 0;
        const search = rowField(app, 'Search');
        search.focus();
        search.blur();
        assert.deepEqual(world.textInput, ['focus text', 'blur text']);
    });
}

// An empty Lua list arrives as {}: neither the categories nor a category's files may throw.
export async function assertEmptyPartLists({ vfs } = {}) {
    await withPanel({ vfs }, async ({ app }) => {
        await openParts(app, partsState(), partList({ categories: {}, count: 0 }));
        assert.equal(app.queryAll('.bc-part-category').length, 0);
        await app.emit('BeamCompTrackParts', partList({ categories: [{ name: 'Race', files: {} }] }));
        assert.equal(partRows(app).length, 0);
        await commit(app, rowField(app, 'Search'), 'barrier');
        assert.ok(app.texts().includes('No part has this in its name or folder.'));
        await app.emit('BeamCompTrackParts', partList());
        assert.equal(rowField(app, 'Search').value, '', 'a new list starts without a search');
        assert.deepEqual(partRows(app)[0], BARRIER.match(/([^/]+)\.dae$/)[1]);
    });
}

// ----- The mouse mode (ADR-0070) ------------------------------------------------------------------------------------

function sectionTitles(app) {
    return app.queryAll('.bc-section-title').map(textOf);
}

// The lit button of the Place with switch.
function litWay(app) {
    return app.queryAll('.bc-modebar .bc-seg button').filter(element => element.classList.contains('on')).map(textOf);
}

// The Place with switch sits under the toolbar with both ways always in view, the one GE says stands lit, with or
// without a session. Each button asks GE for its own way; with the mouse the place row is the mouse's (no Place gate,
// no Keys…), with the car it is the car's.
export async function assertPlaceWith({ vfs } = {}) {
    await withPanel({ vfs }, async ({ app, world }) => {
        await app.emit('BeamCompTrackState', idleState());
        assert.equal(textOf(app.query('.bc-modebar > span')), 'Place with');
        assert.deepEqual(litWay(app), ['Car'], 'no mouse mode: Car is lit');
        assert.equal(app.texts().filter(text => /Free camera/.test(text)).length, 0, 'the old toggle is gone');
        let mark = world.lua.length;
        await pressButton(app, 'Mouse');
        assert.deepEqual(sentSince(world, mark), ["beamcomp_init.track_place_with('mouse')"]);
        await openSession(app, trackState({ mouse: true }));
        assert.deepEqual(litWay(app), ['Mouse'], 'the mouse mode: Mouse is lit');
        assert.ok(sectionTitles(app).includes('Place with the mouse'));
        assert.equal(buttonsNamed(app, 'Place gate').length, 0, 'the car row went');
        assert.equal(buttonsNamed(app, 'Keys…').length, 0, 'the mouse keys are not bound in the controls window');
        assert.equal(buttonsNamed(app, 'Place at crosshair').length, 1);
        mark = world.lua.length;
        await pressButton(app, 'Car');
        await pressButton(app, 'Mouse');
        assert.deepEqual(sentSince(world, mark), ["beamcomp_init.track_place_with('car')",
            "beamcomp_init.track_place_with('mouse')"], 'each button names its own way, the lit one too');
        await app.emit('BeamCompTrackState', trackState({ mouse: false }));
        assert.deepEqual(litWay(app), ['Car']);
        assert.ok(sectionTitles(app).includes('Place from the car'));
        assert.equal(buttonsNamed(app, 'Place gate').length, 1, 'the car row is back');
        assert.equal(buttonsNamed(app, 'Place at crosshair').length, 0);
    });
}

// The mouse's row: Place at crosshair places right away, and nothing is armed any more (no Set start, no Set finish, on
// either kind, with a start or without); the hint says what a click does, and the order line what the order makes of
// the gates.
export async function assertMouseRow({ vfs } = {}) {
    await withPanel({ vfs }, async ({ app, world }) => {
        const hint = 'Click the ground to add a gate, a gate to select it, the line between two gates to insert one. '
            + 'Hold and move the mouse to turn and widen.';
        await openSession(app, trackState({ mouse: true }));
        const mark = world.lua.length;
        await pressButton(app, 'Place at crosshair');
        assert.deepEqual(sentSince(world, mark), ['beamcomp_init.track_crosshair()']);
        assert.equal(textOf(app.query('.bc-mouse-hint')), hint);
        for (const state of [trackState({ mouse: true, kind: 'sprint' }), trackState({ mouse: true, kind: 'sprint',
            course: [], selected: null, knobs: undefined })]) {
            await app.emit('BeamCompTrackState', state);
            const armed = buttonsNamed(app, 'Set start').length + buttonsNamed(app, 'Set finish').length;
            assert.equal(armed, 0, 'no arming');
            assert.equal(textOf(app.query('.bc-mouse-hint')), hint);
            assert.equal(textOf(app.query('.bc-order-hint')), 'The first gate is the start, the last one the finish.');
        }
        await app.emit('BeamCompTrackState', trackState({ mouse: true, mouseKeys: false }));
        assert.ok(app.texts().includes('The click and the keys are not available. Use Place at crosshair.'),
            'without the action map the line says what still works');
    });
}

// GE's AI route verdict sits under the AI route row as GE pushes it, and nothing stands there without one.
export async function assertAiVerdict({ vfs } = {}) {
    await withPanel({ vfs }, async ({ app }) => {
        const text = 'AI: the road network, straight from CP 1 to CP 2 and from CP 2 to the finish.';
        await openSession(app, trackState({ aiVerdict: text }));
        const line = app.query('.bc-ai-verdict');
        assert.ok(line, 'the verdict line');
        assert.equal(textOf(line), text);
        const row = line.previousElementSibling;
        assert.equal(textOf(row.querySelector(':scope > span')), 'AI route', 'right under the AI route row');
        await app.emit('BeamCompTrackState', trackState({ aiVerdict: '' }));
        assert.equal(app.query('.bc-ai-verdict'), null, 'no verdict, no line');
    });
}

// A control as a key line writes it ('ctrl z' -> 'Ctrl+Z').
function controlLabel(control) {
    return control.split(/\s+/).map(part => part.charAt(0).toUpperCase() + part.slice(1)).join('+');
}

// The key line names exactly the keys the shipped input map binds, read from the file that ships (not from the panel).
export async function assertMouseKeyLine({ vfs } = {}) {
    const shipped = JSON.parse(fs.readFileSync(
        path.join(REPO_DIR, 'client/settings/inputmaps/keyboard_beamcomp_trackmouse.json'), 'utf8'));
    const expected = Object.fromEntries(shipped.bindings.map(binding => [binding.action, controlLabel(binding.control)]));
    await withPanel({ vfs }, async ({ app }) => {
        await openSession(app, trackState({ mouse: true }));
        const line = textOf(app.query('.bc-keys'));
        assert.equal(line, `Keys: ${expected.beamcompTrackMouseDelete} deletes the selected gate, `
            + `${expected.beamcompTrackMouseUndo} undoes, ${expected.beamcompTrackMouseCrosshair} places at the crosshair.`);
    });
}

// A number field is never rewritten while the admin types in it: a push in between (the line is recorded twice a
// second) would throw the typed text away. A field without the focus follows every push.
export async function assertFieldKeepsTyping({ vfs } = {}) {
    await withPanel({ vfs }, async ({ app, world }) => {
        await openSession(app);
        const along = rowField(app, 'Along');
        const across = rowField(app, 'Across');
        assert.equal(along.value, '1.5');
        along.focus();
        along.value = '7';
        along.dispatchEvent(new Event('input', { bubbles: true }));
        await app.emit('BeamCompTrackState', trackState({ knobs: { along: 3, across: 4, height: 0, turn: 10, width: 12 } }));
        assert.equal(along.value, '7', 'the typed text stays');
        assert.equal(across.value, '4', 'the other field follows the push');
        const mark = world.lua.length;
        along.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        along.dispatchEvent(new Event('change', { bubbles: true }));
        await app.settle();
        assert.deepEqual(sentSince(world, mark), ["beamcomp_init.track_knob('along', 7)"]);
        assert.notEqual(document.activeElement, along, 'Enter left the field');
        await app.emit('BeamCompTrackState', trackState({ knobs: { along: 3, across: 4, height: 0, turn: 10, width: 12 } }));
        assert.equal(along.value, '3', "a push that keeps the value (GE refused the number) shows GE's value again");
    });
}

// The track's own settings, each applied as it is changed. A driven line is offered as the default only once there is
// one.
export async function assertSettings({ vfs } = {}) {
    await withPanel({ vfs }, async ({ app, world }) => {
        await openSession(app, trackState({ hasLine: false, linePoints: 0, recording: false }));
        assert.ok(button(app, 'Driven line').disabled, 'no line, no driven line');
        const mark = world.lua.length;
        await commit(app, rowField(app, 'Laps'), '5');
        await pressButton(app, 'Sprint');
        await pressButton(app, 'Road network');
        assert.deepEqual(sentSince(world, mark), [
            "beamcomp_init.track_meta('laps', '5')",
            "beamcomp_init.track_meta('kind', 'sprint')",
            "beamcomp_init.track_meta('aiRoute', 'road')",
        ]);
        await app.emit('BeamCompTrackState', trackState({ kind: 'sprint' }));
        assert.throws(() => rowField(app, 'Laps'), assert.AssertionError, 'a sprint has no laps');
        assert.ok(!button(app, 'Driven line').disabled);
    });
}

// ----- Saving and the saved list ------------------------------------------------------------------------------------

// Save is refused while GE names a problem, goes on one click under a new name, and asks twice over a stored one
// (case does not count, as on the server).
export async function assertSave({ vfs } = {}) {
    await withPanel({ vfs }, async ({ app, world }) => {
        await openSession(app, trackState({ problems: ['Place the start.'] }));
        await judge(app, 'Loop');
        assert.ok(app.texts().includes('Place the start.'));
        assert.ok(button(app, 'Save').disabled, 'a problem blocks the save');
        await app.emit('BeamCompTrackState', trackState({ problems: {} }));
        assert.ok(!button(app, 'Save').disabled, 'an empty Lua list is no problem');
        const saveName = rowField(app, 'Name');
        assert.equal(saveName.value, 'Loop', 'the session name seeds the save name');
        await commit(app, saveName, 'Typed');
        await app.emit('BeamCompTrackState', trackState({ problems: [] }));
        assert.equal(saveName.value, 'Typed', 'a push that keeps the session name keeps what the admin typed');
        await app.emit('BeamCompTrackState', trackState({ name: 'Hill' }));
        assert.equal(saveName.value, 'Hill', 'a load reseeds it');
        await commit(app, saveName, 'Brand');
        await judge(app, 'Brand');
        let mark = world.lua.length;
        await pressButton(app, 'Save');
        assert.deepEqual(sentSince(world, mark), ["beamcomp_init.track_save('Brand', '')"]);
        await commit(app, saveName, 'hill');
        await judge(app, 'hill');
        mark = world.lua.length;
        await pressButton(app, 'Save');
        assert.deepEqual(sentSince(world, mark), [], 'a stored name asks first');
        await pressButton(app, "Replace 'hill'?");
        assert.deepEqual(sentSince(world, mark), ["beamcomp_init.track_save('hill', '1')"]);
        assert.equal(buttonsNamed(app, 'Save').length, 1, 'and disarms');
        await app.emit('BeamCompTrackState', trackState({ result: { op: 'save', name: 'hill', ok: false, reason: 'the tracks file could not be written' } }));
        assert.ok(app.texts().includes('Not saved: the tracks file could not be written.'));
        await app.emit('BeamCompTrackState', trackState({ dirty: false, savedName: 'Loop', result: { op: 'save', name: 'Loop', ok: true } }));
        assert.ok(app.texts().includes("Saved as 'Loop'."));
    });
}

// The name a save uses is the one in the Save field, and GE judges it (round 2: after New with an empty name the
// session's empty name was judged instead, so "Give the track a name." stood whatever the owner typed). An answer
// counts only for the very text the field holds; a seeded name (New, a load) is judged like a typed one.
export async function assertNameVerdict({ vfs } = {}) {
    await withPanel({ vfs }, async ({ app, world }) => {
        await app.emit('BeamCompTrackList', trackList());
        await app.emit('BeamCompTrackState', idleState());
        let mark = world.lua.length;
        await pressButton(app, 'New track');
        assert.deepEqual(sentSince(world, mark), ["beamcomp_init.track_new('', 'circuit')"], 'New with an empty name');
        // GE: the session under the empty name, driven: the start, four checkpoints, the line closed, no course problem.
        mark = world.lua.length;
        await app.emit('BeamCompTrackState', trackState({ name: '', recording: false, linePoints: 54, problems: [] }));
        assert.deepEqual(sentSince(world, mark), ["beamcomp_init.track_check_name('')"], 'the seeded empty name is judged');
        await judge(app, '', 'Give the track a name.');
        assert.ok(button(app, 'Save').disabled);
        assert.equal(problemUnderName(app), 'Give the track a name.');
        const field = rowField(app, 'Name');
        mark = world.lua.length;
        await commit(app, field, ' Hirochi1 ');
        assert.ok(sentSince(world, mark).includes("beamcomp_init.track_check_name('Hirochi1')"), 'typing asks GE');
        assert.ok(button(app, 'Save').disabled, 'nothing is enabled before GE answered for this text');
        await judge(app, '', 'Give the track a name.');
        assert.ok(button(app, 'Save').disabled, 'an answer for another text counts for nothing');
        assert.equal(problemUnderName(app), '', 'and names no rule under this one');
        await judge(app, 'Hirochi1');
        assert.ok(!button(app, 'Save').disabled, 'a valid typed name enables Save at once');
        mark = world.lua.length;
        await pressButton(app, 'Save');
        assert.deepEqual(sentSince(world, mark), ["beamcomp_init.track_save('Hirochi1', '')"]);
        const rule = 'A track name has up to 32 letters, digits, hyphens and underscores, and no spaces.';
        await commit(app, field, 'my track');
        await judge(app, 'my track', rule);
        assert.ok(button(app, 'Save').disabled);
        assert.equal(problemUnderName(app), rule, 'an invalid name names the rule under the field');
        mark = world.lua.length;
        await app.emit('BeamCompTrackState', trackState({ name: 'Hill', savedName: 'Hill', dirty: false }));
        assert.equal(field.value, 'Hill', 'a load sets the field');
        assert.deepEqual(sentSince(world, mark), ["beamcomp_init.track_check_name('Hill')"], 'and has it judged');
    });
}

// The jump into the grid editor needs a saved track without unsaved changes.
export async function assertToGrid({ vfs } = {}) {
    await withPanel({ vfs }, async ({ app, world }) => {
        await openSession(app);
        assert.ok(button(app, 'Build grid…').disabled, 'never saved');
        await app.emit('BeamCompTrackState', trackState({ savedName: 'Loop', dirty: true }));
        assert.ok(button(app, 'Build grid…').disabled, 'unsaved changes');
        await app.emit('BeamCompTrackState', trackState({ savedName: 'Loop', dirty: false }));
        const mark = world.lua.length;
        await pressButton(app, 'Build grid…');
        assert.deepEqual(sentSince(world, mark), ['beamcomp_init.track_to_grid()']);
    });
}

// A row opens its track (twice over unsaved changes), its delete always asks twice, and a list that no longer holds
// the armed row disarms it.
export async function assertSavedList({ vfs } = {}) {
    await withPanel({ vfs }, async ({ app, world }) => {
        await app.emit('BeamCompTrackState', idleState());
        assert.ok(app.texts().includes("Asking the server for this map's tracks."));
        await app.emit('BeamCompTrackList', { tracks: {}, known: true });
        assert.ok(app.texts().includes('No track is saved on this map yet.'), 'an empty Lua list is an empty list');
        await app.emit('BeamCompTrackList', trackList());
        const rows = () => app.queryAll('.bc-track-main');
        assert.deepEqual(rows().map(row => textOf(row.querySelector('.bc-track-name'))), ['Hill', 'Loop']);
        let mark = world.lua.length;
        await press(app, rows()[0]);
        assert.deepEqual(sentSince(world, mark), ["beamcomp_init.track_load('Hill')"], 'one click without a session');
        await app.emit('BeamCompTrackState', trackState());
        mark = world.lua.length;
        await press(app, rows()[0]);
        assert.deepEqual(sentSince(world, mark), [], 'unsaved changes ask first');
        assert.ok(app.texts().includes('replace?'));
        await press(app, rows()[0]);
        assert.deepEqual(sentSince(world, mark), ["beamcomp_init.track_load('Hill')"]);
        mark = world.lua.length;
        await press(app, app.queryAll('.bc-track-del')[1]);
        assert.deepEqual(sentSince(world, mark), [], 'a delete asks first');
        assert.equal(textOf(app.queryAll('.bc-track-del')[1]), 'delete with grids?', 'and says the grids go too');
        await app.emit('BeamCompTrackList', trackList(['Hill']));
        await app.emit('BeamCompTrackList', trackList(['Hill', 'Loop']));
        assert.equal(textOf(app.queryAll('.bc-track-del')[1]), '×', 'a row that left the list is no longer armed');
        await press(app, app.queryAll('.bc-track-del')[1]);
        await press(app, app.queryAll('.bc-track-del')[1]);
        assert.deepEqual(sentSince(world, mark), ["beamcomp_init.track_delete('Loop')"]);
        await app.emit('BeamCompTrackState', trackState({ result: { op: 'delete', name: 'Loop', ok: true } }));
        assert.ok(app.texts().includes("Deleted 'Loop' and its grids."));
    });
}

// Close and New track lose unsaved changes, so over unsaved changes each asks twice; without, one click.
export async function assertCloseAndStartOver({ vfs } = {}) {
    await withPanel({ vfs }, async ({ app, world }) => {
        await openSession(app);
        let mark = world.lua.length;
        await pressButton(app, 'Close');
        assert.deepEqual(sentSince(world, mark), [], 'unsaved changes ask first');
        await pressButton(app, 'Unsaved changes. Close anyway?');
        assert.deepEqual(sentSince(world, mark), ['beamcomp_init.close_track_editor()']);
        mark = world.lua.length;
        await pressButton(app, 'New track');
        await pressButton(app, 'Unsaved changes. New track anyway?');
        assert.deepEqual(sentSince(world, mark), ['beamcomp_init.track_clear()']);
        await app.emit('BeamCompTrackState', trackState({ dirty: false }));
        mark = world.lua.length;
        await pressButton(app, 'Close');
        assert.deepEqual(sentSince(world, mark), ['beamcomp_init.close_track_editor()'], 'nothing to lose, one click');
    });
}
