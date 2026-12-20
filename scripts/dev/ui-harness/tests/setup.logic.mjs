// Checks of the setup panel's pure modules (form.js, options.js, helpText.js) against the Angular original they were
// ported from: every request builder byte for byte on a vector set, the copy word for word, and the three AngularJS
// helpers the panel leaned on (angular.equals, angular.toJson, angular.extend) against the game's own AngularJS.
// Plain functions taking a vfs, so the mutation suite can run them against changed copies.
//
// The Angular functions are evaluated straight out of BeamCompSetup/app.js (working tree, else git at the parity
// ref): the directive factory's file-level helpers, plus the few pure functions that live inside its link function.

import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createVfs } from '../lib/vfs.mjs';
import { createWorld } from '../lib/world.mjs';
import { loadUiModule } from '../lib/vue.mjs';
import { angularOriginal } from '../lib/angular.mjs';
import { readGameFile } from '../lib/game.mjs';
import { RETIRED_FORM_KEYS } from './setup.scenarios.mjs';

const APP = '/ui/modules/apps/BeamCompSetup';
const LINK_FUNCTIONS = ['buildFormat', 'classSpecOf', 'classRowOf', 'buildTourClasses'];
const FACTORY_EXPORTS = [
    'buildOverrides', 'buildRosterPolicy', 'freshForm', 'cleanRoster', 'modelOfCarToken', 'rosterModels',
    'classModels', 'num', 'parseRequest', 'defaultHint', 'defaultGridName', 'keyLabel', 'TIPS', 'STATIC_OPTS',
    'MODE_OPTS', 'HEAD_FALLBACK', 'PRESET_EXCLUDE_KEYS', 'defaultClass', 'carClass',
];

// The source of one function in `source`, from `function <name>(` to its closing brace.
export function functionSource(source, name) {
    const start = source.indexOf(`function ${name}(`);
    assert.ok(start >= 0, `no function ${name}`);
    let depth = 0;
    let end = source.indexOf('{', start);
    for (; end < source.length; end++) {
        depth += source[end] === '{' ? 1 : source[end] === '}' ? -1 : 0;
        if (depth === 0) {
            break;
        }
    }
    return source.slice(start, end + 1);
}

let angularLogic = null;

export function originalLogic() {
    if (!angularLogic) {
        const source = angularOriginal('BeamCompSetup', 'app.js').replace(/\r\n/g, '\n');
        const opening = 'function ($interval, $timeout) {';
        const factoryStart = source.indexOf(opening) + opening.length;
        const factoryEnd = source.indexOf('\n  return {\n    templateUrl');
        assert.ok(factoryStart > opening.length && factoryEnd > factoryStart, 'the directive factory was found');
        const body = source.slice(factoryStart, factoryEnd);
        const linkFunctions = LINK_FUNCTIONS.map(name => functionSource(source.slice(factoryEnd), name));
        const names = [...FACTORY_EXPORTS, ...LINK_FUNCTIONS];
        angularLogic = new Function('bngApi', `${body}\n${linkFunctions.join('\n')}\nreturn { ${names.join(', ')} };`)();
    }
    return angularLogic;
}

let angularWindow = null;

export function gameAngular() {
    if (!angularWindow) {
        angularWindow = new JSDOM('<!DOCTYPE html><html><body></body></html>', { runScripts: 'outside-only' }).window;
        angularWindow.eval(readGameFile('ui/lib/ext/angular/angular.js'));
    }
    return angularWindow.angular;
}

async function portedLogic(vfs = createVfs()) {
    const world = createWorld();
    const [form, options, helpText] = await Promise.all([
        loadUiModule(`${APP}/form.js`, { world, vfs }),
        loadUiModule(`${APP}/options.js`, { world, vfs }),
        loadUiModule(`${APP}/helpText.js`, { world, vfs }),
    ]);
    return { ...form, ...options, ...helpText };
}

