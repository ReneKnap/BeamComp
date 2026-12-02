// The grid editor's app-wide state and every action of the panel (ADR-0037 amendment, fronting ADR-0023, on the
// pattern of ADR-0068). Created once by GridEditor.vue and handed to the sections with provide / inject.
//
// GE owns the live edit session (race/grideditor.lua); this panel is render and input only. It reflects
// BeamCompGridState (the authoritative, clamped knob values) and calls the knob setters back through
// beamcomp_init.*, in the exact form the Angular panel sent them.
//
// A grid BELONGS to a race (ADR-0023 amendment 2026-07-27): the anchored race IS the assignment, so saving writes the
// grid to the race being edited and the Default button points that race's default at the active grid. The Load and
// Save areas are collapsed to their buttons and reveal what each action needs (amendment 2026-07-30): Load opens the
// saved-grid list and a row IS the load, Save grid reveals the name row, and a grid is deleted from its row,
// two-step. Because a load clears the running edit session, a row click is itself two-step while a session runs.
import { reactive, ref, shallowRef } from 'vue';
import { callInit, callInitNumber, engineLua, luaQuote, oneLine } from '../BeamCompShared/ge.js';
import { asArray } from '../BeamCompShared/lists.js';
import { tipText } from './copy.js';
import { createEditing } from './editing.js';
import { gridOptions, raceOptions, suggestGridName } from './grids.js';
import {
    clampKnob, clampPreview, displayToSlot, PREVIEW_MIN, SLOT_DISPLAY_MIN, slotLabel, slotToDisplay,
} from './knobs.js';
import { createPlanView, planOf } from './plan.js';

// grid_set('<knob>', <number>): the knob single-quoted, the value numeric; a value that is not a finite number sends
// nothing.
function sendKnob(knob, value) {
    const number = Number(value);
    if (!Number.isFinite(number)) {
        return;
    }
    engineLua(`beamcomp_init.grid_set(${luaQuote(knob)}, ${number})`);
}

// grid_set('<knob>', <bool>) as a Lua boolean literal, so grideditor stores a genuine true/false: grid.lua reads all
// three switches as `== true`, where a quoted "false" or a 0 would read as ON (0 is truthy in Lua).
function sendSwitch(knob, isOn) {
    engineLua(`beamcomp_init.grid_set(${luaQuote(knob)}, ${isOn ? 'true' : 'false'})`);
}

// A line into the client log under beamcomp.grid, through the one GE function for it (note_grid_plan), so the tag
// lives on the Lua side. Line breaks are stripped: Lua refuses one inside a single-quoted string.
function notePlan(message) {
    callInit('note_grid_plan', oneLine(message));
}

// The provide / inject key the sections find the editor under.
export const EDITOR_KEY = Symbol('beamCompGridEditor');

