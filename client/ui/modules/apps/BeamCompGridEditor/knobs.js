// The grid editor's knobs and the numbers they move (ADR-0023): the knob tables with their labels and hover help,
// the clamps a held stepper applies locally, the panel's two slot number spaces, and how a typed field becomes a
// number.

// The upper bound of the two width pins (rows/columns), hand-mirrored from grid.MAX_AXIS_PIN in race/grid.lua (and
// again in server/main.lua's grid_fit) the way PREVIEW_MIN / PREVIEW_MAX mirror their GE constants: the panel has
// no push channel for a GE constant, so keep the copies in step by hand. Deliberately its OWN constant even where it
// holds the same number as PREVIEW_MAX: that one is how many cars the preview draws, this one is how wide a grid may
// be authored, and one shared constant would chain the two together the next time either moves.
export const AXIS_PIN_MAX = 32;

// The NUMERIC tunable knobs (ADR-0023) in display order, split into the two sections that render them. Each
// continuous knob has a fine (0.05) and a coarse (1.0) stepper pair; integer knobs (rows/columns) step by 1 only.
// rows and columns are mutually exclusive width pins: pinning one drops the other (GE clears it), which then shows
// blank ("auto") and is derived from the field at spawn. Both carry `auto: true` so whichever is unpinned reads
// "auto". The boolean params are in neither list: they render as their own On/Off toggles (BOOL_KNOBS).
//
// `min` and `max` mirror the Lua constraints of the same name in race/grideditor.lua's own KNOBS table, because a
// held stepper clamps locally (clampKnob) instead of letting GE clamp and echo back. `tip` is the knob's hover
// help (ADR-0049): a knob and its explanation belong together, and the row then renders ONE text.
export const LAYOUT_KNOBS = [
    // `label` is display text and may be reworded, but only within the label column's fixed width:
    // `.bc-row.bc-knob > span` in GridEditor.vue pins it to min(30%, 126px), which is about 21 characters at the
    // panel's 13px, and a longer label wraps the row to two lines. 18 is the longest that ships.
    //
    // The UNIT is deliberately not in the label. Spelling it out ("Behind start line in meters") ran 27 characters
    // and wrapped every row; the cryptic "(m)" was what prompted the rewording in the first place. So each tip names
    // its unit instead, and the label stays a plain name.
    //
    // `key` is the PERSISTENCE CONTRACT and may not be reworded. race/grid.lua resolved_params reads
    // params.offsetForward / offsetLateral / headingDeg / rowGap / colGap / rows / columns off every stored grid, and
    // server/main.lua's grid_fit mirrors some again: rename one and every saved grid silently loads with defaults.
    //
    // 'Offset forward' was renamed because it said the opposite of what it does: a HIGHER value moves the field
    // further BACK (DEFAULT_OFFSET_FORWARD is "metres the whole grid trails behind the line").
    { key: 'offsetForward', label: 'Behind start line',
        tip: 'How far behind the start line the field sits, in meters.' },
    { key: 'offsetLateral', label: 'Shift sideways',
        tip: 'Plus moves the field to the right, minus to the left, in meters.' },
    // 'Heading' read as a compass bearing; the value is a rotation ADDED to the start line's own heading.
    { key: 'headingDeg', label: 'Rotate grid',
        tip: 'Turns the grid, and the cars turn with it, in degrees. Use it when the cars do not point along '
            + 'the road.' },
    { key: 'rowGap', label: 'Row gap', min: 0,
        tip: 'Distance from one row of cars to the next, in meters.' },
    { key: 'colGap', label: 'Column gap', min: 0,
        tip: 'Distance between two cars standing side by side, in meters.' },
    { key: 'rows', label: 'Number of rows', integer: true, auto: true, min: 1, max: AXIS_PIN_MAX,
        tip: 'Fix how many rows there are and let the width follow the number of cars.' },
    { key: 'columns', label: 'Number of columns', integer: true, auto: true, min: 1, max: AXIS_PIN_MAX,
        tip: 'Fix how many cars stand side by side and let the rows follow the number of cars.' },
];

// The height section (ADR-0023 amendment 2026-09-01), revealed on demand: two knobs that only matter where the
// ground is awkward. Each car is dropped onto the ground from the height the car in FRONT of it landed on, so both
// describe that one drop: castHeight moves where the search starts, offsetHeight where the car ends up. Both labels
// use the section's own vocabulary ("the drop", taught by the hint above the rows). `key` unchanged, as above:
// race/grid.lua reads params.castHeight / params.offsetHeight.
export const HEIGHT_KNOBS = [
    { key: 'castHeight', label: 'Drop starts higher',
        tip: 'Begins the drop this much higher up, in meters. Raise it where the cars sit far below their real '
            + 'ground, a bank or a ramp the drop cannot reach.' },
    { key: 'offsetHeight', label: 'Lift above ground',
        tip: 'Applied after the drop, in meters, so +1 leaves the cars hovering a meter up. Use a little where '
            + 'cars sink into the terrain.' },
];

// Every numeric knob, for the helpers that do not care which section a knob renders in (the edit-field sync and the
// hold accumulator). One list so a knob can never be tuned but not synced.
export const KNOBS = [...LAYOUT_KNOBS, ...HEIGHT_KNOBS];

// Every edit field the state push writes: the knobs, the preview count and the breakpoint field.
export const EDIT_FIELDS = [...KNOBS.map(knob => knob.key), 'previewCount', 'breakpointDisplay'];

