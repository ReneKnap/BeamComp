// The track editor panel's state and every action it has (ADR-0069, on the pattern of ADR-0068). Created once by
// TrackEditor.vue and handed to the sections with provide / inject.
//
// GE owns the session (race/trackeditor.lua through init.lua's M.tracks); this panel is render and input only. It
// shows BeamCompTrackState (the authoritative session, replaced whole by every push), BeamCompTrackList (the map's
// saved tracks, names and facts), BeamCompTrackName (GE's verdict on the name in the Save field), BeamCompTrackParts
// (the shapes there are, once per map) and the keyboard key of the placement action (InputBindingsChanged), and calls
// beamcomp_init back for every action.
//
// The name a save uses is the one in the Save field, and only GE judges it (customtrack.name_problem, the rule the
// server's valid_name mirrors): the panel asks on every change of the field and trusts an answer only for the very
// text it shows, so no copy of the rule lives here.
import { reactive, ref, shallowRef } from 'vue';
import { callInit, callInitNumber, engineLua, luaQuote } from '../BeamCompShared/ge.js';
import { asArray } from '../BeamCompShared/lists.js';
import { tipText } from './copy.js';
import { keyboardKeys } from './keys.js';
import { EMPTY_LIST, readPartList } from './parts.js';

export const TRACK_KEY = Symbol('beamCompTrackEditor');

// Ask the engine for the current bindings, as the controls window does: the answer is an InputBindingsChanged.
const NOTIFY_BINDINGS = 'extensions.core_input_bindings.notifyUI("beamcomp track editor")';

// The five knobs of the selected gate: caption, GE key, help key and the two step sizes of its stepper.
export const KNOBS = [
    { key: 'along', label: 'Along', tip: 'along', coarse: 1, fine: 0.1 },
    { key: 'across', label: 'Across', tip: 'across', coarse: 1, fine: 0.1 },
    { key: 'height', label: 'Height', tip: 'height', coarse: 0.5, fine: 0.1 },
    { key: 'turn', label: 'Turn', tip: 'turn', coarse: 5, fine: 1 },
    { key: 'width', label: 'Width', tip: 'gateWidth', coarse: 1, fine: 0.5 },
];

// The knobs of the selected part (init.lua M.track_part_knob). A row takes its pitch from the ground, so it has no tilt.
export const PART_KNOBS = [
    { key: 'heading', label: 'Heading', tip: 'partHeading', coarse: 5, fine: 1 },
    { key: 'height', label: 'Height', tip: 'partHeight', coarse: 0.5, fine: 0.05 },
    { key: 'tiltForward', label: 'Tilt forward', tip: 'partTiltForward', coarse: 5, fine: 1, singleOnly: true },
    { key: 'tiltSideways', label: 'Tilt sideways', tip: 'partTiltSideways', coarse: 5, fine: 1, singleOnly: true },
];

export function partKnobs(selected) {
    return PART_KNOBS.filter(knob => !(knob.singleOnly && selected.row));
}

// The width stepper of the next gates.
export const WIDTH_STEPS = { coarse: 1, fine: 0.5 };

// The parts half of the session (race/parteditor.lua summary).
const EMPTY_PARTS = {
    what: 'gates', form: 'single', file: null, name: '', selected: null, count: 0, pieces: 0, maxPieces: 0, fill: 0,
    nearlyFull: false, map: null,
};

const EMPTY_STATE = {
    active: false, open: false, name: '', savedName: null, kind: 'circuit', laps: 3, aiRoute: 'road', width: 12,
    recording: false, linePoints: 0, hasLine: false, course: [], selected: null, knobs: null,
    dirty: false, problems: [], keys: false, result: null, canUndo: false, undoWhat: '', mouse: false, mouseKeys: true,
    aiVerdict: '', parts: EMPTY_PARTS,
};

// A value rounded for a field: at most two decimals, no trailing zeros.
export function formatNumber(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) {
        return '';
    }
    return String(Math.round(number * 100) / 100);
}