export function createGridEditor() {
    // The authoritative live session as last reflected by GE, replaced whole by every push. `segments` is the
    // ordered breakpoint boundaries ([{startSlot}]), `activeSegment` the 1-based index the knobs edit,
    // `activeStartSlot` that segment's start slot. Every slot in here is a GE SLOT (0-based); only what is rendered
    // from it is 1-based. `knobDefaults` are the layout defaults GE falls back to for a knob a loaded block omits.
    // `setupDirection` is deliberately not seeded: absent means no direction line. `plan` is the field as GE lays it
    // out (planOf).
    const state = shallowRef({ active: false, race: null, direction: 'forward', hasReverse: false, hasDrag: false,
        previewCount: 16, segments: [], activeSegment: 1, activeStartSlot: 0, knobs: null, knobDefaults: null,
        plan: null });
    const races = shallowRef([]);
    const grids = shallowRef([]);
    // `loadName` holds a gridKey (race + name), not a bare name: the list spans several races.
    const form = reactive({ race: '', loadName: '', saveName: '' });
    // Editable mirror of the number fields, synced from the state on each push. The knob entries hold GE's own
    // values; `breakpointDisplay` alone is in DISPLAY space, which is why it is not called breakpointSlot.
    const edit = reactive({});
    const savedName = ref(null);     // set after a save/load; gates the default button (it needs a saved grid)
    const open = ref(null);          // name of the currently open dropdown ('race' | 'loadName'), or null
    const raceOpts = shallowRef([]);
    const gridOpts = shallowRef([]);
    let gridsByKey = {};             // gridKey -> {name, race, isDefault}, rebuilt with the load options
    // The two armed keys are gridKeys, so arming one row disarms every other for free. Neither lives in `form`, so
    // no GE push can arm a row by itself.
    const armedLoad = ref('');       // gridKey of the row armed to REPLACE the running session with its grid
    const armedDelete = ref('');     // gridKey of the row whose delete is armed for its confirming click
    const root = shallowRef(null);   // the panel's root element, set by GridEditor.vue

    const editor = { state, edit };
    const editing = createEditing(editor);
    Object.assign(editor, { editing, note: notePlan, selectSegment, focusBreakpoint });
    const planView = createPlanView(editor);

    // ---- The open dropdown ----------------------------------------------------------------------------------
    // Closing the saved-grid list disarms every row: an armed load or delete left behind would fire on the FIRST
    // click the next time the list opened. The list closes from four places (toggle, a row's load, New grid, an
    // outside click) and opening the Race dropdown closes it too, so every change of `open` goes through here.
    function setOpen(field) {
        open.value = field;
        if (field !== 'loadName') {
            armedLoad.value = '';
            armedDelete.value = '';
        }
    }

    function toggle(field) {
        setOpen(open.value === field ? null : field);
    }

    // A click outside any dropdown closes it (native <select> does not open in the CEF overlay, so the dropdowns are
    // ours). A click on this panel's own .bc-dd (head or list) is left to toggle / pick; anything else closes it.
    function closeOnOutsideClick(event) {
        if (open.value === null) {
            return;
        }
        for (let node = event.target; node && node !== document; node = node.parentNode) {
            if (node.classList && node.classList.contains('bc-dd') && root.value && root.value.contains(node)) {
                return;
            }
        }
        setOpen(null);
    }

    // The Race dropdown's head label: the picked race's name, else the raw value, else the empty label.
    function labelFor(emptyLabel) {
        const option = raceOpts.value.find(entry => entry.v === form.race);
        return option ? option.label : (form.race || emptyLabel);
    }

    // ---- The saved-grid list ----------------------------------------------------------------------------------
    // A key that is no longer in the map's grids must not survive as the marked row, and above all not as an ARMED
    // one: a grid deleted and re-created while the list stayed open would otherwise render already armed and delete
    // (or replace the session) on ONE click. This is the single owner of the pruning: deleteGrid deliberately does
    // not clear anything by hand, so a server-side write failure (which echoes the list back WITH the grid) leaves
    // everything standing, and another admin's delete is covered by the same code.
    function rebuildGridOpts() {
        const built = gridOptions(grids.value, races.value, form.race);
        gridOpts.value = built.options;
        gridsByKey = built.byKey;
        if (form.loadName && !gridsByKey[form.loadName]) {
            form.loadName = '';
        }
        if (armedLoad.value && !gridsByKey[armedLoad.value]) {
            armedLoad.value = '';
        }
        if (armedDelete.value && !gridsByKey[armedDelete.value]) {
            armedDelete.value = '';
        }
    }

    function pick(field, value) {
        form[field] = value;
        setOpen(null);
        if (field === 'race') {
            // The anchored race splits the saved-grid list into "this race" and the rest. No save-name suggestion
            // here on purpose: re-anchoring does NOT move where a running session saves (grideditor owns the
            // session's race), so a suggestion for the newly picked race would describe a race the Save never
            // reaches. The save field follows the save target and is set where that target is decided: newGrid (a
            // suggestion) and loadGrid (the loaded grid's own name).
            rebuildGridOpts();
        }
    }

    // A row in the saved-grid list is the way IN: it loads that grid. The divider does nothing at all, not even close
    // the list. With no session the click loads at once (nothing to lose); with one running the first click only
    // ARMS that row ("replace?") and the second one loads, because grid_open_saved CLEARS THE EDITOR FIRST. Arming a
    // row for load disarms any armed delete and vice versa: one armed thing at a time, on one row at a time.
    function pickGrid(option) {
        if (!option || option.separator) {
            return;
        }
        armedDelete.value = '';
        if (state.value.active && armedLoad.value !== option.v) {
            armedLoad.value = option.v;
            return;
        }
        armedLoad.value = '';
        pick('loadName', option.v);
        loadGrid();
    }

    // Load a saved grid for editing, re-anchored onto the selected race (grid params are relative to a start line,
    // so a grid keeps its layout against whatever race is being edited). Load addresses the grid by its OWN race;
    // saving it afterwards writes it to the ANCHORED race, which is how a layout is copied from one track to another.
    // A number still being typed belongs to the session this replaces, so it goes unsent.
    function loadGrid() {
        const grid = gridsByKey[form.loadName] || null;
        if (!grid) {
            return;
        }
        editing.dropTyping();
        planView.newSession();
        savedName.value = grid.name;
        form.saveName = grid.name;
        callInit('grid_open_saved', grid.race, grid.name, form.race || '');
    }

    // Delete one saved grid from its row, two-step on the same button: the first click ARMS that row ("sure?" in the
    // danger color), only a second click deletes. The click must not reach the row, or it would load (or arm for
    // load) the very grid being deleted; the template stops it. The server echoes the updated list, which prunes
    // this key everywhere it was held (rebuildGridOpts), hence no hand-clearing here.
    function deleteGrid(key) {
        const grid = gridsByKey[key];
        if (!grid) {
            return;
        }
        armedLoad.value = '';
        if (armedDelete.value !== key) {
            armedDelete.value = key;
            return;
        }
        armedDelete.value = '';
        callInit('grid_delete', grid.race, grid.name);
    }

    // Start a fresh grid from the track default for the chosen race, with a save-name suggestion for the race this
    // session will belong to (grid_open_new anchors it to form.race). The list closes too: New grid sits inside the
    // Load area's .bc-dd, which the outside click exempts, and an open list would hang over the sections this very
    // click reveals. A number still being typed belongs to the session this replaces, so it goes unsent.
    function newGrid() {
        if (!form.race) {
            return;
        }
        editing.dropTyping();
        planView.newSession();
        setOpen(null);
        savedName.value = null;
        form.saveName = suggestGridName(grids.value, form.race);
        callInit('grid_open_new', form.race);
    }

    // ---- Pushes from GE ---------------------------------------------------------------------------------------
    function onGridData(payload) {
        races.value = asArray(payload && payload.races);
        raceOpts.value = raceOptions(races.value);
        // Pre-select the carried race only while no choice has been made, so a later push that still carries the
        // seed never overrides a manual pick.
        if (!form.race && payload && payload.seedRace) {
            form.race = payload.seedRace;
        }
        // The race labels and the anchored race both feed the saved-grid blocks.
        rebuildGridOpts();
    }

    // The map's saved grids as {name, race, isDefault} (ADR-0023 amendment).
    function onGridList(payload) {
        grids.value = asArray(payload && payload.grids);
        rebuildGridOpts();
    }

    function onGridState(payload) {
        const next = { ...(payload || state.value) };
        // The breakpoint boundaries are a list, and grideditor.segment_bounds() returns an EMPTY one whenever no edit
        // session runs: the case that crosses the bridge as {}. The plan's three lists the same way: a one-part grid
        // sends its boundaries as {}.
        next.segments = asArray(next.segments);
        next.plan = planOf(next.plan);
        state.value = next;
        // savedName tracks the active grid's persisted name (gates the default button, marks the overwrite target).
        savedName.value = next.name || null;
        if (next.active && next.race && !form.race) {
            // Restore the anchor after a panel reopen, without clobbering a choice the admin has already made. The
            // anchor decides which grids are "this race's", so re-block.
            form.race = next.race;
            rebuildGridOpts();
        }
        // Restore the overwrite name only when the field is empty (reopen): newGrid / loadGrid set it explicitly,
        // and a knob push must not wipe a save-as name the admin is typing. A reopen onto a never-saved session gets
        // no suggestion: this state arrives before the grid list, so any suggestion now would be the "race has
        // nothing yet" one, wrong and frozen in place. The admin gets one from the next New grid.
        if (!form.saveName && next.name) {
            form.saveName = next.name;
        }
        editing.afterPush();
        planView.afterPush();
    }

    // ---- Variant, camera, close ---------------------------------------------------------------------------------
    function setDirection(direction) {
        callInit('grid_set_direction', direction);
    }

    // The line under the variants while the race setup runs this race in another one (ADR-0037 amendment
    // 2026-10-11; Drag since ADR-0067 amendment 2026-11-15). GE sends setupDirection only while the running session
    // edits the race the setup panel's Edit… carried, so an absent field is no line. Nothing is kept from an earlier
    // push (the state is replaced whole) and nothing is inferred here: the same rule as the setup panel's
    // serverDefaults.
    function directionNote() {
        const carried = state.value.setupDirection;
        if (!state.value.active || !carried || carried === state.value.direction) {
            return '';
        }
        if (carried === 'reverse') {
            return 'The race setup runs this race in reverse.';
        }
        if (carried === 'forward') {
            return 'The race setup runs this race forward.';
        }
        if (carried === 'drag') {
            return 'The race setup runs this race as a drag race.';
        }
        return '';
    }

    // Put the camera back above P1 of the grid being edited (ADR-0063). The camera already jumps on every New and
    // Load by itself; this button is for after the admin has flown somewhere else.
    function cameraToGrid() {
        callInit('grid_camera_to_grid');
    }

    // Close ends the edit session GE-side (grid and preview cleared) and hides the panel; a reopen starts fresh.
    function close() {
        callInit('close_grid_editor');
    }

    // ---- Knobs ------------------------------------------------------------------------------------------------
    // Where a knob's hold starts: the current authoritative value (auto/blank starts at 0), the GE echo,
    // deliberately NOT the field. A number typed but never committed must not become the base a stepper counts from.
    function knobHold(knob) {
        const current = state.value.knobs ? state.value.knobs[knob.key] : undefined;
        return {
            base: (current === undefined || current === null) ? 0 : Number(current),
            clamp: value => clampKnob(knob, value),
            send: value => sendKnob(knob.key, value),
        };
    }

    // Stepper: nudge a knob by `delta` (a fine ±0.05 or coarse ±1.0). A tap is one step; holding the button repeats
    // it against the accumulator instead of against the echo.
    function stepKnob(knob, delta) {
        if (!state.value.active) {
            return;
        }
        editing.advanceHold(editing.holdFor(knob.key, knobHold, knob), delta);
    }

    // Switch toggle: send the boolean to GE, whose echo drives the On/Off highlight (not local state).
    function setFlag(knob, isOn) {
        if (!state.value.active) {
            return;
        }
        sendSwitch(knob.key, isOn);
    }

    // The gray placeholder of an empty knob field. A knob only reads empty when the loaded block carries no value for
    // it, and GE then falls back to the layout default (grid.resolved_params): name that number, "0 (default)". The
    // value is pushed with the knobs (knobDefaults), so nothing here duplicates a Lua constant; "-" remains for a knob
    // GE carries no default for. The two `auto` knobs never get here: the unpinned one reads "auto".
    function knobHint(knob) {
        const defaults = state.value.knobDefaults || {};
        const value = defaults[knob.key];
        return (typeof value === 'number' && Number.isFinite(value)) ? `${value} (default)` : '-';
    }

    // How a knob field's typed number goes out: as typed (GE clamps it and the echo says so).
    function knobTyping(knob) {
        return {
            clamp: value => value,
            send: value => sendKnob(knob.key, value),
        };
    }

    // A knob field's number changed: (re)start the typing pause.
    function knobTyped(knob) {
        editing.typed(knob.key, knobTyping, knob);
    }

    // ---- Preview count (cars per heat on the Drag variant) -----------------------------------------------------
    // Where its hold starts and how a tick is clamped (clampPreview): a long hold parks at 32 instead of running the
    // accumulator on. The authority, as for knobHold.
    function previewHold() {
        return {
            base: Number(state.value.previewCount || PREVIEW_MIN),
            clamp: clampPreview,
            send: value => callInitNumber('grid_set_preview', value),
        };
    }

    function stepPreview(direction) {
        if (!state.value.active) {
            return;
        }
        editing.advanceHold(editing.holdFor('previewCount', previewHold), direction);
    }

    // A typed count goes out clamped like a held tick, so 40 confirmed with Enter lands on 32, and the pause's send
    // and the Enter that follows it compare like with like.
    function previewTyping() {
        return {
            clamp: clampPreview,
            send: value => callInitNumber('grid_set_preview', value),
        };
    }

    function previewTyped() {
        editing.typed('previewCount', previewTyping);
    }

    // ---- Breakpoints / parts (ADR-0023 amendment) ----------------------------------------------------------------
    // The GE session owns the segment list; the panel only asks it to select / create / remove and reflects the echo.

    // Where the breakpoint field's hold starts: the field is local and freely typed, so unlike the knobs it seeds off
    // the field itself (already a DISPLAY number) and falls back to the active segment's start slot, a GE SLOT and
    // therefore converted. `send: null`: the value never reaches GE (Add breakpoint does that).
    function breakpointHold() {
        let base = Number(edit.breakpointDisplay);
        if (!Number.isFinite(base)) {
            base = slotToDisplay(state.value.activeStartSlot || 0);
        }
        return {
            base,
            clamp: value => (value < SLOT_DISPLAY_MIN ? SLOT_DISPLAY_MIN : value),
            send: null,
        };
    }

    // Nudge the breakpoint field (it does not apply). Clamped to the display floor: holding `-` parks at P1. The
    // floor also keeps the field's own min of 1 from refusing the number mid-hold.
    function stepBreakpoint(delta) {
        editing.advanceHold(editing.holdFor('breakpointDisplay', breakpointHold), delta);
        planView.draftChanged('stepped');
    }

    // Select the segment starting at `slot`, or create one there seeded from the covering segment. `slot` is a GE
    // SLOT (0-based) and goes to GE untouched; anything coming from the display side goes through selectTypedSegment.
    function selectSegment(slot) {
        if (!state.value.active) {
            return;
        }
        callInitNumber('grid_select_segment', slot);
    }

    // The typed field's own way in: a DISPLAY number, converted here, once. Add breakpoint and Enter both land here,
    // with no pause: stopping at "1" on the way to "12" must not create a segment. An unusable field does nothing: an
    // EMPTY field's model is null and Number(null) is 0, which unguarded would hand GE the slot -1. Either way the
    // number is settled now, so the plan's dashed line goes.
    function selectTypedSegment() {
        planView.settleDraft();
        const display = Number(edit.breakpointDisplay);
        if (!Number.isFinite(display) || display < SLOT_DISPLAY_MIN) {
            return;
        }
        selectSegment(displayToSlot(display));
    }

    // Remove the active breakpoint (merges its slots into the previous segment). GE rejects segment 0.
    function removeSegment() {
        if (!state.value.active) {
            return;
        }
        callInit('grid_remove_segment');
    }

    // The hint above the plan: which part the settings below edit, and which positions that is. Ranges come from GE's
    // plan (the last PREVIEWED slot of a part), so the last part ends at the preview count, and a part starting past
    // the preview says so.
    function partHint() {
        const plan = state.value.plan;
        const index = state.value.activeSegment;
        const part = plan && plan.parts[index - 1];
        if (!part) {
            return '';
        }
        const head = `Part ${index} of ${plan.parts.length}`;
        const first = slotLabel(part.startSlot);
        if (part.lastSlot === undefined || part.lastSlot === null) {
            return `${head} starts at ${first}, which is not in the preview. The settings below change only its `
                + 'positions.';
        }
        if (part.lastSlot === part.startSlot) {
            return `${head}: ${first}. The settings below change only this position.`;
        }
        const range = `${head}: ${first} to ${slotLabel(part.lastSlot)}.`;
        if (plan.parts.length === 1) {
            return `${range} The settings below change every position.`;
        }
        return `${range} The settings below change only these positions.`;
    }

    // The breakpoint field, focused with its text selected after a dot click.
    function focusBreakpoint() {
        const input = root.value && root.value.querySelector('input[data-bc-breakpoint]');
        if (input) {
            input.focus();
            input.select();
        }
    }

    // ---- Save and Default ---------------------------------------------------------------------------------------
    // Non-empty AND no whitespace. A grid name has to survive `/race grid=<name>`, whose parser splits on whitespace,
    // plus grid_save's own guard: a spaced name is unsaveable AND unaddressable.
    function canSave() {
        return Boolean(state.value.active && form.saveName && !/\s/.test(form.saveName));
    }

    // Write the grid and answer whether it was written. The name STAYS: it is the overwrite target from here on. The
    // send is optimistic like every other action here: the server chats the save and echoes the updated list.
    function saveGrid() {
        if (!canSave()) {
            return false;
        }
        callInit('grid_save', form.saveName);
        savedName.value = form.saveName;
        return true;
    }

    // Make the active grid its race's default: a grid belongs to the race it was saved against, so the target is
    // always the session's race.
    function makeDefault() {
        if (!savedName.value || !state.value.race) {
            return;
        }
        callInit('grid_assign', state.value.race, savedName.value);
    }

    // Hover help text by key (copy.js), read when the help is shown. The Default help is keyed on the SESSION's race.
    function tip(key) {
        return tipText(key, { savedName: savedName.value, race: state.value.race, grids: grids.value });
    }

    // Pull the dataset once the panel is mounted: a freshly added app misses the open-time push, so it asks GE for
    // the lists itself. GE pushes on open and the server echoes the updated list after a save, an assign and a
    // delete alike, which together cover every timing. There is deliberately no manual refresh control.
    function requestData() {
        callInit('request_grid_data');
    }

    return Object.assign(editor, {
        form, savedName, open, raceOpts, gridOpts, armedLoad, armedDelete, root,
        plan: planView.plan,
        toggle, closeOnOutsideClick, labelFor, pick, pickGrid, deleteGrid, newGrid,
        onGridData, onGridList, onGridState,
        setDirection, directionNote, cameraToGrid, close,
        stepKnob, setFlag, knobHint, knobTyped, stepPreview, previewTyped,
        stepBreakpoint, selectTypedSegment, removeSegment, partHint,
        breakpointTyped: planView.breakpointTyped,
        breakpointBlurred: planView.breakpointBlurred,
        planPress: planView.press,
        planPressEnded: planView.pressEnded,
        planDrag: planView.drag,
        planZoom: planView.zoom,
        planClick: planView.click,
        planMeasure: planView.measure,
        endHold: editing.endHold,
        typingKey: editing.typingKey,
        commitTyped: editing.commitTyped,
        canSave, saveGrid, makeDefault, tip, requestData,
        dropTyping: editing.dropTyping,
    });
}
