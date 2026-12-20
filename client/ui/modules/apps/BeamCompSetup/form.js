// The setup panel's form and the race request built from it: pure functions, no state, no engine calls. Ported
// statement by statement from the Angular app.js, so every payload keeps its keys, their order and therefore its
// bytes (ADR-0068): the session blob (store_setup_form), a preset (save_preset), the race request
// (start_race_from_ui) and every roll request GE answers.
//
// Three helpers stand in for the AngularJS functions the old panel leaned on, with their exact semantics:
// toJson (angular.toJson), formOver (angular.extend over a fresh form) and sameData (angular.equals).

import { asArray } from '../BeamCompShared/lists.js';

// One class-drop class row (ADR-0042): either a fixed car (kind 'car' + model[:config]) or a power cap (kind 'cap'
// + maxhp/maxpwr). Add class defaults to a cap row: a cap needs no car lookup, so growing a ladder by hand stays
// simplest there.
export function defaultClass() {
    return { kind: 'cap', car: '', config: '', maxhp: '', maxpwr: '' };
}

// A fixed-car class row (kind 'car'); same shape as defaultClass, used to build the curated default ladder.
export function carClass(model, config) {
    return { kind: 'car', car: model, config, maxhp: '', maxpwr: '' };
}

// Curated default class ladder for a fresh form (ADR-0037 defaults): three etk800 power steps ordered fast->slow.
// Class 1 is the quickest, winning the slowest is the tournament win (ADR-0042). The session restore overrides it
// once a tournament has been configured within the session.
function defaultTourClasses() {
    return [
        carClass('etk800', '846_340_A'),
        carClass('etk800', '844_250_A'),
        carClass('etk800', '844_150_A'),
    ];
}

// Curated panel defaults (ADR-0037): random start order, and (once AI is ticked) 4 hard AI on their file-preferred
// car and color (ADR-0048) that avoid each other. These differ from a bare /race (entry order, no AI car); the
// session restore overrides them after a race has been set up.
export function freshForm() {
    return {
        race: '', mode: '', laps: '', reverse: false, force: false, includeDeprecated: false,
        carModel: '', carConfig: '', maxhp: '', maxpwr: '', maxkg: '', minkg: '', restrictVehicles: false,
        // The NAME of a car list from the server's car list file (ADR-0066), '' for off. A name, not the list: the
        // server reads its file again at race start, so a preset survives an edit of the list.
        carList: '',
        // Composable player random-car axes (carModel='random'), both on by default and sent as explicit booleans,
        // so a saved preset round-trips the admin's choice.
        carRandomTrim: true, carNoBigCars: true,
        orderMode: 'random', orderRev: false, qualiStart: 'random', qualiMinutes: 5, grid: '',
        // A drag race's seeding (ADR-0067); read only in the Drag mode.
        seeding: 'random',
        // The jump-start penalty opens EMPTY: empty means "the server decides", and the gray placeholder names what
        // it decided (ADR-0059). A prefilled 15 used to override the server's own constant on every panel start.
        f1Start: false, jumpPenalty: '',
        recover: true, recoverSecs: '', repair: true, repairSecs: '',
        aiEnabled: false, aiCount: 4, aiPreset: 'hard', aiCar: '', aiRoute: '', aiAdvanced: false,
        aiAggr: '', aiSkill: '', aiRubber: '',
        // Named AI roster (ADR-0047): [{name, car, carLabel, color}]. Live: ticking AI fields it and the AI-car
        // settings re-roll its cars. Restored with the session form and saved in a preset verbatim, never re-rolled
        // and never spawned by the restore itself.
        aiRoster: [],
        // Composable random-AI axes (aiCar='random'), both on by default.
        aiRandomTrim: true, aiNoBigCars: true,
        // Whether the vehicle limit reaches the AI cars. On by default, and a preset saved before it lacks the key,
        // so the merge over this form reads it as on too.
        aiBindLimit: true,
        champPreset: 'f1', champOrder: 'reversed', champQualiMinutes: 5,
        tourMode: 'off', tourClasses: defaultTourClasses(), tourOrder: 'random',
        // The server format the Tournament section was last in line with (serverFormat's shape), or null for never,
        // which reads as off. It tells a pending edit from a server change (formats.js syncFromServer). Rides the
        // session blob, never a preset (PRESET_EXCLUDE_KEYS).
        tourBase: null,
    };
}

