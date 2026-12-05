// The track editor panel's state and every action it has (ADR-0069, on the pattern of ADR-0068). Created once by
// TrackEditor.vue and handed to the sections with provide / inject.
//
// GE owns the session (race/trackeditor.lua through init.lua's M.tracks); this panel is render and input only. It
// shows BeamCompTrackState (the authoritative session, replaced whole by every push), BeamCompTrackList (the map's
// saved tracks, names and facts), BeamCompTrackName (GE's verdict on the name in the Save field) and the keyboard
// keys of the three placement actions (InputBindingsChanged), and calls beamcomp_init back for every action.
//
// The name a save uses is the one in the Save field, and only GE judges it (customtrack.name_problem, the rule the
// server's valid_name mirrors): the panel asks on every change of the field and trusts an answer only for the very
// text it shows, so no copy of the rule lives here.
import { reactive, ref, shallowRef } from 'vue';
import { callInit, callInitNumber, engineLua, luaQuote } from '../BeamCompShared/ge.js';
import { asArray } from '../BeamCompShared/lists.js';
import { tipText } from './copy.js';
import { keyboardKeys } from './keys.js';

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

// The width stepper of the next gates.
export const WIDTH_STEPS = { coarse: 1, fine: 0.5 };

const EMPTY_STATE = {
    active: false, open: false, name: '', savedName: null, kind: 'circuit', laps: 3, aiRoute: 'road', width: 12,
    recording: false, linePoints: 0, hasLine: false, hasStart: false, course: [], selected: null, knobs: null,
    dirty: false, problems: [], keys: false, result: null, canUndo: false, undoWhat: '', mouse: false, armed: null,
    mouseKeys: true,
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
    const keyLabels = shallowRef({ start: '', checkpoint: '', finish: '' });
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
        const previous = state.value;
        state.value = next;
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

    function place(what) {
        callInit('track_place', what);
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

    // The Free camera button: GE starts or ends the mode and says which in the next push.
    function toggleMouse() {
        callInit('track_mouse_toggle');
    }

    // Set start / Set finish while the mode is on: the next click in the world places it; a second press disarms.
    function arm(what) {
        callInit('track_arm', what);
    }

    function placeCrosshair() {
        callInit('track_crosshair');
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
            mouse: !!state.value.mouse,
            armed: state.value.armed || '',
        });
    }

    return {
        state, tracks, listKnown, keyLabels, form, armedLoad, armedDelete, armedSave, armedClose, armedNew,
        onState, onList, onBindings, onNameVerdict, newTrack, startOver, loadTrack, deleteTrack, setMeta, place,
        setWidth, stopRecording, openKeys, toggleMouse, arm, placeCrosshair, selectGate, stepGate, setKnob, stepKnob,
        deleteGate, insertGate, undo, checkName, nameProblem, canSave, save, saveLabel, canGoToGrid, toGrid, close,
        requestData, tip,
    };
}
