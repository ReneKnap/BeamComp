// The three placement keys of the track editor (ADR-0069) and the pure reading of which keyboard key each sits on, and
// the mouse mode's fixed keys (ADR-0070).
//
// The action names are BeamMP keybinds GE registers (init.lua M.tracks.KEYS, through MPKeybindsGE) and the controls
// window lists (BeamCompControls/bindings.js TRACK_KEYS): three hand-mirrored copies, which the harness compares.
import { asArray } from '../BeamCompShared/lists.js';

export const TRACK_ACTIONS = [
    { what: 'start', action: 'beamcompTrackStart' },
    { what: 'checkpoint', action: 'beamcompTrackCheckpoint' },
    { what: 'finish', action: 'beamcompTrackFinish' },
];

// The mouse mode's fixed keys (ADR-0070): actions of BeamComp's own action map BeamCompTrackMouse, bound by default in
// the input maps the mod ships (client/settings/inputmaps/*_beamcomp_trackmouse.json), acting only while the mode is
// on and offered for rebinding nowhere in BeamComp. The harness compares these controls with the shipped input maps
// and `what` with GE's handlers. `does` is what the key line says each one does.
export const MOUSE_CLICK = { what: 'click', action: 'beamcompTrackMouseClick', control: 'button0' };
export const MOUSE_KEYS = [
    { what: 'delete', action: 'beamcompTrackMouseDelete', control: 'delete', does: 'deletes the selected gate' },
    { what: 'undo', action: 'beamcompTrackMouseUndo', control: 'ctrl z', does: 'undoes' },
    { what: 'crosshair', action: 'beamcompTrackMouseCrosshair', control: 'enter', does: 'places at the crosshair' },
];

// A BeamNG control as a person writes it ('ctrl k' -> 'Ctrl+K'). The same formatter as BeamCompControls' keyLabel.
function keyLabel(control) {
    if (typeof control !== 'string' || !control) {
        return '';
    }
    return control.trim().split(/\s+/).map(part => part.charAt(0).toUpperCase() + part.slice(1)).join('+');
}

// The mouse mode's key line: "Keys: Delete deletes the selected gate, Ctrl+Z undoes, Enter places at the crosshair."
export function mouseKeysLine() {
    return `Keys: ${MOUSE_KEYS.map(key => `${keyLabel(key.control)} ${key.does}`).join(', ')}.`;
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