// The three driving switches of the Advanced block, and what each is while the form does not hold it (ADR-0036
// amendments 2026-12-06 and 2026-12-20). The form stores only a deviation, like trackRoute: an untouched panel, and a
// session blob or preset from before a switch, read as its default.
//
// Avoid cars is aiAvoidCars because the form's old aiAvoid cannot be trusted: it defaulted to false until 2026-06-26,
// so a stored false means "untouched" in an old blob and "unticked" in a newer one. Nothing reads aiAvoid any more; a
// stored one rides along unread like any other unknown key, and every old blob gets Avoid cars on.
export const AI_SWITCH_DEFAULTS = { aiRacing: true, aiOffroad: false, aiAvoidCars: true };

// Whether one of those switches is on in `form`. Anything but a boolean is the default.
export function isAiSwitchOn(form, field) {
    return typeof form[field] === 'boolean' ? form[field] : AI_SWITCH_DEFAULTS[field];
}

// A saved preset persists the whole form but tourBase (ADR-0037 amendments 2026-07-18 R2 and 2026-11-11): tourBase
// records what the SERVER ran when this form last lined up with it, which says nothing about a saved setup, and a
// preset carrying it could make its own tournament settings look like a server change the form follows.
export const PRESET_EXCLUDE_KEYS = ['tourBase'];

// A roster reduced to its persistable fields. Old blobs may carry Angular's ng-repeat tracking id ($$hashKey), and
// the per-AI editor sets a transient _open flag; neither belongs in stored or transported data, and a foreign
// tracking id riding back into a restored roster once broke its re-creation (bug preset-multirace-roster-not-created).
export function cleanRoster(roster) {
    return (roster || []).map(entry => ({
        name: entry.name,
        car: entry.car,
        carLabel: entry.carLabel,
        color: entry.color,
    }));
}

// The model key inside a car token (model[:config]): 'host' for the host sentinel, '' when unset.
export function modelOfCarToken(car) {
    if (!car) {
        return '';
    }
    return car === 'host' ? 'host' : String(car).split(':')[0];
}

// The car models of roster entries ([{car}]) and of class rows ([{car}]), as plain model keys for a config prefetch.
export function rosterModels(entries) {
    return (entries || []).map(entry => modelOfCarToken(entry && entry.car));
}

export function classModels(classes) {
    return (classes || []).map(cls => cls && cls.car);
}

// A numeric field value, or undefined when blank or not a number, so an optional number is left out of a payload
// (the server then applies its default) rather than sent as 0 or NaN.
export function num(value) {
    if (value === '' || value === null || value === undefined) {
        return undefined;
    }
    const number = Number(value);
    return isNaN(number) ? undefined : number;
}

// A race request GE hands back as the JSON string this panel once sent, as an object, or null for anything else.
// Null is "not known", and the stale-grid note claims nothing it does not know.
export function parseRequest(json) {
    if (typeof json !== 'string' || !json) {
        return null;
    }
    try {
        const parsed = JSON.parse(json);
        return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
        return null;
    }
}

// The gray placeholder of an optional number field: "<value> (default)", or `fallback` while GE has not said which
// value applies. The panel never invents a default it was not told.
export function defaultHint(value, fallback) {
    const number = num(value);
    return number === undefined ? fallback : `${number} (default)`;
}

// The name of `raceId`'s default grid in a {name, race, isDefault} list, or '' when it has none. The server holds the
// one-default-per-race invariant (grid_store.ensure_default), so at most one matches.
export function defaultGridName(grids, raceId) {
    const found = (grids || []).find(grid => grid && grid.race === raceId && grid.isDefault);
    return found ? found.name : '';
}

