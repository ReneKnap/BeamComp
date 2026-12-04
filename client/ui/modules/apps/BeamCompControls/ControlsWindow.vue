<template>
    <div class="bc-controls">
        <TitleBar :capturing="!!prompt" @close="close" />
        <div class="bc-ctl-body">
            <!-- Nothing is claimed before the engine has answered: an early "[N/A]" would tell a correctly bound
                 player that he has no key, which is the one thing this window must never do. -->
            <div v-if="!rows" class="bc-ctl-wait">Reading your key bindings.</div>
            <AssistRow
                v-for="row in rows"
                :key="row.action"
                :row="row"
                :binding="bindingComponent"
                :can-bind="canBind"
                :can-edit="canEdit"
                @edit="control => edit(row, control)"
                @add="add(row)"
                @remove="control => remove(row, control)"
            />
            <!-- The track editor's keys (ADR-0069), for a race admin only and once the engine knows the actions. -->
            <template v-if="trackRows && trackRows.length">
                <div class="bc-ctl-group">Track editor</div>
                <AssistRow
                    v-for="row in trackRows"
                    :key="row.action"
                    :row="row"
                    :binding="bindingComponent"
                    :can-bind="canBind"
                    :can-edit="canEdit"
                    @edit="control => edit(row, control)"
                    @add="add(row)"
                    @remove="control => remove(row, control)"
                />
            </template>
            <!-- While a capture runs the player's controls are dead, so this line is the only thing on screen
                 telling him what to do and how to get out. It replaces the footer rather than joining it. -->
            <div v-if="prompt" class="bc-ctl-prompt">{{ prompt }}</div>
            <!-- The outcome of the last action, one line, cleared by the next one. -->
            <div v-if="status && !prompt" class="bc-ctl-status">{{ status }}</div>
            <!-- Everything here depends on the engine surface, so the row hangs on canBind || canEdit; each line
                 still carries its own condition, so a player who cannot open the settings is not told to. -->
            <div v-if="!prompt && (canBind || canEdit)" class="bc-ctl-hint">
                <span v-if="canBind">Click a key to change it, + to add one.</span>
                <span v-if="!canBind && canEdit">Click a key to open BeamNG's controls settings.</span>
                <button v-if="canEdit" class="bc-ctl-settings" @click="openSettings">Game settings</button>
            </div>
        </div>
    </div>
</template>

<script setup>
// The window /keys opens (ADR-0061): where BeamComp's two in-race assists are bound, on EVERY device, drawn with
// the game's own BngBinding, rebound in place through the game's controls store, with a button into BeamNG's
// controls settings.
//
// Three engine touchpoints, each probed and each named in ONE log line per mount, because each fails SILENTLY
// when a game version moves it (ADR-0017): a renamed component renders nothing, a missing store function would
// throw on a click, a route nobody knows does nothing. The line names the SOURCE of each capability, not a
// count: "2 of 2 rows rendered" would be just as happy with two empty bindings.
//
// The legacy Angular rung of the settings jump is gone: it asked Angular's router for
// 'menu.options.controls.bindings.edit', which 0.40 no longer has, and a Vue app has no Angular router to ask.
// What remains is the GE side, which resolves the new options UI's route against the router's own table.
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { BngBinding } from '@/common/components/base';
import { $translate } from '@/services';
import { callInitIfLoaded, engineLua } from '../BeamCompShared/ge.js';
import { useHooks } from '../BeamCompShared/hooks.js';
import { componentProblem, noteReporter } from '../BeamCompShared/errors.js';
import { BINDING_PROPS, buildRows, buildTrackRows, duplicateNote, pairText } from './bindings.js';
import { controlsStore, useKeyCapture } from './capture.js';
import AssistRow from './AssistRow.vue';
import TitleBar from './TitleBar.vue';

// How long to wait for GE's answer about the options route before settling the probe line (ms). The answer is a
// local guihook round trip and arrives in a frame or two; this only bounds the case where it never comes.
const ROUTE_ANSWER_TIMEOUT = 2000;

// Ask the engine for the current bindings, as the game's own Keys app does. Also sent after every write:
// nothing promises that saveBindingsToDisk notifies the UI, and a window showing the key the player just
// replaced would be the one wrong thing this window must never show.
const NOTIFY_BINDINGS = 'extensions.core_input_bindings.notifyUI("beamcomp controls window")';

// The four calls a rebind needs, all on the exposed store. An undocumented surface the game exposes for its own
// UI, so each is checked: when one disappears the window degrades to the settings jump instead of throwing.
const REBIND_FUNCTIONS = ['captureBinding', 'addNewBinding', 'updateBinding', 'deleteBinding'];