export function createTrackEditor() {
    const state = shallowRef({ ...EMPTY_STATE });
    const tracks = shallowRef([]);
    const listKnown = ref(false);
    const keyLabels = shallowRef({ place: '' });
    const form = reactive({ newName: '', newKind: 'circuit', saveName: '' });
    // GE's last verdict on a Save field text: {name, problem}. It counts only while `name` is what the field holds.
    const nameVerdict = shallowRef({ name: null, problem: null });
    // Two-step actions, each a name or a flag that a second click confirms. None of them lives in `form` or comes
    // from GE, so no push can arm a row by itself.
    const armedLoad = ref('');
    const armedDelete = ref('');
    const armedSave = ref('');
    const armedClose = ref(false);
    const armedNew = ref(false);
    // The shapes to choose from (parts.js), the map GE was last asked about, and what the list shows of them.
    const partList = shallowRef(EMPTY_LIST);
    let partListAsked = null;
    const partForm = reactive({ search: '', category: '' });

    function disarm() {
        armedLoad.value = '';
        armedDelete.value = '';
        armedSave.value = '';
        armedClose.value = false;
        armedNew.value = false;
    }

    // ---- GE -> panel ---------------------------------------------------------------------------------------------

    function onState(payload) {
        const next = { ...EMPTY_STATE, ...(payload || {}) };
        // Lua lists arrive as {} when empty (CLAUDE.md "An empty Lua list arrives in JavaScript as {}").
        next.course = asArray(next.course);
        next.problems = asArray(next.problems);
        next.parts = { ...EMPTY_PARTS, ...(next.parts || {}) };
        const previous = state.value;
        state.value = next;
        requestPartList();
        // The name to save under is seeded where GE decides the session's name (New, a load, a save) and is the
        // admin's in between: a push that keeps the name keeps what he typed. A seeded name is judged like a typed one.
        if (next.active && (!previous.active || next.name !== previous.name)) {
            form.saveName = next.name || '';
            checkName();
        }
        if (!next.active) {
            armedSave.value = '';
            armedClose.value = false;
            armedNew.value = false;
        }
    }

    function onList(payload) {
        tracks.value = asArray(payload && payload.tracks);
        listKnown.value = !!(payload && payload.known);
        // A row that is gone must not stay armed: a delete re-created under the same name would go in one click.
        if (!tracks.value.some(track => track.name === armedDelete.value)) {
            armedDelete.value = '';
        }
        if (!tracks.value.some(track => track.name === armedLoad.value)) {
            armedLoad.value = '';
        }
    }

    function onBindings(payload) {
        keyLabels.value = keyboardKeys(payload);
    }

    function onNameVerdict(payload) {
        const name = payload && typeof payload.name === 'string' ? payload.name : null;
        const problem = payload && typeof payload.problem === 'string' && payload.problem !== '' ? payload.problem : null;
        nameVerdict.value = { name, problem };
    }

    // ---- the track -----------------------------------------------------------------------------------------------

    function nameExists(name) {
        const lowered = String(name || '').toLowerCase();
        return tracks.value.some(track => String(track.name).toLowerCase() === lowered);
    }

    function newTrack() {
        disarm();
        callInit('track_new', form.newName.trim(), form.newKind);
    }

    // A row of the saved list opens its track; while unsaved changes stand it asks twice.
    function loadTrack(name) {
        armedDelete.value = '';
        if (state.value.active && state.value.dirty && armedLoad.value !== name) {
            armedLoad.value = name;
            return;
        }
        armedLoad.value = '';
        callInit('track_load', name);
    }

    // The row's delete asks twice: the track and its saved grids go.
    function deleteTrack(name) {
        armedLoad.value = '';
        if (armedDelete.value !== name) {
            armedDelete.value = name;
            return;
        }
        armedDelete.value = '';
        callInit('track_delete', name);
    }

    // New track during a session: back to the new-track form; unsaved changes ask twice.
    function startOver() {
        if (state.value.active && state.value.dirty && !armedNew.value) {
            armedNew.value = true;
            return;
        }
        armedNew.value = false;
        callInit('track_clear');
    }

    function setMeta(field, value) {
        callInit('track_meta', field, String(value));
    }

    // ---- placing -------------------------------------------------------------------------------------------------

    // The next gate at the car: the first is the start, on a sprint the newest is the finish (GE decides).
    function place() {
        callInit('track_place');
    }

    function setWidth(value) {
        callInitNumber('track_width', value);
    }

    function stopRecording() {
        callInit('track_stop_recording');
    }

    function openKeys() {
        callInit('track_open_keys');
    }

    function refreshBindings() {
        engineLua(NOTIFY_BINDINGS);
    }

    // ---- the mouse mode (ADR-0070) ---------------------------------------------------------------------------------

    // The Place with switch: 'mouse' or 'car', each button its own way, so a stale state can never invert it. GE starts
    // or ends the mouse mode and says which stands in the next push.
    function placeWith(mode) {
        callInit('track_place_with', mode);
    }

    function placeCrosshair() {
        callInit('track_crosshair');
    }

    // ---- the parts (ADR-0069 amendment 2026-12-22) -----------------------------------------------------------------

    // Parts are edited with the mouse only, so from the car the panel shows the gates whatever Edit says.
    function editsParts() {
        return state.value.active && state.value.mouse && state.value.parts.what === 'parts';
    }

    // The Edit switch: 'gates' or 'parts', each button its own.
    function editWhat(what) {
        callInit('track_edit_what', what);
    }

    // The list is long and the same all along on a map, so it is asked for once per map, when the parts are first shown.
    function requestPartList() {
        const map = state.value.parts.map;
        if (!editsParts() || !map || partList.value.map === map || partListAsked === map) {
            return;
        }
        partListAsked = map;
        callInit('request_track_parts');
    }

    function onParts(payload) {
        partList.value = readPartList(payload);
        partForm.search = '';
        partForm.category = partList.value.categories.length ? partList.value.categories[0].name : '';
    }

    // One category is open at a time; a click on the open one closes it.
    function openPartCategory(name) {
        partForm.category = partForm.category === name ? '' : name;
    }

    function choosePart(file) {
        callInit('track_part_choose', file);
    }

    function setPartForm(partShape) {
        callInit('track_part_form', partShape);
    }

    // track_part_knob('<knob>', <number>): a value that is not a finite number sends nothing.
    function setPartKnob(knob, value) {
        const number = Number(value);
        if (Number.isFinite(number)) {
            engineLua(`beamcomp_init.track_part_knob(${luaQuote(knob)}, ${number})`);
        }
    }

    // A stepper press: the value GE last pushed, moved by one step.
    function stepPartKnob(knob, delta) {
        const selected = state.value.parts.selected || {};
        setPartKnob(knob, Math.round(((Number(selected[knob]) || 0) + delta) * 1000) / 1000);
    }

    // Whether the selected part follows the ground's slope: GE takes 1 for on and 0 for off.
    function setFollowSlope(isOn) {
        setPartKnob('followSlope', isOn ? 1 : 0);
    }

    function deletePart() {
        callInit('track_part_delete');
    }

    // ---- the gates -----------------------------------------------------------------------------------------------

    function selectGate(position) {
        callInitNumber('track_select', position);
    }

    function stepGate(delta) {
        callInitNumber('track_step', delta);
    }

    // track_knob('<knob>', <number>): a value that is not a finite number sends nothing.
    function setKnob(knob, value) {
        const number = Number(value);
        if (!Number.isFinite(number)) {
            return;
        }
        engineLua(`beamcomp_init.track_knob(${luaQuote(knob)}, ${number})`);
    }

    // A stepper press: the value GE last pushed, moved by one step.
    function stepKnob(knob, delta) {
        const knobs = state.value.knobs || {};
        const current = Number(knobs[knob]) || 0;
        setKnob(knob, Math.round((current + delta) * 1000) / 1000);
    }

    function deleteGate() {
        callInit('track_delete_gate');
    }

    function insertGate() {
        callInit('track_insert_gate');
    }

    // The newest change to the course goes back (GE keeps the steps).
    function undo() {
        callInit('track_undo');
    }

    // ---- saving --------------------------------------------------------------------------------------------------

    // Ask GE to judge the Save field's text (UI -> GE -> BeamCompTrackName). Called on every input in the field and
    // whenever a push seeds it.
    function checkName() {
        callInit('track_check_name', form.saveName.trim());
    }

    // GE's verdict on the text the field holds now, or null while its answer is still on the way.
    function currentVerdict() {
        const verdict = nameVerdict.value;
        return verdict.name === form.saveName.trim() ? verdict : null;
    }

    // Why the name in the Save field cannot be used, in GE's words; '' when it can or the answer is still out.
    function nameProblem() {
        const verdict = currentVerdict();
        return verdict && verdict.problem ? verdict.problem : '';
    }

    // The course has nothing GE refuses, and GE judged the field's own text a name a track can be saved under.
    function canSave() {
        const verdict = currentVerdict();
        return state.value.active && state.value.problems.length === 0 && verdict !== null && !verdict.problem;
    }

    // Save; a name that is already stored asks twice (ADR-0069, the grid list's arm-then-confirm).
    function save() {
        const name = form.saveName.trim();
        if (!canSave()) {
            return;
        }
        const exists = nameExists(name);
        if (exists && armedSave.value !== name) {
            armedSave.value = name;
            return;
        }
        armedSave.value = '';
        callInit('track_save', name, exists ? '1' : '');
    }

    function saveLabel() {
        const name = form.saveName.trim();
        return armedSave.value && armedSave.value === name ? `Replace '${name}'?` : 'Save';
    }

    function canGoToGrid() {
        return state.value.active && !!state.value.savedName && !state.value.dirty;
    }

    function toGrid() {
        callInit('track_to_grid');
    }

    // Close; unsaved changes ask twice.
    function close() {
        if (state.value.active && state.value.dirty && !armedClose.value) {
            armedClose.value = true;
            return;
        }
        armedClose.value = false;
        callInit('close_track_editor');
    }

    function requestData() {
        callInit('request_track_data');
        refreshBindings();
    }

    function tip(key) {
        return tipText(key, {
            dirty: state.value.active && state.value.dirty,
            overwriteArmed: !!armedSave.value,
            undoWhat: state.value.canUndo ? state.value.undoWhat : '',
        });
    }

    return {
        state, tracks, listKnown, keyLabels, form, armedLoad, armedDelete, armedSave, armedClose, armedNew,
        onState, onList, onBindings, onNameVerdict, newTrack, startOver, loadTrack, deleteTrack, setMeta, place,
        setWidth, stopRecording, openKeys, placeWith, placeCrosshair, selectGate, stepGate, setKnob, stepKnob,
        deleteGate, insertGate, undo, checkName, nameProblem, canSave, save, saveLabel, canGoToGrid, toGrid, close,
        requestData, tip, partList, partForm, editsParts, editWhat, onParts, openPartCategory, choosePart, setPartForm,
        setPartKnob, stepPartKnob, setFollowSlope, deletePart,
    };
}
