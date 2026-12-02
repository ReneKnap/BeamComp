// Hover help copy (ADR-0049): one entry per control that is not a knob (numeric knobs and switches carry their own
// text on their entry in knobs.js), shown by v-bc-tip after a deliberate hover. The markup carries only the key,
// through the editor's tip(key).
//
// STYLE (memory beamcomp-tooltip-copy-style): short everyday words; say what the control does and what changes if
// you touch it; then stop. No mechanism, and no sentence whose job is to justify a design decision. Every line is
// written from the code that implements it (this app, race/grideditor.lua, race/grid.lua). An entry may be a
// FUNCTION of live state where the useful answer depends on it; it is called when the help is shown.
import { defaultGridName } from './grids.js';

export const TIPS = {
    race: 'The race this grid is for.',
    newGrid: 'Start a fresh grid from the track default. Needs a race picked.',
    load: 'Show the grids saved on this map.',
    gridRow: 'Load this grid for editing.',
    gridDelete: 'Delete this saved grid.',
    direction: 'Which layout you edit: Forward or Reverse for a race in that direction, Drag for the heats of a '
        + 'drag race. Each is stored separately.',
    cameraToGrid: 'Move the camera above P1 of this grid. Not during a race.',

    breakpoint: 'The position where a new part of the grid begins. While you type, the plan shows it as a '
        + 'dashed line.',
    addBreakpoint: 'Split the grid at the position on the left, so everything from there back gets its '
        + 'own layout. A line on the ground and in the plan marks where the new part begins.',
    plan: 'The grid seen from above, P1 on the left. Drag to look along it, turn the mouse wheel to zoom, '
        + 'click a position to edit its part and put its number into Breakpoint at P.',
    removeSegment: 'Merge this part back into the one in front of it. The first part cannot be removed.',
    segmentChips: 'The parts this grid is split into, each labelled with the position it starts at. Click '
        + 'one to edit it with the settings below.',

    previewCount: 'Sets the recommended number of participants and determines how many cars the preview '
        + 'draws.',
    previewCountDrag: 'Sets how many cars run in one heat of a drag race. The preview draws that many.',
    heightOptions: 'Show the settings for how the cars meet the ground. You only need them where the ground '
        + 'is unusual: under a bridge, on a bank.',
    saveGrid: 'Show the name field, to store this grid for the race you are editing.',
    saveName: 'What to call this grid. A name with a space in it cannot be saved.',
    saveConfirm: 'Save the grid under this name, replacing any grid of that name on this race.',
    // Says which grid this race starts on TODAY, which is the one thing the button's own label cannot. All three
    // answers come off the saved-grid list the panel already holds.
    //
    // Keyed on `race`, the race the RUNNING SESSION belongs to (state.race), because that is what Make default
    // assigns to. Deliberately not the Race dropdown: re-picking it re-anchors which grids count as "this race's"
    // but does NOT move where the session saves or assigns. Reading the dropdown here would name the wrong race's
    // grid in exactly that case.
    makeDefault({ savedName, race, grids }) {
        if (!savedName || !race) {
            // The hint under the button already says to save or load first, so this branch says what the button
            // will do once there is something to point at.
            return 'Makes this race start on the grid you are editing.';
        }
        const current = defaultGridName(grids, race);
        if (current === savedName) {
            return `This race already starts on "${current}", so this changes nothing.`;
        }
        if (!current) {
            return 'This race has no grid of its own yet, so the game lines the cars up by itself. This makes '
                + `it start on "${savedName}".`;
        }
        return `This race starts on "${current}" today. This makes it start on "${savedName}" instead.`;
    },
    close: 'Close the editor and clear the preview. Unsaved changes are lost.',
};

// The help text for `key`, '' for an unknown key (v-bc-tip then shows nothing at all, a far better failure than an
// empty box on a control). A function entry gets `context` and is re-read on every hover, so it never goes stale.
export function tipText(key, context) {
    const entry = TIPS[key];
    const text = typeof entry === 'function' ? entry(context) : entry;
    return text || '';
}
