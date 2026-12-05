// The three placement keys of the track editor (ADR-0069) and the pure reading of which keyboard key each sits on.
//
// The action names are BeamMP keybinds GE registers (init.lua M.tracks.KEYS, through MPKeybindsGE) and the controls
// window lists (BeamCompControls/bindings.js TRACK_KEYS): three hand-mirrored copies, which the harness compares.
import { asArray } from '../BeamCompShared/lists.js';

export const TRACK_ACTIONS = [
    { what: 'start', action: 'beamcompTrackStart' },
    { what: 'checkpoint', action: 'beamcompTrackCheckpoint' },
    { what: 'finish', action: 'beamcompTrackFinish' },
];

// A BeamNG control as a person writes it ('ctrl k' -> 'Ctrl+K'). The same formatter as BeamCompControls' keyLabel.
function keyLabel(control) {
    if (typeof control !== 'string' || !control) {
        return '';
    }
    return control.trim().split(/\s+/).map(part => part.charAt(0).toUpperCase() + part.slice(1)).join('+');
}

// The keyboard key of each placement action in an InputBindingsChanged payload, '' when it has none: what -> label.
// A binding the engine marks unused or inactive does nothing, so it is not named (race/lock.lua binding_for's rule).
export function keyboardKeys(data) {
    const keys = {};
    for (const { what, action } of TRACK_ACTIONS) {
        keys[what] = '';
        for (const device of asArray(data && data.bindings)) {
            const contents = (device && device.contents) || {};
            if (contents.devicetype !== 'keyboard') {
                continue;
            }
            const bound = asArray(contents.bindings).find(bind => bind && bind.action === action
                && bind.unused !== true && bind.active !== false && typeof bind.control === 'string');
            if (bound && !keys[what]) {
                keys[what] = keyLabel(bound.control);
            }
        }
    }
    return keys;
}
