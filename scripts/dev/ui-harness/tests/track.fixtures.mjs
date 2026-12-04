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
        hasStart: true,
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

// The editor open with no session (the new-track form).
export function idleState(overrides = {}) {
    return trackState({
        active: false, name: '', recording: false, linePoints: 0, hasLine: false, hasStart: false, course: [],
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

// Two devices: the keyboard holds start on Ctrl+K, checkpoint on K and finish on L (switched off by the engine); the pad
// holds checkpoint too, which the line under the buttons does not name (keyboard keys only).
export const BINDINGS = {
    bindings: [
        {
            devname: 'keyboard0',
            contents: {
                devicetype: 'keyboard',
                bindings: [
                    { action: 'beamcompTrackStart', control: 'ctrl k' },
                    { action: 'beamcompTrackCheckpoint', control: 'k' },
                    { action: 'beamcompTrackFinish', control: 'l', unused: true },
                    { action: 'recover_vehicle', control: 'insert' },
                ],
            },
        },
        {
            devname: 'xinput0',
            contents: { devicetype: 'xinput', bindings: [{ action: 'beamcompTrackCheckpoint', control: 'btn_a' }] },
        },
    ],
    actions: { beamcompTrackStart: {}, beamcompTrackCheckpoint: {}, beamcompTrackFinish: {}, recover_vehicle: {} },
};
