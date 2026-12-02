// The fixed option lists of the setup panel's dropdowns, value and label. The lists built from GE pushes (races,
// cars, grids, configs, car lists) are built in panel.js.

// The three race modes (ADR-0013, ADR-0067). There is no 'auto' entry: the panel learns the track's own type and
// preselects the matching mode, marked '(recommended)'. A preselection, not a lock: every race offers all three.
export const MODE_OPTS = [{ v: 'sprint', label: 'sprint' }, { v: 'circuit', label: 'circuit' }, { v: 'drag', label: 'drag' }];

// What a dropdown head shows when the form holds a value no option carries. 'race' has never been picked yet; 'mode'
// is the deliberate unknown-track fallback, where the empty value still means what it has always meant on the wire:
// send no mode and let the client derive it at start.
export const HEAD_FALLBACK = { race: 'select…', mode: 'track default' };

export const STATIC_OPTS = {
    mode: MODE_OPTS,
    orderMode: [{ v: 'entry', label: 'entry' }, { v: 'random', label: 'random' },
        { v: 'last', label: 'last result' }, { v: 'pwr', label: 'power/weight' },
        { v: 'quali', label: 'qualifying' }],
    // The qualifying's own start order (ADR-0044 amendment), shown only for order=quali.
    qualiStart: [{ v: 'random', label: 'random' }, { v: 'last', label: 'last result' }],
    qualiPresets: [5, 8, 12, 15],
    // A drag race's seeding (ADR-0067), shown only in the Drag mode.
    seeding: [{ v: 'random', label: 'random' }, { v: 'quali', label: 'qualifying run' }],
    champPreset: [{ v: 'f1', label: 'F1 (25-18-15…)' }, { v: 'linear', label: 'linear (per starter)' },
        { v: 'quadratic', label: 'quadratic (64-32-16…)' }],
    champOrder: [{ v: 'reversed', label: 'reversed (handicap)' }, { v: 'normal', label: 'normal' },
        { v: 'quali', label: 'qualifying' }],
    // Tournament mode (ADR-0042): the two multi-race formats are mutually exclusive.
    tourMode: [{ v: 'off', label: 'off' }, { v: 'championship', label: 'Points Championship' },
        { v: 'classdrop', label: 'Class-Drop' }],
    // Class-drop per-round grid order: the car class is the handicap, so it defaults to random (no quali).
    tourOrder: [{ v: 'entry', label: 'entry' }, { v: 'random', label: 'random' },
        { v: 'last', label: 'last result' }, { v: 'pwr', label: 'power/weight' }],
    aiPreset: [{ v: '', label: 'default' }, { v: 'easy', label: 'easy' }, { v: 'medium', label: 'medium' },
        { v: 'hard', label: 'hard' }],
    aiRoute: [{ v: '', label: 'default' }, { v: 'snap', label: 'snap (road)' },
        { v: 'direct', label: 'direct (exact)' }],
};
