// The two assists and the pure helpers the controls window reads BeamNG's InputBindingsChanged payload with
// (ADR-0061). Ported verbatim from the Angular window (app.js); nothing here touches the engine.

import { asArray } from '../BeamCompShared/lists.js';

// THE TWO ASSISTS, AND THE ONE PLACE THE CROSSING LIVES IN THIS APP.
//
// BeamComp's REPAIR sits on the game's plain `recover_vehicle`, BeamComp's RECOVER on `recover_vehicle_alt`:
// ADR-0017 decision 3, implemented in the VE forwarder (lua/vehicle/extensions/beamcomp/init.lua on_recover_down)
// and crossed again in race/lock.lua and server/main.lua. PAIRING `recover` WITH `recover_vehicle` BECAUSE IT
// READS MORE SENSIBLY SHOWS EVERY PLAYER THE WRONG KEY. Do not "straighten" this table.
//
// `does` says what the assist does, in the same words the server's chat lines use, so the two surfaces cannot
// drift into two different answers about the same key.
export const ASSISTS = [
    { label: 'Repair', does: 'Repairs your car.', action: 'recover_vehicle' },
    { label: 'Recover', does: 'Back to the last checkpoint.', action: 'recover_vehicle_alt' },
];

// The track editor's three placement keys (ADR-0069): BeamMP keybinds GE registers through MPKeybindsGE (init.lua
// M.tracks.KEYS) and the track editor names under its buttons (BeamCompTrackEditor/keys.js TRACK_ACTIONS); the
// harness compares the three copies. Shown only to a race admin (GE's trackKeys) and only for an action the engine
// knows, so a game without BeamMP's keybinds shows no row it could not bind.
export const TRACK_KEYS = [
    { label: 'Track start', does: 'Sets the start at your car.', action: 'beamcompTrackStart' },
    { label: 'Track checkpoint', does: 'Sets a checkpoint at your car.', action: 'beamcompTrackCheckpoint' },
    { label: 'Track finish', does: 'Sets the finish at your car.', action: 'beamcompTrackFinish' },
];

// The props the chips hand the game's BngBinding. The window probes the component for exactly these before it
// draws with it, and the harness's touchpoint check makes sure the installed game still declares them.
export const BINDING_PROPS = ['device', 'deviceKey', 'showUnassigned'];

// A BeamNG input control as a person would write it: the engine stores bindings lower-cased and
// space-separated ('insert', 'ctrl insert'), which reads as a key once capitalised and joined with '+'. Only the
// fallback chip uses this; BngBinding formats the control itself. Same formatter as BeamCompSetup's keyLabel()
// and race/lock.lua key_label().
export function keyLabel(control) {
    if (typeof control !== 'string' || !control) {
        return '';
    }
    return control.trim().split(/\s+/).map(part => part.charAt(0).toUpperCase() + part.slice(1)).join('+');
}

// A (device, control) pair for the client log, VERBATIM: quoted, so a trailing space, a case difference or a
// modifier spelt another way ('lshift insert' vs 'shift insert') is visible instead of smoothed over the way
// the game's glyph rendering smooths it.
export function pairText(devname, control) {
    return `${JSON.stringify(String(devname))} ${JSON.stringify(String(control))}`;
}

// The devices of one payload (core/input/bindings.lua: one entry per connected device, each with
// contents.devicetype and contents.bindings = {{action, control, unused, active}, ...}).
function devicesOf(data) {
    return asArray(data && data.bindings);
}

function bindingsOf(device) {
    return asArray(((device || {}).contents || {}).bindings);
}

// One chip per (device, control) pair the action holds, ONE however often the pair is stored. Neither the
// controls store nor the game's settings page refuses a second identical entry, so a player can own a duplicate
// this window did not write; `copies` carries the real number, so the one x can take every entry away.
//
// The skip rule is race/lock.lua binding_for's, verbatim: `unused` marks a binding the engine disabled for the
// seated vehicle, `active === false` one that is switched off; showing either would name a key that does
// nothing. A hidden entry still COUNTS towards `copies`: the x has to leave the pair really gone. Unlike
// binding_for this keeps EVERY device: a chat line can carry one key, this window is where the others matter.
function chipsFor(devices, action) {
    const chips = [];
    const byPair = new Map();
    for (const device of devices) {
        for (const bind of bindingsOf(device)) {
            if (!bind || bind.action !== action || typeof bind.control !== 'string' || bind.control === '') {
                continue;
            }
            const pair = `${device.devname}\0${bind.control}`;
            let chip = byPair.get(pair);
            if (!chip) {
                // The devname ('keyboard0', 'xinput0'), not the devicetype: the controls store looks its image
                // pack up by devname and falls back to the type on its own, so it is the more precise of the two.
                chip = { device: device.devname, key: bind.control, label: keyLabel(bind.control), copies: 0 };
                byPair.set(pair, chip);
            }
            chip.copies++;
            if (bind.unused !== true && bind.active !== false && !chips.includes(chip)) {
                chips.push(chip);
            }
        }
    }
    return chips;
}