const ROSTER = [
    { name: 'Ada', car: 'etk800:856_ttsport', carLabel: 'ETK 800', color: 'ff0000', $$hashKey: 'object:12', _open: true },
    { name: 'Bo', car: 'host', carLabel: "host's car", color: '00ff00' },
    { name: 'Cy', car: '', color: '' },
];
const CLASSES = [
    { kind: 'car', car: 'etk800', config: '846_340_A', maxhp: '', maxpwr: '' },
    { kind: 'car', car: 'covet', config: '', maxhp: 120, maxpwr: '' },
    { kind: 'cap', car: '', config: '', maxhp: '250', maxpwr: '' },
    { kind: 'cap', car: '', config: '', maxhp: '', maxpwr: 0.12 },
    { kind: 'cap', car: '', config: '', maxhp: 'x', maxpwr: '' },
    { kind: 'car', car: '', config: 'stray', maxhp: '', maxpwr: '' },
];
const CAR_LISTS = [
    undefined, null, {}, [],
    [{ name: 'Street', mode: 'whitelist', cars: ['covet', 'etk800:856'] }, { name: 'Race', mode: 'blacklist', cars: [] }],
];

// One field set per branch of the builders, applied over the ORIGINAL's freshForm(), so both sides read one object.
const FORM_PATCHES = [
    {},
    { race: 'utah/a', mode: 'circuit', laps: 3 },
    { laps: '', reverse: true, grid: 'G1', force: true, includeDeprecated: true },
    { laps: null, mode: 'sprint' },
    { laps: '0', mode: 'circuit' },
    { orderMode: 'quali', qualiStart: 'last', qualiMinutes: 8 },
    { orderMode: 'quali', qualiMinutes: null },
    { orderMode: 'quali', qualiMinutes: undefined },
    { orderMode: 'last', orderRev: true },
    { f1Start: true },
    { f1Start: true, jumpPenalty: 7 },
    { f1Start: true, jumpPenalty: '0' },
    { f1Start: false, jumpPenalty: 9 },
    { recover: true, recoverSecs: 2, repair: false, repairSecs: 3 },
    { recover: false, recoverSecs: 2, repair: true, repairSecs: 0 },
    {
        carModel: 'random', restrictVehicles: true, maxhp: 300, maxpwr: 0.25, maxkg: 2000, minkg: 900,
        carList: 'Street', carRandomTrim: false, carNoBigCars: false,
    },
    { carModel: 'random', restrictVehicles: false, maxhp: 300, carList: 'Street' },
    { carModel: 'etk800', carConfig: '856_ttsport', restrictVehicles: true, maxhp: 300, carList: 'Race' },
    { carModel: 'host' },
    { carModel: '', restrictVehicles: true, maxhp: '', maxpwr: 'x', minkg: 1000, carList: 'Race' },
    { carModel: '', restrictVehicles: true, carList: 'Unknown' },
    { carModel: '', restrictVehicles: true, carList: '' },
    { aiEnabled: true, aiRoster: [] },
    { aiEnabled: true, aiRoster: ROSTER, aiPreset: '', aiCar: '', aiAggr: '', aiAvoid: false },
    {
        aiEnabled: true, aiRoster: ROSTER, aiPreset: 'easy', aiCar: 'random', aiAggr: 0.4, aiSkill: '0.9',
        aiRubber: 0, aiAvoid: true, aiRoute: 'direct', aiRandomTrim: false, aiNoBigCars: true, aiBindLimit: false,
    },
    { aiEnabled: false, aiRoster: ROSTER },
    { aiEnabled: true, aiRoster: {} },
    { mode: 'drag', seeding: 'quali' },
    { tourMode: 'championship', champPreset: 'linear', champOrder: 'quali', champQualiMinutes: 7 },
    { tourMode: 'championship', champQualiMinutes: null },
    { tourMode: 'championship', champQualiMinutes: '' },
    { tourMode: 'classdrop', tourClasses: CLASSES, tourOrder: 'pwr' },
    { tourMode: 'classdrop', tourClasses: [] },
    { tourMode: 'classdrop', tourClasses: undefined },
];

// What differs by design: the form field the port no longer has or reads, aiAvoid (RETIRED_FORM_KEYS in
// setup.scenarios.mjs says why). Each builder vector is handed to the original with every retired key at the value the
// port's behaviour stands for, and to the port as it is, a vector's aiAvoid: false included; the port's fresh form is
// the original's without the key. What the port sends with its own Avoid cars box unticked has no original to compare
// with; setup.airacing.mjs holds it.