const note = noteReporter('note_controls');
const hooks = useHooks(note);

// PROBE 1: can we draw with the game's own BngBinding? Null when yes, else the reason. Two conditions: the
// component must exist with the props we hand it, and the store function it draws with must be there, because a
// component that exists is not yet a component that can draw (it would throw on every render without it).
function drawingProblem() {
    const missing = componentProblem(BngBinding, 'BngBinding', BINDING_PROPS);
    if (missing) {
        return missing;
    }
    const store = controlsStore();
    if (!store || typeof store.makeViewerObj !== 'function') {
        return 'window.bngVue.controls.makeViewerObj is missing';
    }
    return null;
}

// PROBE 2: may we rebind here, or only show? Null when yes, else the reason.
function rebindProblem() {
    const store = controlsStore();
    if (!store) {
        return 'window.bngVue.controls is missing';
    }
    const missing = REBIND_FUNCTIONS.find(name => typeof store[name] !== 'function');
    return missing ? `window.bngVue.controls.${missing} is missing` : null;
}

const drawing = drawingProblem();
const rebinding = rebindProblem();
const bindingComponent = drawing ? null : BngBinding;
const canBind = !rebinding;
const canEdit = ref(false);
// Deliberately null, not two empty rows: an early '[N/A]' would tell a correctly bound player that he has no
// key bound, and a wrong 'you have none' is exactly as bad as a wrong key.
const rows = ref(null);
// The track editor rows: null until GE said this player is a race admin (trackKeys on BeamCompControlsRoute).
const trackRows = ref(null);
const prompt = ref(null);
const status = ref(null);

let settingsRoute = null;     // the options route GE resolved, or null while unknown or absent
let isProbeLineWritten = false;
let isDuplicateNoted = false; // the duplicate line is written once per mount
let payload = null;           // the last InputBindingsChanged, kept for a write's template and conflicts
let showsTrackKeys = false;   // GE's trackKeys: this player is a race admin, so the track editor keys are his too
let routeAnswerWait = null;

function refreshBindings() {
    engineLua(NOTIFY_BINDINGS);
}

const capture = useKeyCapture({
    prompt,
    status,
    getPayload: () => payload,
    note,
    translate: key => $translate.instant(key),
    refreshBindings,
});

// The probe line, ONCE per mount and only when the settings jump is settled: a line naming a target that is
// about to change would be worse than none.
function writeProbeLine(suffix) {
    if (isProbeLineWritten) {
        return;
    }
    isProbeLineWritten = true;
    canEdit.value = settingsRoute !== null;
    note(`bindings drawn by ${drawing ? `the built-in fallback (${drawing})` : "the game's own BngBinding component"}`
        + `; rebinding ${rebinding ? `unavailable (${rebinding})` : 'in the window'}`
        + `; settings open ${settingsRoute !== null ? `the new options ui ('${settingsRoute}')` : 'nothing (no route in this build)'}`
        + suffix);
}

// GE's answer about the new options UI: a name enables the settings jump, an empty string leaves it off.
hooks.on('BeamCompControlsRoute', data => {
    const route = data && data.route;
    if (typeof route === 'string' && route !== '') {
        settingsRoute = route;
    }
    if (data && data.trackKeys === true && !showsTrackKeys) {
        showsTrackKeys = true;
        refreshTrackRows();
    }
    writeProbeLine('');
});

hooks.on('InputBindingsChanged', data => {
    payload = data || null;
    rows.value = buildRows(data);
    refreshTrackRows();
    noteDuplicates([...rows.value, ...(trackRows.value || [])]);
});

function refreshTrackRows() {
    if (showsTrackKeys && payload) {
        trackRows.value = buildTrackRows(payload);
    }
}

hooks.on('RawInputChanged', capture.cancelOnRightClick);

// The duplicate tripwire, ONCE per mount: the engine re-broadcasts after every write and on unrelated changes.
function noteDuplicates(currentRows) {
    if (isDuplicateNoted) {
        return;
    }
    const duplicates = duplicateNote(currentRows);
    if (duplicates) {
        isDuplicateNoted = true;
        note(duplicates);
    }
}

// GE owns the toggle state, so the X and a second /keys agree, and close_controls also releases a capture this
// window may still be holding.
function close() {
    callInitIfLoaded('close_controls');
}

// Into BeamNG's controls settings, on the bindings list: the new options UI has no deep link onto one binding.
function openSettings() {
    if (capture.isCapturing() || settingsRoute === null) {
        return;
    }
    try {
        callInitIfLoaded('open_controls_bindings');
    } catch (error) {
        note(`opening the new options ui ('${settingsRoute}') threw: ${error}`);
    }
}