// The switch params, rendered as an Off/On pair each. They are named after what they SWITCH ON, so nothing between
// this panel and the stored value has to invert anything: "Disable downcast: On" stores noDowncast = true.
// `section` picks the block that renders the row.
export const BOOL_KNOBS = [
    { key: 'mirror', label: 'Mirror', section: 'layout',
        tip: 'Flip the grid to the other side of the road, so the front car swaps between left and right.' },
    // The label may not be reworded (it is named after what it switches ON), so this tip is the only place
    // "downcast" can be put into the player's words: a translation, not a repeat.
    { key: 'noDowncast', label: 'Disable downcast', section: 'height',
        tip: 'Switched on, the cars here are not dropped onto the ground at all: they keep the height of the car '
            + 'in front, plus the lift.' },
    { key: 'noSlope', label: 'Disable slope', section: 'height',
        tip: 'Keeps the cars in this part level instead of leaning them with the ground.' },
];

// The switch rows of one section, in declaration order.
export function boolKnobsOf(section) {
    return BOOL_KNOBS.filter(knob => knob.section === section);
}

// The preview count's bounds, mirroring grideditor.set_preview_count.
export const PREVIEW_MIN = 1;
export const PREVIEW_MAX = 32;

// A field value as a number, or undefined when it cannot be read as one. A number field's model is null when the
// field is empty and undefined when the browser or a min/max check refuses the text ("-", or 40 against max 32),
// and the input's own text is "" whenever the browser cannot read it. All of these mean "nothing to apply".
export function readNumber(value) {
    if (value === '' || value === null || value === undefined) {
        return undefined;
    }
    const number = Number(value);
    return Number.isFinite(number) ? number : undefined;
}

// Clamp one accumulator tick exactly the way grideditor.set would clamp the same value (its KNOBS table plus M.set):
// integer knobs floor, `min` and `max` mirror the Lua constraints of the same name, and continuous knobs round to 2
// decimals so 0.05 steps do not accumulate float noise at 25 steps/s. This has to run PER TICK on the accumulator,
// or holding `-` on a gap runs it to -40 and then takes 40 steps to come back to where the field actually stops.
//
// Only rows and columns carry a `max`. Offsets, gaps and heading are unbounded above on purpose and on both sides,
// so a knob with no `max` has to stay unbounded here too rather than pick a bound up.
export function clampKnob(knob, value) {
    let next = knob.integer ? Math.floor(value) : Math.round(value * 100) / 100;
    if (knob.min !== undefined && next < knob.min) {
        next = knob.min;
    }
    if (knob.max !== undefined && next > knob.max) {
        next = knob.max;
    }
    return next;
}

// The preview count's clamp, mirroring grideditor.set_preview_count: floor, then [PREVIEW_MIN, PREVIEW_MAX]. One
// function for the held stepper and the typed field, so a 40 typed and confirmed lands exactly where holding +
// would have parked.
export function clampPreview(value) {
    return Math.max(PREVIEW_MIN, Math.min(PREVIEW_MAX, Math.floor(value)));
}

// ---- The panel's two slot NUMBER SPACES (ADR-0023 amendment 2026-08-01) -----------------------------------------
//
// GE, the stored params, the wire and the spawn maths are 0-based end to end: SLOT 0 is the front of the grid, and
// grideditor.lua / grid.lua / start.lua / beamcomp.grids.json never see anything else. Everything the ADMIN reads is
// 1-based, so the front slot is labelled "P1", matching every other P in this mod.
//
// These two functions are the ONLY conversion in the panel. No other site does its own + 1 / - 1, and nothing in
// display space is ever handed to GE: the one function that talks to GE about a slot (selectSegment) stays in GE
// space, and the typed field gets its own entry point that converts exactly once (selectTypedSegment).
//
// Both are plain arithmetic with no guards of their own: the caller decides what an unusable value means. An EMPTY
// number field's model is `null`, and displayToSlot(null) is a perfectly finite -1, so whoever converts a field
// value has to rule that out FIRST.
export function slotToDisplay(slot) {
    return Number(slot) + 1;
}

export function displayToSlot(display) {
    return Number(display) - 1;
}

// The breakpoint field's floor: the label of slot 0, the base segment, expressed through the conversion.
export const SLOT_DISPLAY_MIN = slotToDisplay(0);

// A slot's label as the admin reads it, and the panel's only formatter for one: the hint, the breakpoint chips and
// the plan's dots all render a GE slot through this, so they cannot drift apart or away from the preview pillars
// (init.lua's draw_editor_grid writes the same label).
export function slotLabel(slot) {
    return `P${slotToDisplay(slot)}`;
}

// ---- A typed field as a model value ------------------------------------------------------------------------------
//
// The typing rules (ADR-0023 amendment 2026-10-15) were written against what AngularJS 1.5.8's ng-model handed over,
// and they depend on it: a number field's model is null when empty, undefined when the browser reports bad input or
// the text is not a number, and undefined again when a min / max attribute refuses it (40 in the preview count, 0 in
// Breakpoint at P). Only then does "a refused number is not a number he asked for" hold. A text field's model is its
// text trimmed. These are Angular's numberInputType parsers and validators and baseInputType's trim, as they were.
const NUMBER_TEXT = /^\s*(-|\+)?(\d+|(\d*(\.\d*)))([eE][+-]?\d+)?\s*$/;

function isEmptyModel(value) {
    return value === undefined || value === '' || value === null || Number.isNaN(value);
}

export function parseNumberModel(text, { isBadInput = false, min, max } = {}) {
    if (isBadInput) {
        return undefined;
    }
    if (isEmptyModel(text)) {
        return null;
    }
    if (!NUMBER_TEXT.test(text)) {
        return undefined;
    }
    const number = parseFloat(text);
    if (min !== undefined && number < min) {
        return undefined;
    }
    if (max !== undefined && number > max) {
        return undefined;
    }
    return number;
}

// How a model value is shown in its field: empty for an empty model, else its text.
export function formatModel(value) {
    return isEmptyModel(value) ? '' : String(value);
}