// The original's form as the port reads it.
function asThePortReadsIt(form) {
    return Object.assign({}, form, RETIRED_FORM_KEYS);
}

// The original's fresh form without the retired keys: the port's fresh form, field for field.
function originalFreshForm(original) {
    const form = original.freshForm();
    Object.keys(RETIRED_FORM_KEYS).forEach(key => delete form[key]);
    return form;
}

function assertSameBytes(port, name, build) {
    const original = originalLogic();
    FORM_PATCHES.forEach((patch, index) => {
        const form = Object.assign(original.freshForm(), patch);
        assert.equal(JSON.stringify(build(port, form)), JSON.stringify(build(original, asThePortReadsIt(form))),
            `${name}, form #${index}`);
    });
}

export async function assertBuildersMatch({ vfs } = {}) {
    const port = await portedLogic(vfs);
    const original = originalLogic();
    assertSameBytes(port, 'buildOverrides', (side, form) => side.buildOverrides(form));
    for (const lists of CAR_LISTS) {
        assertSameBytes(port, 'buildRosterPolicy', (side, form) => side.buildRosterPolicy(form, lists));
    }
    assertSameBytes(port, 'buildFormat', (side, form) => side.buildFormat(form));
    assertSameBytes(port, 'buildTourClasses', (side, form) => side.buildTourClasses(form));
    const specs = [{ car: 'etk800' }, { car: 'etk800:846_340_A' }, { car: 'a:b:c' }, { maxhp: 250 }, { maxpwr: 0.1 },
        { maxhp: 0 }, {}, { maxhp: 1, maxpwr: 2 }];
    for (const spec of specs) {
        assert.equal(JSON.stringify(port.classRowOf(spec)), JSON.stringify(original.classRowOf(spec)), JSON.stringify(spec));
    }
    for (const cls of [...CLASSES, null, undefined, {}]) {
        assert.equal(JSON.stringify(port.classSpecOf(cls)), JSON.stringify(original.classSpecOf(cls)), JSON.stringify(cls));
    }
}

export async function assertHelpersMatch({ vfs } = {}) {
    const port = await portedLogic(vfs);
    const original = originalLogic();
    assert.equal(JSON.stringify(port.freshForm()), JSON.stringify(originalFreshForm(original)));
    assert.deepEqual(port.PRESET_EXCLUDE_KEYS, original.PRESET_EXCLUDE_KEYS);
    assert.equal(JSON.stringify(port.cleanRoster(ROSTER)), JSON.stringify(original.cleanRoster(ROSTER)));
    assert.deepEqual(port.cleanRoster(undefined), original.cleanRoster(undefined));
    for (const car of ['', null, undefined, 'host', 'etk800', 'etk800:856_ttsport', 'a:b:c', 42]) {
        assert.equal(port.modelOfCarToken(car), original.modelOfCarToken(car), String(car));
    }
    assert.deepEqual(port.rosterModels(ROSTER), original.rosterModels(ROSTER));
    assert.deepEqual(port.classModels(CLASSES), original.classModels(CLASSES));
    for (const value of ['', null, undefined, '0', 0, '12', 7.5, 'x', ' 3 ', NaN, Infinity, true, []]) {
        assert.equal(port.num(value), original.num(value), String(value));
        assert.equal(port.defaultHint(value, 'auto'), original.defaultHint(value, 'auto'), String(value));
    }
    for (const json of ['', null, '{"a":1}', '[1]', 'nope', '3', '"text"', 'null']) {
        assert.deepEqual(port.parseRequest(json), original.parseRequest(json), String(json));
    }
    const grids = [{ name: 'A', race: 'r1' }, { name: 'B', race: 'r1', isDefault: true }, null, { race: 'r2', isDefault: true }];
    for (const race of ['r1', 'r2', 'r3']) {
        assert.equal(port.defaultGridName(grids, race), original.defaultGridName(grids, race), race);
    }
    assert.equal(port.defaultGridName(undefined, 'r1'), original.defaultGridName(undefined, 'r1'));
    for (const control of ['insert', 'ctrl insert', '  shift   f5 ', '', null, 7]) {
        assert.equal(port.keyLabel(control), original.keyLabel(control), String(control));
    }
    assert.equal(JSON.stringify(port.defaultClass()), JSON.stringify(original.defaultClass()));
    assert.equal(JSON.stringify(port.carClass('a', 'b')), JSON.stringify(original.carClass('a', 'b')));
    assert.equal(JSON.stringify(port.STATIC_OPTS), JSON.stringify(original.STATIC_OPTS));
    assert.equal(JSON.stringify(port.MODE_OPTS), JSON.stringify(original.MODE_OPTS));
    assert.deepEqual(port.HEAD_FALLBACK, original.HEAD_FALLBACK);
}