// The form's set vehicle caps (hp, hp per kg, weight range), blanks left out. Shared by the race payload and the
// roster policy, so the two can never relay different caps.
function capsOf(form) {
    const caps = {};
    if (num(form.maxhp) !== undefined) {
        caps.maxhp = num(form.maxhp);
    }
    if (num(form.maxpwr) !== undefined) {
        caps.maxpwr = num(form.maxpwr);
    }
    if (num(form.maxkg) !== undefined) {
        caps.maxkg = num(form.maxkg);
    }
    if (num(form.minkg) !== undefined) {
        caps.minkg = num(form.minkg);
    }
    return caps;
}

// The car list a form names, as the {name, mode, cars} the server sent (ADR-0066), or undefined when the name is not
// among `carLists` (unknown lists, an older server, a name the file no longer has).
function carListContent(form, carLists) {
    const name = form.carList;
    if (!name) {
        return undefined;
    }
    return asArray(carLists).find(list => list && list.name === name);
}

function playerCarToken(form) {
    return form.carConfig ? `${form.carModel}:${form.carConfig}` : form.carModel;
}

// The player vehicle-policy slice the GE roster roll expects (ADR-0047): mirrors buildOverrides' car and caps relay,
// so a rolled roster car obeys exactly what the race would send (a fixed car wins and drops the caps; car=random
// composes them; the restriction toggle gates the caps). The car list goes as its CONTENT, the one place it does: GE
// rolls and previews the AI lineup with it, and only the panel holds the lists the server sent.
export function buildRosterPolicy(form, carLists) {
    const policy = {};
    const isRestricted = form.restrictVehicles && (!form.carModel || form.carModel === 'random');
    if (form.carModel === 'random') {
        policy.car = 'random';
        policy.randomTrim = !!form.carRandomTrim;
        policy.noBigCars = !!form.carNoBigCars;
    } else if (form.carModel) {
        policy.car = playerCarToken(form);
    }
    if (isRestricted) {
        Object.assign(policy, capsOf(form));
        const list = carListContent(form, carLists);
        if (list) {
            policy.carList = list;
        }
    }
    return policy;
}

// The AI block of the race request (ADR-0047): the roster length IS the AI count, and each entry's pre-picked
// {name, car, color} rides opaquely to the server. Nothing while AI is off or the lineup is empty.
function aiOverrides(form) {
    const roster = form.aiRoster || [];
    if (!form.aiEnabled || !roster.length) {
        return undefined;
    }
    const ai = { count: roster.length, explicit: true };
    ai.roster = roster.map(entry => ({ name: entry.name, car: entry.car, color: entry.color }));
    if (form.aiPreset) {
        ai.preset = form.aiPreset;
    }
    if (form.aiCar) {
        ai.car = form.aiCar;
    }
    ai.randomTrim = !!form.aiRandomTrim;
    ai.noBigCars = !!form.aiNoBigCars;
    ai.bindLimit = !!form.aiBindLimit;
    const params = {};
    if (num(form.aiAggr) !== undefined) {
        params.aggr = num(form.aiAggr);
    }
    if (num(form.aiSkill) !== undefined) {
        params.skill = num(form.aiSkill);
    }
    if (num(form.aiRubber) !== undefined) {
        params.rubber = num(form.aiRubber);
    }
    // Avoid cars is always sent, true included: that keeps the default request what it always was, and an absent
    // value would be the preset's, which is on in every preset (bug setup-avoid-cars-box-cannot-turn-off).
    params.avoid = isAiSwitchOn(form, 'aiAvoidCars');
    // Racing mode and Off-road style are sent only off their default: the owner's resolver reads an absent one as it.
    if (!isAiSwitchOn(form, 'aiRacing')) {
        params.racing = false;
    }
    if (isAiSwitchOn(form, 'aiOffroad')) {
        params.offroad = true;
    }
    if (form.aiRoute) {
        params.route = form.aiRoute;
    }
    if (Object.keys(params).length) {
        ai.params = params;
    }
    return ai;
}