export function buildRows(data) {
    const devices = devicesOf(data);
    return ASSISTS.map(assist => ({ ...assist, controls: chipsFor(devices, assist.action) }));
}

// The track editor rows: every TRACK_KEYS action the payload's `actions` lists (core/input/bindings.lua notifyUI
// sends every active action, keyed by name), with its chips.
export function buildTrackRows(data) {
    const devices = devicesOf(data);
    const known = (data && data.actions) || {};
    return TRACK_KEYS.filter(entry => Object.prototype.hasOwnProperty.call(known, entry.action))
        .map(entry => ({ ...entry, controls: chipsFor(devices, entry.action) }));
}

// The tripwire for duplicates: every chip that stands for more than one stored entry, verbatim. Null when there
// is none. The window refuses to write one (alreadyBound), so a line here names a pair from elsewhere.
export function duplicateNote(rows) {
    const found = [];
    for (const row of rows) {
        for (const chip of row.controls) {
            if (chip.copies > 1) {
                found.push(`${row.action} ${pairText(chip.device, chip.key)} x${chip.copies}`);
            }
        }
    }
    return found.length ? `duplicate bindings, each shown once: ${found.join('; ')}` : null;
}

// Every control `action` holds on device `devname`, verbatim and in payload order. Hidden entries count:
// writing next to a hidden copy is still a duplicate, and the write log line names this list.
export function boundControls(data, devname, action) {
    const out = [];
    for (const device of devicesOf(data)) {
        if (!device || device.devname !== devname) {
            continue;
        }
        for (const bind of bindingsOf(device)) {
            if (bind && bind.action === action && typeof bind.control === 'string') {
                out.push(bind.control);
            }
        }
    }
    return out;
}

// Does `action` already hold exactly this (device, control) pair? The ONE case conflictsFor skips by design and
// the one neither the store nor the engine refuses on a write. Exact string compare, the engine's own notion of
// the same binding (core/input/bindings.lua bindingListToDict keys on control.."\0"..action).
export function alreadyBound(data, devname, control, action) {
    return boundControls(data, devname, action).includes(control);
}

// A readable name for an action: the payload carries a translation key in actions[name].title. A translator
// that is missing, throws, or does not know the key (it returns the key itself) leaves the raw action name:
// unlovely, but never a lie about which action is meant.
export function actionLabel(data, action, translate) {
    const meta = (data && data.actions && data.actions[action]) || null;
    const key = meta && meta.title;
    if (typeof key === 'string' && key !== '' && typeof translate === 'function') {
        try {
            const text = translate(key);
            if (typeof text === 'string' && text !== '' && text !== key) {
                return text;
            }
        } catch {
            // fall through to the raw name
        }
    }
    return action;
}

// Which OTHER actions the captured control already runs on that device, from the payload the window draws
// from. Reported, never resolved: taking somebody's other binding away because it was in the way is exactly the
// silent damage this window must not do.
export function conflictsFor(data, devname, control, action, translate) {
    const out = [];
    for (const device of devicesOf(data)) {
        if (!device || device.devname !== devname) {
            continue;
        }
        for (const bind of bindingsOf(device)) {
            if (!bind || bind.control !== control || bind.action === action || bind.unused === true) {
                continue;
            }
            out.push(actionLabel(data, bind.action, translate));
        }
    }
    return out;
}

// The entry to write, built from the payload's own bindingTemplate, as addNewBinding does with its copy. A
// template-shaped entry rather than the old one carried over: updateBinding REPLACES the entry wholesale, and
// the stored one carries engine-computed fields (`unused`, `active`, `player`) that do not belong on disk.
export function bindingEntry(data, devname, control, action) {
    const template = (data && data.bindingTemplate) || {};
    const entry = {};
    for (const key of Object.keys(template)) {
        entry[key] = template[key];
    }
    entry.devname = devname;
    entry.control = control;
    entry.action = action;
    return entry;
}