// Panel states for the help texts that read live state. Each TIPS function sees the same object on both sides.
function tipContexts() {
    const grids = [{ name: 'Main', race: 'r1', isDefault: true }, { name: 'Alt', race: 'r1' }];
    const aiDefaults = {
        presets: { hard: { aggr: 0.8, skill: 1 }, easy: { aggr: 0.3, skill: 0.5 }, odd: { aggr: 'x' } },
        fallback: 'hard',
    };
    const contexts = [];
    for (const race of ['', 'r1', 'r2']) {
        for (const isStrip of [false, true]) {
            for (const recommended of ['', 'circuit', 'sprint']) {
                for (const isDrag of [false, true]) {
                    for (const [isIdle, phase] of [[false, 'lobby'], [false, 'staging'], [true, 'staging']]) {
                        const index = contexts.length;
                        contexts.push({
                            form: { race, aiPreset: ['hard', '', 'easy', 'odd', 'none'][index % 5] },
                            data: {
                                grids: index % 7 ? grids : undefined,
                                assistKeys: index % 3 ? { recover: 'home', repair: 'ctrl insert' } : {},
                                aiDefaults: index % 4 ? aiDefaults : null,
                            },
                            phase,
                            isStrip: () => isStrip,
                            recommendedMode: () => recommended,
                            isDrag: () => isDrag,
                            confirmIdle: () => isIdle,
                        });
                    }
                }
            }
        }
    }
    return contexts;
}

// Help texts of controls added after the port, each for a feature of its own (ADR-0069; aiRacing and aiOffroad:
// ADR-0036 amendment 2026-12-06). The original never had them: they are held by the two-way key check and the copy
// rules (setup.track.test.mjs, setup.airacing.test.mjs) instead.
export const ADDED_TIPS = ['editTrack', 'newTrack', 'trackRoute', 'aiRacing', 'aiOffroad'];

// Help texts rewritten after the port because the control does something else now: Skill sets what the game's own
// race missions make of a skill (ADR-0036 amendment 2026-12-06). Each stays a plain text and must not be the old one.
export const CHANGED_TIPS = ['aiSkill'];

export async function assertTipsMatch({ vfs } = {}) {
    const port = await portedLogic(vfs);
    const original = originalLogic();
    const portedKeys = Object.keys(port.TIPS).filter(key => !ADDED_TIPS.includes(key));
    assert.deepEqual(portedKeys.sort(), Object.keys(original.TIPS).sort(), 'the same keys');
    for (const key of ADDED_TIPS) {
        assert.equal(typeof port.TIPS[key], 'string', `the added help text ${key}`);
    }
    const contexts = tipContexts();
    for (const key of Object.keys(original.TIPS)) {
        const before = original.TIPS[key];
        const after = port.TIPS[key];
        assert.equal(typeof after, typeof before, key);
        if (CHANGED_TIPS.includes(key)) {
            assert.equal(typeof after, 'string', `the changed help text ${key} is a plain text`);
            assert.notEqual(after, before, `the changed help text ${key} is not the original's any more`);
            continue;
        }
        if (typeof before !== 'function') {
            assert.equal(after, before, key);
            continue;
        }
        for (const context of contexts) {
            assert.equal(after(context), before(context), `${key} in ${JSON.stringify(context.form)}, ${context.phase}`);
        }
    }
    assert.equal(port.tipText('nope', contexts[0]), '');
    assert.equal(port.tipText('race', contexts[0]), original.TIPS.race);
}