// The overrides in the exact shape parse_race_args produces server-side (ADR-0037), so the structured start joins the
// same path as a typed /race. Omitted means auto or off, as in the parser.
export function buildOverrides(form) {
    const overrides = {
        force: !!form.force,
        all: !!form.includeDeprecated,
        assists: {
            recoverEnabled: !!form.recover,
            repairEnabled: !!form.repair,
        },
        order: { mode: form.orderMode, rev: !!form.orderRev },
    };
    // The qualifying's own start order and length (ADR-0041, ADR-0044 amendment), only for order=quali.
    if (form.orderMode === 'quali') {
        overrides.order.qualiStart = form.qualiStart;
    }
    if (form.orderMode === 'quali' && num(form.qualiMinutes) !== undefined) {
        overrides.qualiMinutes = num(form.qualiMinutes);
    }
    if (form.mode) {
        overrides.mode = form.mode;
    }
    if (num(form.laps) !== undefined) {
        overrides.laps = num(form.laps);
    }
    if (form.reverse) {
        overrides.direction = 'reverse';
    }
    if (form.grid) {
        overrides.grid = form.grid;
    }
    // F1 light start (ADR-0043): the jump-start penalty only when the field names one.
    if (form.f1Start) {
        overrides.startMode = 'f1';
        if (num(form.jumpPenalty) !== undefined) {
            overrides.jumpPenaltySeconds = num(form.jumpPenalty);
        }
    }
    if (form.recover && num(form.recoverSecs) !== undefined) {
        overrides.assists.recoverHoldSeconds = num(form.recoverSecs);
    }
    if (form.repair && num(form.repairSecs) !== undefined) {
        overrides.assists.repairHoldSeconds = num(form.repairSecs);
    }
    // Vehicle policy (ADR-0032/0037): a FIXED car wins and drops the caps; car=random composes with them. The
    // restriction toggle gates the caps and the car list (ADR-0066, by NAME), so a stale value in a hidden field
    // sends nothing.
    if (form.carModel === 'random') {
        overrides.car = 'random';
        if (form.restrictVehicles) {
            Object.assign(overrides, capsOf(form));
        }
        if (form.restrictVehicles && form.carList) {
            overrides.carList = form.carList;
        }
        overrides.randomTrim = !!form.carRandomTrim;
        overrides.noBigCars = !!form.carNoBigCars;
    } else if (form.carModel) {
        overrides.car = playerCarToken(form);
    } else if (form.restrictVehicles) {
        Object.assign(overrides, capsOf(form));
        if (form.carList) {
            overrides.carList = form.carList;
        }
    }
    const ai = aiOverrides(form);
    if (ai) {
        overrides.ai = ai;
    }
    return overrides;
}

// The class rows as the opaque server specs (ADR-0042): a fixed car becomes {car} (model:config with a config), a
// cap {maxhp} or {maxpwr}. An empty row becomes {}.
export function buildTourClasses(form) {
    return (form.tourClasses || []).map(cls => {
        if (cls.kind === 'cap') {
            if (num(cls.maxhp) !== undefined) {
                return { maxhp: num(cls.maxhp) };
            }
            if (num(cls.maxpwr) !== undefined) {
                return { maxpwr: num(cls.maxpwr) };
            }
            return {};
        }
        if (cls.car) {
            return { car: cls.config ? `${cls.car}:${cls.config}` : cls.car };
        }
        return {};
    });
}

// The Tournament section as the race request carries it (ADR-0037 amendment 2026-11-11), in the shape the server's
// tour.sanitize_format reads. Empty class rows are left out: the server drops them anyway, and keeping them would make
// a blank row look like a change of the class list.
export function buildFormat(form) {
    if (form.tourMode === 'championship') {
        return {
            mode: 'championship', preset: form.champPreset, order: form.champOrder,
            qualiMinutes: num(form.champQualiMinutes),
        };
    }
    if (form.tourMode === 'classdrop') {
        const classes = buildTourClasses(form).filter(spec => Object.keys(spec).length > 0);
        return { mode: 'classdrop', classes, order: form.tourOrder };
    }
    return { mode: 'off' };
}

