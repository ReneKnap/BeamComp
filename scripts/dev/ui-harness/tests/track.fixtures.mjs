// Payloads of the track editor's three hooks, shaped like GE's pushes (init.lua M.tracks.push_state / push_list) and the
// engine's InputBindingsChanged (core/input/bindings.lua notifyUI).

export const APP = 'BeamCompTrackEditor';

// A session as race/trackeditor.lua summary() pushes it: a circuit with its start and two checkpoints, CP 1 selected,
// unsaved. `course` and `problems` are lists, `knobs` the selected gate's five values.
export function trackState(overrides = {}) {
    return {
        active: true,
        open: true,
        name: 'Loop',
        savedName: null,
        kind: 'circuit',
        laps: 3,
        aiRoute: 'road',
        width: 12,
        recording: true,
        linePoints: 14,
        hasLine: true,
        course: [
            { label: 'Start', kind: 'start', width: 12 },
            { label: 'CP 1', kind: 'gate', width: 12 },
            { label: 'CP 2', kind: 'gate', width: 14 },
        ],
        selected: 2,
        knobs: { along: 1.5, across: -0.25, height: 0, turn: 10, width: 12 },
        dirty: true,
        problems: [],
        keys: true,
        result: null,
        ...overrides,
    };
}

// The parts half of a session as race/parteditor.lua summary() pushes it, with the mouse mode editing parts: a race
// barrier chosen, nothing selected.
export const BARRIER = '/art/shapes/race/s_concrete_race_barrier.dae';
export function partsState(parts = {}, overrides = {}) {
    return trackState({
        mouse: true,
        mouseKeys: true,
        parts: {
            what: 'parts', form: 'single', file: BARRIER, name: 's_concrete_race_barrier', count: 1, pieces: 7,
            maxPieces: 697, fill: 0.01, nearlyFull: false, map: 'west_coast_usa', ...parts,
        },
        ...overrides,
    });
}

// The shapes of a map as race/partlist.lua lists them: the race parts first, then the others by category.
export function partList(overrides = {}) {
    const numbered = Array.from({ length: 230 }, (_, i) => `/art/shapes/objects/crate_${String(i + 1).padStart(3, '0')}.dae`);
    return {
        map: 'west_coast_usa',
        categories: [
            { name: 'Race', files: [BARRIER, '/art/shapes/race/cone.dae'] },
            { name: 'Map: Buildings', files: ['/levels/west_coast_usa/art/shapes/buildings/barrier_wall.dae'] },
            { name: 'Objects', files: numbered },
        ],
        count: 233,
        ...overrides,
    };
}

// The editor open with no session (the new-track form).
export function idleState(overrides = {}) {
    return trackState({
        active: false, name: '', recording: false, linePoints: 0, hasLine: false, course: [],
        selected: null, knobs: undefined, dirty: false, ...overrides,
    });
}

// The map's saved tracks as BeamCompTrackList carries them.
export function trackList(names = ['Hill', 'Loop'], known = true) {
    return {
        tracks: names.map(name => ({ name, detail: `custom · circuit · 3 laps · 4 cp · 1.${name.length} km/lap` })),
        known,
    };
}

// Two devices: the keyboard holds the placement key on L (switched off by the engine) and on K; the pad holds it too,
// which the line under the button does not name (keyboard keys only).
export const BINDINGS = {
    bindings: [
        {
            devname: 'keyboard0',
            contents: {
                devicetype: 'keyboard',
                bindings: [
                    { action: 'beamcompTrackPlace', control: 'l', unused: true },
                    { action: 'beamcompTrackPlace', control: 'k' },
                    { action: 'recover_vehicle', control: 'insert' },
                ],
            },
        },
        {
            devname: 'xinput0',
            contents: { devicetype: 'xinput', bindings: [{ action: 'beamcompTrackPlace', control: 'btn_a' }] },
        },
    ],
    actions: { beamcompTrackPlace: {}, recover_vehicle: {} },
};