// Pairs that separate a structural compare from a textual one, and every rule of angular.equals.
function comparePairs() {
    const request = {
        race: 'r1',
        overrides: {
            force: false, order: { mode: 'random', rev: false }, ai: { roster: [{ name: 'Ada', car: 'etk800' }] },
            format: { mode: 'classdrop', classes: [{ car: 'a' }] },
        },
    };
    const reordered = {
        overrides: {
            format: { classes: [{ car: 'a' }], mode: 'classdrop' }, ai: { roster: [{ car: 'etk800', name: 'Ada' }] },
            order: { rev: false, mode: 'random' }, force: false,
        },
        race: 'r1',
    };
    const hashKeyed = JSON.parse(JSON.stringify(request));
    hashKeyed.overrides.ai.roster[0].$$hashKey = 'object:7';
    hashKeyed.overrides.format.classes[0].$$hashKey = 'object:9';
    hashKeyed.$single = 'ignored';
    const date = new Date(5);
    return [
        [request, reordered], [request, hashKeyed], [hashKeyed, request],
        [{ a: 1 }, { a: 1, b: undefined }], [{ a: 1, b: undefined }, { a: 1 }], [{ a: undefined }, { a: null }],
        [{ a: null }, { a: undefined }], [null, undefined], [undefined, null], [null, null], [NaN, NaN], [0, -0],
        [1, '1'], ['', 0], [[], {}], [{}, []], [[1, 2], [1, 2]], [[1, 2], [2, 1]], [[1], [1, undefined]],
        [{ a: [] }, { a: {} }], [{ a: () => 1 }, {}], [{}, { a: () => 1 }], [{ $a: 1 }, {}], [{}, { $a: 1 }],
        [{ a: { b: { c: [1, { d: 2 }] } } }, { a: { b: { c: [1, { d: 3 }] } } }], [date, new Date(5)],
        [date, new Date(6)], [date, {}], [{}, date], [/a/g, /a/g], [/a/, /b/], [true, true], [false, 0], ['x', 'x'],
        [{ mode: 'off' }, { mode: 'off', classes: undefined }],
        [{ mode: 'championship', qualiMinutes: undefined }, { mode: 'championship' }],
    ];
}

export async function assertAngularHelpersMatch({ vfs } = {}) {
    const port = await portedLogic(vfs);
    const original = originalLogic();
    const angular = gameAngular();
    comparePairs().forEach(([first, second], index) => {
        assert.equal(port.sameData(first, second), angular.equals(first, second), `sameData pair #${index}`);
    });
    const jsonValues = [
        { a: 1, $$hashKey: 'x', b: { $$hashKey: 'y', c: [{ $$hashKey: 'z', d: 2 }] }, $single: 3 },
        { u: undefined, n: null, nan: NaN, s: 'it\'s "quoted"', list: [undefined, 1] },
        [1, 'two', { $$hashKey: 'h' }], 'text', 7, null, undefined,
    ];
    for (const value of jsonValues) {
        assert.equal(port.toJson(value), angular.toJson(value), `toJson ${JSON.stringify(value)}`);
    }
    const storedForms = [
        { race: 'r1', laps: null, aiRoster: ROSTER, extra: 'kept', $$hashKey: 'object:3' },
        { tourClasses: [{ kind: 'cap', maxhp: 200, $$hashKey: 'object:4' }], tourBase: { mode: 'off' } },
        // A blob from before bug setup-avoid-cars-box-cannot-turn-off: its aiAvoid rides along like any unknown key.
        { race: 'r1', aiAvoid: false, aiAdvanced: true },
        null, 'text', 3, [], ['a'],
    ];
    for (const stored of storedForms) {
        const expected = angular.extend(originalFreshForm(original), stored);
        const actual = port.formOver(stored);
        assert.deepEqual(Object.keys(actual), Object.keys(expected), `formOver ${JSON.stringify(stored)}`);
        assert.equal(JSON.stringify(actual), JSON.stringify(expected), `formOver ${JSON.stringify(stored)}`);
    }
}