// One class of the tournament broadcast as a request spec ({car} / {maxhp} / {maxpwr}).
export function classSpecOf(cls) {
    if (cls && cls.car) {
        return { car: cls.car };
    }
    if (cls && num(cls.maxhp) !== undefined) {
        return { maxhp: num(cls.maxhp) };
    }
    if (cls && num(cls.maxpwr) !== undefined) {
        return { maxpwr: num(cls.maxpwr) };
    }
    return {};
}

// A request class spec as a form row, the opposite of buildTourClasses.
export function classRowOf(spec) {
    if (spec.car) {
        const car = String(spec.car);
        const colon = car.indexOf(':');
        return colon === -1 ? carClass(car, '') : carClass(car.slice(0, colon), car.slice(colon + 1));
    }
    const row = defaultClass();
    if (spec.maxhp !== undefined) {
        row.maxhp = spec.maxhp;
    } else if (spec.maxpwr !== undefined) {
        row.maxpwr = spec.maxpwr;
    }
    return row;
}

// angular.toJson: JSON.stringify without any key that starts with '$$', at any depth. Old blobs may still carry
// Angular's $$hashKey tracking ids (memory angular-hashkey-pollutes-persisted-blobs).
export function toJson(value) {
    if (value === undefined) {
        return undefined;
    }
    return JSON.stringify(value, (key, item) => (key.startsWith('$$') ? undefined : item));
}

// angular.extend(freshForm(), stored): the stored keys over the defaults, so a field an older blob lacks keeps its
// default. Like angular.extend, the result carries no top-level $$hashKey of its own.
export function formOver(stored) {
    const form = freshForm();
    if (stored !== null && (typeof stored === 'object' || typeof stored === 'function')) {
        Object.assign(form, stored);
    }
    delete form.$$hashKey;
    return form;
}

function isDate(value) {
    return Object.prototype.toString.call(value) === '[object Date]';
}

function isRegExp(value) {
    return Object.prototype.toString.call(value) === '[object RegExp]';
}

function sameArrays(first, second) {
    if (!Array.isArray(second) || first.length !== second.length) {
        return false;
    }
    for (let index = 0; index < first.length; index++) {
        if (!sameData(first[index], second[index])) {
            return false;
        }
    }
    return true;
}

function sameObjects(first, second) {
    if (Array.isArray(second) || isDate(second) || isRegExp(second)) {
        return false;
    }
    const compared = new Set();
    for (const key in first) {
        if (key.charAt(0) === '$' || typeof first[key] === 'function') {
            continue;
        }
        if (!sameData(first[key], second[key])) {
            return false;
        }
        compared.add(key);
    }
    for (const key in second) {
        const isExtra = !compared.has(key) && key.charAt(0) !== '$';
        if (isExtra && second[key] !== undefined && typeof second[key] !== 'function') {
            return false;
        }
    }
    return true;
}

// angular.equals, the structural compare the stale-grid note and the Tournament sync were written against: key order
// does not matter, a missing key equals an undefined one, keys starting with '$' and function values are ignored,
// NaN equals NaN, null equals only null. The panel compares plain JSON data, never a scope or a window, so those two
// special cases of the original are left out.
export function sameData(first, second) {
    if (first === second) {
        return true;
    }
    if (first === null || second === null) {
        return false;
    }
    if (first !== first && second !== second) {
        return true;
    }
    if (typeof first !== 'object' || typeof second !== 'object') {
        return false;
    }
    if (Array.isArray(first)) {
        return sameArrays(first, second);
    }
    if (isDate(first)) {
        return isDate(second) && sameData(first.getTime(), second.getTime());
    }
    if (isRegExp(first)) {
        return isRegExp(second) && first.toString() === second.toString();
    }
    return sameObjects(first, second);
}