// Clicking a chip: rebind it when we can, otherwise open the settings.
function edit(row, control) {
    if (capture.isCapturing()) {
        return;
    }
    if (canBind) {
        capture.begin(row, control);
        return;
    }
    openSettings();
}

// The [N/A] chip and the per-row '+': the same capture, written as a new binding.
function add(row) {
    edit(row, null);
}

// The small x on a chip. No confirmation: the row shows the result at once and can put it straight back, a
// cheaper undo than a prompt nobody reads. A chip can stand for several identical entries, and the x takes ALL
// of them; deleteBindings saves once per device. It is optional on purpose and not one of REBIND_FUNCTIONS: a
// build without it keeps the whole rebind feature and only removes one copy per click.
function remove(row, control) {
    if (capture.isCapturing() || !canBind) {
        return;
    }
    const target = { devname: control.device, control: control.key, action: row.action };
    const attempt = `remove ${row.action} ${pairText(control.device, control.key)}`;
    let outcome;
    try {
        const store = controlsStore();
        if (control.copies > 1 && typeof store.deleteBindings === 'function') {
            store.deleteBindings(Array.from({ length: control.copies }, () => ({ ...target })));
            outcome = `${control.copies} entries via deleteBindings`;
        } else {
            store.deleteBinding(target);
            outcome = control.copies > 1
                ? `1 of ${control.copies} entries via deleteBinding (deleteBindings is missing)`
                : '1 entry via deleteBinding';
        }
    } catch (error) {
        status.value = 'Could not remove.';
        note(`${attempt}: threw ${error}`);
        return;
    }
    note(`${attempt}: ${outcome}`);
    status.value = null;
    refreshBindings();
}

onMounted(() => {
    // If GE's answer never comes, say so rather than never writing the probe line.
    routeAnswerWait = setTimeout(() => writeProbeLine(' (asked GE for the new options route, no answer)'), ROUTE_ANSWER_TIMEOUT);
    refreshBindings();
    callInitIfLoaded('request_controls_route');
});

// The window can go away under a running capture: a UI reload, the HUD-apps layer unmounting on a menu route,
// the window removed from the layout. Nobody would be left to end it, so end it here; end() bumps the generation
// first and asks GE for the release, the side that outlives us.
onBeforeUnmount(() => {
    clearTimeout(routeAnswerWait);
    if (capture.isCapturing()) {
        capture.end(null);
    }
});
</script>

<style scoped>
/* This app IS interactive (app.json carries no "interactive": "no", unlike BeamCompHud): every chip is a button,
   so the host frame keeps pointer-events: auto. user-select: none is what the game's Angular slot gave the
   window, which the Vue host does not. */
.bc-controls { display: flex; flex-direction: column; height: 100%; box-sizing: border-box;
  font-family: 'Roboto', sans-serif; font-size: 13px; color: #f0f0f0; user-select: none;
  background: rgba(20, 22, 26, 0.92); border-radius: 4px; overflow: hidden; }
.bc-ctl-body { flex: 1 1 auto; overflow-y: auto; padding: 6px 8px; }
.bc-ctl-wait { color: #9aa3ad; font-size: 12px; }
/* The heading over the track editor's keys. */
.bc-ctl-group { margin-top: 8px; padding-top: 4px; border-top: 1px solid rgba(255,255,255,0.12);
  font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: #8fd3ff; }
/* Wraps because the row carries a button beside the hint and the window may be dragged down to its minimum;
   without it the button would be cut off with nothing to show for it. */
.bc-ctl-hint { color: #9aa3ad; font-size: 11px; margin-top: 8px;
  border-top: 1px solid rgba(255,255,255,0.12); padding-top: 5px;
  display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
/* The capture prompt is the loudest thing in the window on purpose: while it is up, nothing the player presses
   does what it normally does. */
.bc-ctl-prompt { margin-top: 8px; border-top: 1px solid rgba(255,255,255,0.12); padding-top: 5px;
  color: #ffd54f; font-size: 12px; }
.bc-ctl-status { margin-top: 8px; border-top: 1px solid rgba(255,255,255,0.12); padding-top: 5px;
  color: #8fd3ff; font-size: 11px; }
.bc-ctl-settings { margin-left: auto; background: #2a2e35; color: #f0f0f0;
  border: 1px solid rgba(255,255,255,0.18); border-radius: 3px; padding: 1px 7px;
  font-size: 11px; cursor: pointer; white-space: nowrap; }
.bc-ctl-settings:hover { background: #3a4049; }
</style>
