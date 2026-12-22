// Scenarios of the setup panel, written once and run against both the Angular original and the Vue port. Each returns
// a transcript: at every checkpoint the visible text, every visible element with the state a player sees (classes,
// input values and placeholders, checked and disabled), and the GE payloads sent since the previous checkpoint. The
// parity test compares the two transcripts line by line; nothing is normalised but the differences by design named
// below.
//
// The two DOMs are found the same way on both sides: by the text a player reads (a row's label, a button's caption,
// an option's name), never by an index into one side's markup.

import assert from 'node:assert/strict';
import { createWorld } from '../lib/world.mjs';
import { mountAngularApp } from '../lib/angular.mjs';
import { mountVueApp } from '../lib/vue.mjs';

const APP = 'BeamCompSetup';

// ----- What differs by design ---------------------------------------------------------------------------------------
// The Advanced AI block changed after the port (feature ai-racing-mode, ADR-0036 amendment 2026-12-06), and the
// transcripts leave out exactly that, on both sides alike:
//   * its two new switches, Racing mode and Off-road style: their rows are in no element list, no text list and no
//     hover walk;
//   * the Skill row's help text, which says what Skill does now: the hover walk names the row instead of the text.
// setup.airacing.test.mjs holds both on the port, and setup.parity.test.mjs tests this filter.
export const ADDED_ROWS = ['Racing mode', 'Off-road style'];
export const CHANGED_TIP_ROWS = ['Skill'];

// The Avoid cars box changed after the port too (bug setup-avoid-cars-box-cannot-turn-off, ADR-0036 amendment
// 2026-12-20). The original's box was the form field aiAvoid, sent as "avoid: true or nothing", so unticked it fell
// back to the preset's avoidance, which is on in every preset: it could not switch avoidance off. The port's box is
// the deviation-only aiAvoidCars (form.js AI_SWITCH_DEFAULTS) and sends avoid: false unticked; the form has no aiAvoid
// and reads none. Each retired key maps to the value the port's behaviour stands for: a form without aiAvoidCars, an
// old stored aiAvoid: false included, is the original's with the box ticked.
//   * The row itself stays compared: ticked, on both sides, in every scenario. No scenario unticks it, because there
//     the two differ by design; setup.airacing.test.mjs holds the unticked box on the port.
//   * The original's fresh form carries aiAvoid: true, so every stored form it hands GE (the session blob, a preset)
//     holds that key where the port's does not. Those calls are compared without it, on both sides alike
//     (withoutRetiredKeys); every other byte of them still is.
//   * setup.logic.mjs reads the same table for the request builders and the fresh form.
export const RETIRED_FORM_KEYS = { aiAvoid: true };

// The GE calls whose argument carries a stored form.
const FORM_CARRIERS = ['store_setup_form', 'save_preset'];

function escapeRegExp(text) {
    return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// One retired key with its boolean value: `"key":true` in a session blob, `\\"key\\":true` in a preset, whose form
// is a JSON string inside the JSON save_preset carries, Lua-quoted on top (BeamCompShared/ge.js luaQuote).
function retiredEntry(key) {
    const quote = String.raw`(?:\\\\)?"`;
    return `${quote}${escapeRegExp(key)}${quote}:(?:true|false)`;
}

// A recorded GE call with the retired keys taken out of the stored form it carries; any other call as it is. A key
// followed by another loses its own comma, the last one of its object the comma in front of it.
export function withoutRetiredKeys(line) {
    if (!FORM_CARRIERS.some(fn => line.startsWith(`beamcomp_init.${fn}('`))) {
        return line;
    }
    return Object.keys(RETIRED_FORM_KEYS).reduce((text, key) => text
        .replace(new RegExp(`${retiredEntry(key)},`, 'g'), '')
        .replace(new RegExp(`,${retiredEntry(key)}`, 'g'), ''), line);
}

// The pickers of a car or its configuration open as picture tiles since feature setup-car-pictures (ADR-0068 amendment
// 2026-12-22): PicturePicker.vue in place of the dropdown, in seven places. Values, names, order, the marked choice and
// every GE call stay the original's, so an open tile box is read back as the list it replaced and all of that is still
// compared. What only the tiles have (pictures, the search, the text choices above them) is held on the port by
// setup.pictures.test.mjs, which also tests this reading.
const PICKER_CLASS = 'bc-pick';
const TILE_SELECTOR = '.bc-tile, .bc-tile-plain';

// The states the original's list has for one element of an open tile box: the box is the list, a tile is an option with
// its fitted label, the rest has no counterpart.
function tileStates(element) {
    if (element.matches('.bc-tiles')) {
        return ['div.bc-dd-list'];
    }
    if (element.matches(TILE_SELECTOR)) {
        const chosen = element.classList.contains('sel') ? '.sel' : '';
        return [`div.bc-dd-opt${chosen}`, 'span.bc-fit-clip', 'span.bc-fit-text'];
    }
    return [];
}

// The label of the row an element is or sits in: the text of the row's own span, '' outside a row.
function rowLabelOf(element) {
    const row = element.closest('.bc-row');
    const label = row && row.querySelector(':scope > span');
    return label ? label.textContent.replace(/\s+/g, ' ').trim() : '';
}

function isAddedAfterPort(element) {
    return ADDED_ROWS.includes(rowLabelOf(element));
}

// ----- Fixtures, shaped like GE's pushes ---------------------------------------------------------------------------

export const RACE_CIRCUIT = 'gridmap_v2/circuit';
export const RACE_SPRINT = 'gridmap_v2/sprint';
export const RACE_STRIP = 'gridmap_v2/strip/1';

export const SETUP_DATA = {
    races: [
        { id: RACE_CIRCUIT, label: 'Grid Map Circuit', detail: 'circuit · 3 laps · 12 cp · 4.2 km/lap' },
        { id: RACE_SPRINT, label: 'A Sprint With A Very Long Name That Needs The Marquee', detail: 'sprint · 8 cp · 2.7 km' },
        { id: RACE_STRIP, label: 'strip: Drag Strip', detail: 'drag · 2 lanes · 402 m', strip: true },
        { id: 'gridmap_v2/legacy', label: 'Legacy Race' },
    ],
    cars: [{ model: 'etk800', label: 'ETK 800 Series' }, { model: 'covet', label: 'Ibishu Covet' }, 'pessima', { model: 'bx' }],
    aiPalette: ['ff0000', '00ff00', '0000ff'],
    aiDefaults: {
        presets: {
            hard: { aggr: 0.8, skill: 1, rubber: 0.3 },
            medium: { aggr: 0.5, skill: 0.75, rubber: 0.4 },
            easy: { aggr: 0.3, skill: 0.5, rubber: 0.5 },
        },
        fallback: 'hard',
    },
    assistHoldDefault: 3,
    assistKeys: { recover: 'home', repair: 'ctrl insert' },
    serverDefaults: { jumpPenalty: 15 },
    carLists: [{ name: 'Street', mode: 'whitelist', cars: ['covet'] }, { name: 'NoTrucks', mode: 'blacklist', cars: [] }],
    showDriverNames: true,
};

export const GRIDS = [
    { name: 'Main', race: RACE_CIRCUIT, isDefault: true, reverse: true },
    { name: 'Alt', race: RACE_CIRCUIT },
    { name: 'DragOne', race: RACE_CIRCUIT, drag: true },
    { name: 'SprintGrid', race: RACE_SPRINT, isDefault: true },
];

export const ETK_CONFIGS = [{ config: '856_ttsport', name: '856 ttSport' }, { config: '844_150_A', name: '844 (A)' }];
export const COVET_CONFIGS = [{ config: 'base', name: 'Base' }, { config: 'sport', name: 'Sport' }];

export const POOL_NAMES = ['Ada', 'Bo', 'Cy', 'Dee', 'Eli'];

// A lineup as GE's roll answers it.
export function rosterReply(token, mode, names, extra = {}) {
    const cars = ['etk800:856_ttsport', 'covet', 'pessima', 'bx:base', 'etk800'];
    return {
        token,
        mode,
        entries: names.map((name, index) => ({
            name, car: cars[index % cars.length], carLabel: `Car ${index}`, color: SETUP_DATA.aiPalette[index % 3],
        })),
        ...extra,
    };
}

// ----- Driving both DOMs the same way -----------------------------------------------------------------------------

function isHidden(element, root) {
    for (let node = element; node && node !== root.parentNode; node = node.parentNode) {
        if (node.tagName === 'STYLE' || node.tagName === 'SCRIPT') {
            return true;
        }
        if (node.classList && node.classList.contains('ng-hide')) {
            return true;
        }
        if (node.style && node.style.display === 'none') {
            return true;
        }
    }
    return false;
}

function visible(driver, selector) {
    return driver.queryAll(selector).filter(element => !isHidden(element, driver.host));
}

function textOf(element) {
    return element.textContent.replace(/\s+/g, ' ').trim();
}

function windowOf(element) {
    return element.ownerDocument.defaultView;
}

function only(found, what) {
    assert.ok(found.length > 0, `found no ${what}`);
    return found[0];
}

// Every event a scenario dispatches comes one millisecond after whatever happened before it, as a person's would. The
// parity test mocks Date, and Vue's event invoker drops a bubbling event at an outer listener that was attached in
// the same millisecond the event was first seen (runtime-dom patchEvent), which a frozen clock would make of every
// click on a freshly drawn list.
async function fireEvent(driver, element, event) {
    await driver.advance(1);
    element.dispatchEvent(event);
    await driver.settle();
}

export async function clickOn(driver, element) {
    await fireEvent(driver, element, new (windowOf(element).MouseEvent)('click', { bubbles: true, cancelable: true }));
}

async function dispatch(driver, element, type, init = { bubbles: true }) {
    await fireEvent(driver, element, new (windowOf(element).Event)(type, init));
}

async function keydownEnter(driver, element) {
    await fireEvent(driver, element, new (windowOf(element).KeyboardEvent)('keydown', { bubbles: true, keyCode: 13 }));
}

export async function clickOutside(driver) {
    await driver.advance(1);
    await driver.clickOutside();
}

// A row by the text of its label span (the first span child), the n-th one when several rows carry it (roster rows).
export function rowByLabel(driver, label, index = 0) {
    const rows = visible(driver, '.bc-row').filter(row => {
        const first = row.querySelector(':scope > span');
        return first && textOf(first).replace(/^#\d+ /, '') === label;
    });
    return only(rows.slice(index), `row "${label}" #${index}`);
}

export async function clickButton(driver, caption, index = 0) {
    const buttons = visible(driver, 'button').filter(button => textOf(button) === caption);
    await clickOn(driver, only(buttons.slice(index), `button "${caption}" #${index}`));
}

export async function openDropdown(driver, label, index = 0) {
    await clickOn(driver, rowByLabel(driver, label, index).querySelector('.bc-dd-head'));
}

export async function pickOption(driver, optionText) {
    const options = visible(driver, '.bc-dd-list .bc-dd-opt').filter(option => {
        const name = option.querySelector('.bc-fit-text');
        return name && textOf(name) === optionText;
    });
    const tiles = visible(driver, TILE_SELECTOR).filter(tile => textOf(tile) === optionText);
    await clickOn(driver, only([...options, ...tiles], `option "${optionText}"`));
}

export async function choose(driver, label, optionText, index = 0) {
    await openDropdown(driver, label, index);
    await pickOption(driver, optionText);
}

// A checkbox by the text of the span beside it.
export async function toggleCheckbox(driver, caption) {
    const boxes = visible(driver, 'input[type=checkbox]').filter(box => {
        const span = box.parentNode.querySelector('span');
        return span && textOf(span) === caption;
    });
    await clickOn(driver, only(boxes, `checkbox "${caption}"`));
}

function inputOf(driver, label, index) {
    const row = rowByLabel(driver, label, index);
    return only([row.querySelector('input')].filter(Boolean), `input in "${label}"`);
}

// Typing: the box's new text, then the input event a keystroke fires.
export async function typeInto(driver, label, text, index = 0) {
    const input = inputOf(driver, label, index);
    input.value = text;
    await dispatch(driver, input, 'input');
}

export async function blurField(driver, label, index = 0) {
    await dispatch(driver, inputOf(driver, label, index), 'blur', { bubbles: false });
}

export async function pressEnter(driver, label, index = 0) {
    await keydownEnter(driver, inputOf(driver, label, index));
}

// Math.random as both sides see it: the Angular original runs in the jsdom window's realm, the port in Node's.
export function stubRandom(driver, values) {
    const realm = driver.side === 'angular' ? driver.window : globalThis;
    const original = realm.Math.random;
    let next = 0;
    realm.Math.random = () => values[next++ % values.length];
    return () => {
        realm.Math.random = original;
    };
}

// ----- What a checkpoint records ----------------------------------------------------------------------------------

const INPUT_ATTRIBUTES = ['type', 'min', 'max', 'step', 'placeholder'];

function elementState(element) {
    const classes = [...element.classList].filter(name => !name.startsWith('ng-') && name !== PICKER_CLASS).sort();
    let state = element.tagName.toLowerCase() + classes.map(name => `.${name}`).join('');
    if (element.tagName === 'INPUT') {
        for (const attribute of INPUT_ATTRIBUTES) {
            if (element.hasAttribute(attribute)) {
                state += `[${attribute}=${element.getAttribute(attribute)}]`;
            }
        }
        state += element.type === 'checkbox' ? `{${element.checked}}` : `{${element.value}}`;
    }
    if ((element.tagName === 'INPUT' || element.tagName === 'BUTTON') && element.disabled) {
        state += '[disabled]';
    }
    return state;
}

// From the panel's root down: the Vue host wraps the app in the game's mod-component root, the Angular slot does not.
// After an unmount there is nothing to see. The rows added after the port are left out (ADDED_ROWS); `keepAdded` is
// for the test of that filter.
export function snapshot(driver, { keepAdded = false } = {}) {
    const root = driver.query('.bc-setup');
    if (!root) {
        return [];
    }
    return [root, ...root.querySelectorAll('*')]
        .filter(element => !isHidden(element, driver.host) && (keepAdded || !isAddedAfterPort(element)))
        .flatMap(element => (element.closest('.bc-tiles') ? tileStates(element) : [elementState(element)]));
}

// The visible texts without the captions of the rows added after the port.
export function comparedTexts(driver) {
    return driver.texts().filter(text => !ADDED_ROWS.includes(text));
}

export const HEARTBEAT = 'if beamcomp_init then beamcomp_init.note_setup_alive() end';

// The heartbeat is counted per checkpoint rather than placed among the other calls. Angular's $interval runs its
// callback in a zero-delay task of its own, which the mock clock schedules at the end of the advance it fired in,
// after any other timer of that advance; the port calls it in the interval itself. Where a heartbeat falls among the
// calls of one advance is the mock clock's doing, how many there are is the panel's.
export function splitHeartbeats(calls) {
    return {
        lua: calls.filter(line => line !== HEARTBEAT),
        heartbeats: calls.filter(line => line === HEARTBEAT).length,
    };
}

// `extra` carries what a scenario measured itself (the hover help).
function recorder(driver) {
    const { world } = driver;
    const log = [];
    let luaSeen = 0;
    return {
        log,
        checkpoint(label, extra = {}) {
            const calls = splitHeartbeats(world.lua.slice(luaSeen).map(withoutRetiredKeys));
            log.push({ label, texts: comparedTexts(driver), dom: snapshot(driver), ...calls, ...extra });
            luaSeen = world.lua.length;
        },
    };
}

// The token of the last AI-limit question, for an answer that counts.
function limitToken(world) {
    return JSON.parse(lastArgument(world, 'limit_ai_lineup')).token;
}

// The string argument of the last `beamcomp_init.<fn>('...')` call, unescaped (BeamCompShared/ge.js luaQuote).
export function lastArgument(world, fn) {
    const prefix = `beamcomp_init.${fn}('`;
    const call = [...world.lua].reverse().find(line => line.startsWith(prefix));
    assert.ok(call, `no ${fn} call`);
    return call.slice(prefix.length, -2).replace(/\\(['\\])/g, '$1');
}

// The help text on screen for a hovered anchor, '(none)' when no box shows. A help text changed after the port
// (CHANGED_TIP_ROWS) still has to show; only its words are not compared, so the row is named in their place.
function shownTip(driver, anchor) {
    const box = driver.query('.bc-setup > .bc-tip');
    if (!box || box.style.display !== 'block') {
        return '(none)';
    }
    const row = rowLabelOf(anchor);
    return CHANGED_TIP_ROWS.includes(row) ? `(the ${row} row's help, changed after the port)` : box.textContent;
}

// Every hover-help anchor in document order (bc-setup-tip on the original, v-bc-tip on the port), and for each one a
// player can reach: the text shown after the deliberate rest. The rows added after the port are passed over.
async function hoverEveryTip(driver) {
    const anchors = driver.side === 'angular'
        ? driver.queryAll('[bc-setup-tip]')
        : driver.queryAll('*').filter(element => Object.hasOwn(element, 'bcTip'));
    const seen = [];
    for (const anchor of anchors) {
        if (isAddedAfterPort(anchor)) {
            continue;
        }
        if (isHidden(anchor, driver.host)) {
            seen.push(`${elementState(anchor)} (hidden)`);
            continue;
        }
        const win = windowOf(anchor);
        // jqLite emulates mouseenter from mouseover; the Vue directive listens to mouseenter itself.
        await fireEvent(driver, anchor, new win.MouseEvent('mouseover', { bubbles: true }));
        await fireEvent(driver, anchor, new win.MouseEvent('mouseenter', { bubbles: false }));
        await driver.advance(1200);
        seen.push(`${elementState(anchor)}: ${shownTip(driver, anchor)}`);
        await fireEvent(driver, anchor, new win.MouseEvent('mouseout', { bubbles: true }));
        await fireEvent(driver, anchor, new win.MouseEvent('mouseleave', { bubbles: false }));
    }
    return seen;
}

function presetRow(driver, name) {
    const rows = visible(driver, '.bc-preset-opt').filter(row => textOf(row.querySelector('.bc-preset-opt-name')) === name);
    return only(rows, `preset row "${name}"`);
}

const PASSWORD = '.bc-lock-row input';

async function typePassword(driver, text) {
    const input = driver.query(PASSWORD);
    input.value = text;
    await dispatch(driver, input, 'input');
}

// A form as GE hands it back: the JSON string a panel stored. This one was stored by an older build of the Angular
// panel, so its lineup and its classes still carry ng-repeat's $$hashKey and the editor's _open flag, and it has a key
// this build does not know.
export const STORED_FORM = {
    race: RACE_CIRCUIT, mode: 'circuit', laps: 5, reverse: false, force: false, includeDeprecated: false,
    carModel: '', carConfig: '', maxhp: 300, maxpwr: '', maxkg: '', minkg: '', restrictVehicles: false, carList: 'Street',
    orderMode: 'quali', qualiStart: 'last', qualiMinutes: 8, grid: 'Alt',
    recover: true, recoverSecs: 4, repair: false, repairSecs: '',
    aiEnabled: true, aiCount: 2, aiPreset: 'medium', aiCar: '', aiAdvanced: true, aiAggr: 0.6, aiSkill: null,
    aiRoster: [
        { name: 'Ada', car: 'etk800:856_ttsport', carLabel: 'ETK 800 Series - 856 ttSport', color: 'ff0000', $$hashKey: 'object:41', _open: true },
        { name: 'Bo', car: 'host', carLabel: "host's car", color: '00ff00', $$hashKey: 'object:42' },
    ],
    tourMode: 'off',
    tourClasses: [
        { kind: 'car', car: 'covet', config: 'sport', maxhp: '', maxpwr: '', $$hashKey: 'object:7' },
        { kind: 'cap', car: '', config: '', maxhp: 180, maxpwr: '' },
    ],
    tourBase: null,
    olderKey: 'from an older build',
};

async function openPanel(driver, { grids = GRIDS, form = STORED_FORM } = {}) {
    await driver.emit('BeamCompSetupData', SETUP_DATA);
    await driver.emit('BeamCompAiPool', { names: POOL_NAMES });
    await driver.emit('BeamCompSetupGrids', { grids });
    await driver.emit('BeamCompSetupForm', form ? { form: JSON.stringify(form) } : {});
}

async function heardFormats(driver) {
    await driver.emit('BeamCompChampionship', { active: false });
    await driver.emit('BeamCompTournament', { active: false });
}

async function tickAiWithLineup(driver, names = POOL_NAMES.slice(0, 4)) {
    await toggleCheckbox(driver, 'AI opponents');
    await driver.emit('BeamCompAiRoster', rosterReply(1, 'create', names));
}

// name -> { run(driver, checkpoint, onCleanup) }
export const SCENARIOS = {
    'mount: the pulls a freshly added app sends, and the heartbeat': {
        async run(driver, checkpoint) {
            checkpoint('mounted');
            await driver.advance(1000);
            checkpoint('one second later');
            await driver.advance(2000);
            checkpoint('three seconds later');
        },
    },
    'the dataset push fills the lists, the race list shows each race\'s facts': {
        async run(driver, checkpoint) {
            await driver.emit('BeamCompSetupData', SETUP_DATA);
            await driver.emit('BeamCompAiPool', { names: POOL_NAMES });
            checkpoint('data');
            await openDropdown(driver, 'Race');
            checkpoint('race list open');
            await pickOption(driver, 'Grid Map Circuit');
            checkpoint('race picked, its facts asked for');
            await driver.emit('BeamCompRaceMeta', { id: RACE_CIRCUIT, closed: true, defaultLaps: 3 });
            checkpoint('a circuit: recommended and preselected, laps placeholder');
            await openDropdown(driver, 'Mode');
            checkpoint('mode list');
            await pickOption(driver, 'sprint');
            checkpoint('sprint: no laps row');
            await choose(driver, 'Race', 'A Sprint With A Very Long Name That Needs The Marquee');
            await driver.emit('BeamCompRaceMeta', { id: RACE_SPRINT, closed: false, defaultLaps: 1 });
            checkpoint('a sprint track');
            await choose(driver, 'Race', 'strip: Drag Strip');
            checkpoint('a strip, described by the list alone');
            await driver.emit('BeamCompRaceMeta', { id: RACE_STRIP, closed: false, defaultLaps: 1, strip: true });
            checkpoint('a strip, described by GE');
            await choose(driver, 'Race', 'Legacy Race');
            await driver.emit('BeamCompRaceMeta', { id: 'gridmap_v2/legacy' });
            checkpoint('a race GE could not parse: unknown, nothing guessed');
            await choose(driver, 'Race', 'Grid Map Circuit');
            checkpoint('a race already described is not asked for again');
        },
    },
    'an empty Lua list arrives as {}': {
        async run(driver, checkpoint) {
            await driver.emit('BeamCompSetupData', { ...SETUP_DATA, races: {}, cars: {}, aiPalette: {}, carLists: {} });
            await driver.emit('BeamCompAiPool', { names: {} });
            await driver.emit('BeamCompSetupGrids', { grids: {} });
            await driver.emit('BeamCompSetupPresets', { names: {} });
            await driver.emit('BeamCompPlayers', { players: {} });
            await driver.emit('BeamCompSetupCars', { model: 'etk800', configs: {} });
            await driver.emit('BeamCompCarLists', { lists: {} });
            checkpoint('every list empty, nothing thrown');
            await openDropdown(driver, 'Race');
            checkpoint('an empty race list');
            await toggleCheckbox(driver, 'Vehicle restrictions');
            await openDropdown(driver, 'Car list');
            checkpoint('the known empty set of car lists');
            await toggleCheckbox(driver, 'AI opponents');
            await driver.emit('BeamCompAiRoster', { token: 1, mode: 'create', entries: {} });
            checkpoint('a roll answered with no drivers');
            await driver.emit('BeamCompAiRosterRepair', { token: 0, entries: {} });
            await driver.emit('BeamCompAiLimit', { token: 0, entries: {} });
            await driver.emit('BeamCompTournament', { active: true, classes: {}, classCount: 0, raceCount: 0 });
            checkpoint('the rest of the {} lists');
        },
    },
    'a restore fills the form once, cleans what an old build left, and arms the autosave': {
        async run(driver, checkpoint) {
            await driver.emit('BeamCompSetupData', SETUP_DATA);
            await driver.emit('BeamCompAiPool', { names: POOL_NAMES });
            await driver.emit('BeamCompSetupGrids', { grids: GRIDS });
            await toggleCheckbox(driver, 'Reverse');
            await driver.advance(700);
            checkpoint('a change before the restore writes nothing');
            await driver.emit('BeamCompSetupForm', { form: JSON.stringify(STORED_FORM) });
            checkpoint('restored: lists asked for, the stale-car check, no roll');
            await driver.emit('BeamCompRaceMeta', { id: RACE_CIRCUIT, closed: true, defaultLaps: 3 });
            await driver.emit('BeamCompSetupCars', { model: 'etk800', configs: ETK_CONFIGS });
            await driver.emit('BeamCompSetupCars', { model: 'covet', configs: COVET_CONFIGS });
            await driver.advance(699);
            checkpoint('the write-back waits out its debounce');
            await driver.advance(1);
            checkpoint('the restored form written back, clean');
            await typeInto(driver, 'Laps', '7');
            await driver.advance(300);
            await typeInto(driver, 'Laps', '');
            await driver.advance(699);
            checkpoint('typing re-arms the debounce');
            await driver.advance(1);
            checkpoint('a cleared box is stored as null');
            await driver.emit('BeamCompSetupForm', { form: 'not json' });
            await driver.emit('BeamCompSetupForm', { form: '' });
            await driver.advance(700);
            checkpoint('an unreadable form changes nothing');
        },
    },
    'a restore without a stored form only arms the autosave': {
        async run(driver, checkpoint) {
            await driver.emit('BeamCompSetupData', SETUP_DATA);
            await driver.emit('BeamCompSetupForm', {});
            await driver.advance(700);
            checkpoint('nothing stored, nothing written');
            await toggleCheckbox(driver, 'Reverse');
            await driver.advance(700);
            checkpoint('the first change is written');
            await clickButton(driver, 'Close');
            checkpoint('Close writes nothing new and closes');
            await toggleCheckbox(driver, 'Reverse');
            await clickButton(driver, 'Close');
            checkpoint('Close writes a change at once');
        },
    },
    'presets: save, load, delete, and an unasked list': {
        async run(driver, checkpoint) {
            await openPanel(driver);
            await driver.emit('BeamCompSetupPresets', { names: ['Friday', 'A Preset Name That Is Long Enough To Scroll'] });
            checkpoint('collapsed to two buttons');
            await clickButton(driver, 'Save');
            await typeInto(driver, 'Name', '  Saturday ');
            checkpoint('the name row');
            await pressEnter(driver, 'Name');
            checkpoint('saved without tourBase, row collapsed');
            await clickButton(driver, 'Load');
            checkpoint('the list');
            await clickOn(driver, presetRow(driver, 'Friday'));
            checkpoint('a click loads the row');
            const preset = { ...STORED_FORM, race: RACE_SPRINT, aiEnabled: true, aiRoster: [], tourBase: { mode: 'championship' } };
            await driver.emit('BeamCompSetupPresetData', { form: JSON.stringify(preset) });
            checkpoint('the preset applied, its tourBase ignored, a lineup rolled for it');
            await clickButton(driver, 'Save');
            checkpoint('the save name prefilled with the loaded preset');
            await clickButton(driver, 'Save');
            await clickButton(driver, 'Load');
            await clickOn(driver, presetRow(driver, 'Friday').querySelector('.bc-preset-del'));
            checkpoint('armed');
            await clickOutside(driver);
            await clickButton(driver, 'Load');
            checkpoint('closing the list disarmed it');
            await clickOn(driver, presetRow(driver, 'Friday').querySelector('.bc-preset-del'));
            await clickOn(driver, presetRow(driver, 'Friday').querySelector('.bc-preset-del'));
            checkpoint('the second click deletes, the list stays open');
            await driver.emit('BeamCompSetupPresets', { names: ['A Preset Name That Is Long Enough To Scroll'] });
            checkpoint('the deleted selection is gone');
            await clickOn(driver, presetRow(driver, 'A Preset Name That Is Long Enough To Scroll').querySelector('.bc-preset-del'));
            await driver.emit('BeamCompSetupPresets', { names: [] });
            checkpoint('an emptied list: the row and its arming are gone, Load still closes');
            await clickButton(driver, 'Load');
            checkpoint('Load disabled once closed');
        },
    },
    'grids follow the race and the variant, Edit… carries both': {
        async run(driver, checkpoint) {
            await openPanel(driver, { form: null });
            checkpoint('no race: the auto grid');
            await choose(driver, 'Race', 'Grid Map Circuit');
            await driver.emit('BeamCompRaceMeta', { id: RACE_CIRCUIT, closed: true, defaultLaps: 3 });
            checkpoint('the race default preselected');
            await clickButton(driver, 'Edit…');
            await openDropdown(driver, 'Grid');
            checkpoint('forward, and the list of this race');
            await pickOption(driver, 'Alt');
            await toggleCheckbox(driver, 'Reverse');
            await clickButton(driver, 'Edit…');
            checkpoint('reverse without a reverse layout warns');
            await choose(driver, 'Grid', 'Main (default)');
            checkpoint('a grid with a reverse layout does not');
            await choose(driver, 'Mode', 'drag');
            await clickButton(driver, 'Edit…');
            checkpoint('drag: only drag grids, seeding, no assists or start');
            await choose(driver, 'Seeding', 'qualifying run');
            await choose(driver, 'Mode', 'circuit (recommended)');
            checkpoint('back to circuit, the pick kept');
            await driver.emit('BeamCompSetupGrids', { grids: [...GRIDS, { name: 'Fresh', race: RACE_SPRINT }] });
            checkpoint('an unasked list keeps the pick');
            await choose(driver, 'Race', 'A Sprint With A Very Long Name That Needs The Marquee');
            checkpoint('another race, its own default');
            await choose(driver, 'Race', 'strip: Drag Strip');
            await clickButton(driver, 'Edit…');
            checkpoint('a strip: drag, its own lanes, no warning');
        },
    },
    'cars, configs, restrictions and car lists': {
        async run(driver, checkpoint) {
            await openPanel(driver, { form: null });
            await choose(driver, 'Car (all)', 'ETK 800 Series');
            checkpoint('a car: its configs asked for');
            await driver.emit('BeamCompSetupCars', { model: 'etk800', configs: ETK_CONFIGS });
            await driver.emit('BeamCompSetupCars', { model: 'covet', configs: COVET_CONFIGS });
            await openDropdown(driver, 'Config');
            checkpoint('its configs');
            await pickOption(driver, '856 ttSport');
            checkpoint('a config');
            await choose(driver, 'Car (all)', 'random');
            await toggleCheckbox(driver, 'Random trim variant');
            await toggleCheckbox(driver, 'Vehicle restrictions');
            await typeInto(driver, 'Max hp', '250');
            await typeInto(driver, 'Max hp/kg', '0.1');
            await typeInto(driver, 'Min kg', '-5');
            await typeInto(driver, 'Max kg', 'x');
            checkpoint('random with caps, an out-of-range and an unreadable one');
            await openDropdown(driver, 'Car list');
            checkpoint('opening the list asks the server again');
            await driver.emit('BeamCompCarLists', { lists: [{ name: 'Street', mode: 'whitelist', cars: ['covet'] }] });
            await pickOption(driver, 'Street (whitelist)');
            checkpoint('a list from the server');
            await driver.emit('BeamCompCarLists', { lists: [] });
            await driver.emit('BeamCompCarLists', {});
            await driver.emit('BeamCompCarLists', { lists: 'broken' });
            checkpoint('the server lost it: named, not dropped');
            await driver.emit('BeamCompCarLists', { lists: [{ name: 'Street', mode: 'whitelist', cars: ['covet'] }] });
            await driver.emit('BeamCompSetupData', { ...SETUP_DATA, carLists: undefined });
            checkpoint('a dataset without lists keeps the known set');
            await choose(driver, 'Car (all)', 'same as host');
            checkpoint('same as host: no config, no restrictions');
            await choose(driver, 'Car (all)', 'keep own');
            checkpoint('keep own: the restrictions as they were');
        },
    },
    'start order, qualifying and the tournament lock': {
        async run(driver, checkpoint) {
            await openPanel(driver, { form: null });
            await choose(driver, 'Start order', 'qualifying');
            checkpoint('qualifying rows');
            await choose(driver, 'Qualifying start', 'last result');
            await typeInto(driver, 'Qualifying length', '12');
            checkpoint('12 minutes, its preset button lit');
            await clickButton(driver, '8');
            checkpoint('a preset button writes the field');
            await typeInto(driver, 'Qualifying length', '31');
            checkpoint('out of range: the box keeps it, the model does not');
            await choose(driver, 'Start order', 'last result');
            await toggleCheckbox(driver, 'Reverse order (handicap)');
            checkpoint('reverse order');
            await choose(driver, 'Mode', 'Points Championship', 1);
            checkpoint('a championship sets the grid');
            await choose(driver, 'Mode', 'Class-Drop', 1);
            checkpoint('so does a class-drop');
        },
    },
    'assist holds and the jump penalty name the defaults they were told': {
        async run(driver, checkpoint) {
            checkpoint('nothing told yet');
            await driver.emit('BeamCompSetupData', SETUP_DATA);
            await toggleCheckbox(driver, 'F1 start (launch yourself)');
            await typeInto(driver, 'Recover hold (sec)', '2');
            checkpoint('GE and the server named them');
            await driver.emit('BeamCompSetupData', { ...SETUP_DATA, serverDefaults: undefined, assistHoldDefault: null });
            checkpoint('the server default is unknown again, the GE one is kept');
            await toggleCheckbox(driver, 'Recover');
            await toggleCheckbox(driver, 'Recover');
            checkpoint('a hidden field keeps its value');
            await driver.emit('BeamCompSetupData', { ...SETUP_DATA, assistHoldDefault: 0, aiDefaults: undefined, assistKeys: undefined });
            checkpoint('a zero default is a default');
        },
    },
    'AI: ticking fields a lineup, the replies fill it, the editor changes one driver': {
        async run(driver, checkpoint, onCleanup) {
            await openPanel(driver, { form: null });
            await toggleCheckbox(driver, 'AI opponents');
            checkpoint('ticked: a lineup rolled');
            await driver.emit('BeamCompAiRoster', rosterReply(0, 'create', ['Old']));
            checkpoint('a stale reply writes nothing');
            await driver.emit('BeamCompAiRoster', rosterReply(1, 'create', POOL_NAMES.slice(0, 4)));
            checkpoint('the lineup');
            await clickButton(driver, 'Edit…', 1);
            checkpoint('the editor');
            await openDropdown(driver, 'Name');
            checkpoint('the free names');
            await pickOption(driver, 'Eli');
            checkpoint('a name picked: its car and color asked for');
            await driver.emit('BeamCompAiRosterName', { index: 0, name: 'Eli', car: 'covet', carLabel: 'Ibishu Covet', color: '0000ff' });
            await driver.emit('BeamCompAiRosterName', { index: 9, name: 'Nobody' });
            checkpoint('the pinned driver');
            await clickButton(driver, 'Roll', 1);
            await driver.emit('BeamCompAiRosterName', { index: 1, name: 'Ada' });
            checkpoint('another name drawn for the second driver');
            await clickButton(driver, 'Change…');
            checkpoint('one driver opened');
            await choose(driver, 'Car', 'ETK 800 Series');
            await driver.emit('BeamCompSetupCars', { model: 'etk800', configs: ETK_CONFIGS });
            await choose(driver, 'Type', '844 (A)');
            checkpoint('car and type picked by hand');
            await clickOn(driver, visible(driver, '.bc-swatches .bc-swatch')[1]);
            onCleanup(stubRandom(driver, [0.1, 0.9, 0.5]));
            await clickButton(driver, 'Roll', 2);
            await clickButton(driver, 'Roll', 3);
            checkpoint('color picked, then type and color rolled');
            await clickButton(driver, 'Roll', 1);
            await driver.emit('BeamCompAiRosterCar', { index: 0, car: 'pessima', carLabel: 'Gavril Pessima' });
            await driver.emit('BeamCompAiRosterCar', { index: 0 });
            checkpoint('another car rolled through GE');
            await choose(driver, 'Car', 'host\'s car');
            checkpoint('the host sentinel: no type');
            await clickButton(driver, 'Done');
            await clickButton(driver, 'Hide');
            checkpoint('closed again');
            await clickButton(driver, 'Edit…', 1);
            await clickButton(driver, 'Roll all');
            checkpoint('Roll all rolls a fresh field');
            await toggleCheckbox(driver, 'AI opponents');
            await driver.emit('BeamCompAiRoster', rosterReply(2, 'create', ['Late']));
            await toggleCheckbox(driver, 'AI opponents');
            checkpoint('a reply after the untick is dropped, the lineup kept and open');
        },
    },
    'the AI count applies on a pause, on blur and on Enter, never on an unreadable number': {
        async run(driver, checkpoint) {
            await openPanel(driver, { form: null });
            await tickAiWithLineup(driver);
            await typeInto(driver, 'Count', '6');
            await driver.advance(499);
            checkpoint('typing waits');
            await driver.advance(1);
            checkpoint('the pause extends the lineup');
            await driver.emit('BeamCompAiRoster', rosterReply(2, 'extend', ['Eli', 'Fay']));
            checkpoint('six drivers');
            await typeInto(driver, 'Count', '2');
            await driver.advance(500);
            checkpoint('fewer drop the tail, nobody asked');
            await driver.emit('BeamCompAiRoster', rosterReply(2, 'extend', ['Gus']));
            checkpoint('an extend in flight during a shrink is retired');
            await typeInto(driver, 'Count', '');
            await driver.advance(500);
            checkpoint('a cleared box does nothing');
            await blurField(driver, 'Count');
            checkpoint('blur puts the real number back');
            await typeInto(driver, 'Count', '99');
            await driver.advance(500);
            checkpoint('out of range does nothing');
            await pressEnter(driver, 'Count');
            checkpoint('Enter puts the real number back');
            await typeInto(driver, 'Count', '3');
            await pressEnter(driver, 'Count');
            await driver.advance(500);
            checkpoint('Enter applies at once, the debounce is cancelled');
            await typeInto(driver, 'Count', '5');
            await toggleCheckbox(driver, 'AI opponents');
            await driver.advance(500);
            checkpoint('unticked before the pause: nothing applies');
        },
    },
    'the AI live settings re-roll the cars, a restore never does': {
        async run(driver, checkpoint) {
            await openPanel(driver, { form: null });
            await tickAiWithLineup(driver, ['Ada', 'Bo', 'Cy']);
            await choose(driver, 'AI car', 'random');
            checkpoint('a random AI car re-rolls the cars');
            await driver.emit('BeamCompAiRoster', { token: 2, mode: 'cars', entries: [{ name: 'Bo', car: 'bx', carLabel: 'bx' }, { name: 'Zed', car: 'covet' }, { name: 'Cy' }] });
            checkpoint('a cars reply matched by name');
            await toggleCheckbox(driver, 'Random trim variant');
            await toggleCheckbox(driver, 'Exclude big vehicles');
            checkpoint('each axis re-rolls');
            await choose(driver, 'Car (all)', 'Ibishu Covet');
            checkpoint('Car (all) re-rolls once, with its config cleared');
            await driver.emit('BeamCompSetupCars', { model: 'covet', configs: COVET_CONFIGS });
            await choose(driver, 'Config', 'Sport');
            await choose(driver, 'AI car', 'default (Ibishu Covet)');
            checkpoint('its config and AI car back on default');
            await choose(driver, 'AI car', 'ETK 800 Series');
            checkpoint('an AI car of their own: the note');
            await choose(driver, 'Preset', 'easy');
            await choose(driver, 'Race', 'Grid Map Circuit');
            checkpoint('settings outside the six roll nothing');
            await driver.emit('BeamCompSetupForm', { form: JSON.stringify({ ...STORED_FORM, aiCar: 'random', carModel: 'covet', aiCount: 3 }) });
            await driver.advance(500);
            checkpoint('a restore with other settings rolls nothing, a restored count waits for the admin');
            await choose(driver, 'Preset', 'easy');
            checkpoint('a pick after the restore compares against the restored settings');
            await driver.emit('BeamCompSetupPresetData', { form: JSON.stringify({ ...STORED_FORM, aiRoster: [] }) });
            checkpoint('a preset with AI and no lineup gets one');
        },
    },
    'the lineup that holds another car than Car (all) forces is named': {
        async run(driver, checkpoint) {
            await openPanel(driver, { form: { ...STORED_FORM, carModel: 'covet', carConfig: 'base' } });
            checkpoint('the tripwire line');
            await choose(driver, 'AI car', 'random');
            checkpoint('an AI car of their own silences it');
        },
    },
    'the vehicle restrictions on the AI lineup are asked for and drawn': {
        async run(driver, checkpoint) {
            await openPanel(driver, { form: null });
            await toggleCheckbox(driver, 'Vehicle restrictions');
            await typeInto(driver, 'Max hp', '200');
            await toggleCheckbox(driver, 'AI opponents');
            const lineup = {
                token: 1, mode: 'create',
                entries: [
                    { name: 'Ada', car: 'etk800:856_ttsport', carLabel: 'ETK', color: 'ff0000' },
                    { name: 'Bo', car: 'covet', carLabel: 'Covet', color: '00ff00' },
                    { name: 'Cy', car: 'etk800', carLabel: 'ETK', color: '0000ff' },
                ],
            };
            await driver.emit('BeamCompAiRoster', lineup);
            await driver.advance(249);
            checkpoint('the question waits');
            await driver.advance(1);
            checkpoint('asked, with the lineup and the policy');
            const asked = limitToken(driver.world);
            await driver.emit('BeamCompAiLimit', { token: asked - 1, entries: [{ name: 'Ada', origin: 'etk800:856_ttsport', breaks: ['maxhp'] }] });
            checkpoint('an old answer is dropped');
            await driver.emit('BeamCompAiLimit', {
                token: asked,
                entries: [
                    { name: 'Ada', origin: 'etk800:856_ttsport', car: 'covet', carLabel: 'Ibishu Covet', typeLabel: 'Base', originLabel: 'ETK 800 Series - 856 ttSport', breaks: ['maxhp'] },
                    { name: 'Bo', origin: 'covet', unmet: true, originLabel: 'Ibishu Covet', breaks: ['maxhp', 'maxkg'] },
                    { name: 'Cy', origin: 'pessima', car: 'bx', breaks: ['maxhp'] },
                ],
            });
            checkpoint('swapped, unmet, and a record for a car the row no longer holds');
            await clickButton(driver, 'Edit…', 1);
            await clickButton(driver, 'Change…');
            checkpoint('the editor names the car he races');
            await choose(driver, 'Car list', 'Street (whitelist)');
            await driver.advance(250);
            await driver.emit('BeamCompAiLimit', {
                token: limitToken(driver.world),
                entries: [{ name: 'Cy', origin: 'etk800', car: 'covet', carLabel: 'Ibishu Covet', typeLabel: 'stock', originLabel: 'ETK 800 Series', breaks: ['list'] }],
            });
            checkpoint('a car list swap');
            await choose(driver, 'AI car', 'ETK 800 Series');
            await driver.emit('BeamCompAiRoster', { token: 2, mode: 'cars', entries: [{ name: 'Ada', car: 'etk800' }, { name: 'Bo', car: 'etk800' }, { name: 'Cy', car: 'etk800' }] });
            await driver.advance(250);
            await driver.emit('BeamCompAiLimit', {
                token: limitToken(driver.world),
                entries: [{ name: 'Ada', origin: 'etk800', car: 'covet', carLabel: 'Ibishu Covet', breaks: ['list'] }],
            });
            checkpoint('the AI car head says it is not on the list');
            await choose(driver, 'Mode', 'Class-Drop', 1);
            checkpoint('a class-drop decides the AI cars: no question');
        },
    },
    'the Tournament section follows the server without eating a pending edit': {
        async run(driver, checkpoint) {
            await openPanel(driver, { form: null });
            await driver.emit('BeamCompSetupCars', { model: 'etk800', configs: ETK_CONFIGS });
            await heardFormats(driver);
            checkpoint('nothing runs');
            await driver.emit('BeamCompChampionship', { active: true, preset: 'linear', order: 'normal', qualiMinutes: 8, raceCount: 2 });
            await driver.advance(700);
            checkpoint('a championship started elsewhere: the section follows');
            await choose(driver, 'Points', 'quadratic (64-32-16…)');
            await driver.emit('BeamCompChampionship', { active: true, preset: 'linear', order: 'normal', qualiMinutes: 8, raceCount: 3 });
            await driver.emit('BeamCompChampionship', { active: true, preset: 'f1', order: 'reversed', raceCount: 0 });
            checkpoint('a pending edit survives a server change');
            await clickButton(driver, 'Reset points');
            await choose(driver, 'Grid order', 'qualifying');
            await typeInto(driver, 'Qualifying length', '9');
            checkpoint('reset, and the championship qualifying');
            await choose(driver, 'Mode', 'Class-Drop', 1);
            checkpoint('the default class ladder');
            await clickButton(driver, 'Cap');
            await typeInto(driver, 'Max hp', '400');
            await clickButton(driver, 'Add class');
            await clickButton(driver, '×', 1);
            checkpoint('a cap class, one added and one removed');
            await choose(driver, 'Car', 'Ibishu Covet');
            await driver.emit('BeamCompSetupCars', { model: 'covet', configs: COVET_CONFIGS });
            await choose(driver, 'Config', 'Sport');
            checkpoint('a class car and its config');
            await clickButton(driver, 'Add class');
            await clickButton(driver, 'Add class');
            await clickButton(driver, 'Add class');
            checkpoint('six classes at most');
            await driver.emit('BeamCompChampionship', { active: false });
            await driver.emit('BeamCompTournament', {
                active: true, ended: false, classCount: 2, raceCount: 1, order: 'pwr',
                classes: [{ car: 'covet:base' }, { maxhp: 150 }],
            });
            checkpoint('a tournament runs: status, pending classes kept');
            await clickButton(driver, 'Reset progress');
            await driver.emit('BeamCompTournament', { active: true, ended: true, winner: 'Ada', classCount: 2, raceCount: 4, classes: [{ car: 'covet:base' }, { maxhp: 150 }] });
            checkpoint('won');
            await choose(driver, 'Race', 'strip: Drag Strip');
            checkpoint('a drag race cannot run in a class-drop');
            await choose(driver, 'Mode', 'off', 1);
            checkpoint('off');
        },
    },
    'the Tournament section is seeded when it has nothing pending': {
        async run(driver, checkpoint) {
            await openPanel(driver, { form: { ...STORED_FORM, tourMode: 'off', tourBase: null } });
            await driver.emit('BeamCompChampionship', { active: false });
            await driver.emit('BeamCompTournament', {
                active: true, classCount: 3, raceCount: 0, order: 'last',
                classes: [{ car: 'etk800:846_340_A' }, { maxpwr: 0.2 }, { car: 'covet' }],
            });
            checkpoint('a running tournament seeds the section');
            await driver.emit('BeamCompTournament', { active: false });
            checkpoint('it ended: the section follows to off');
        },
    },
    'the staged grid: the note, the idle Confirm, and a built request with $$hashKey': {
        async run(driver, checkpoint) {
            await openPanel(driver, { form: { ...STORED_FORM, tourMode: 'classdrop', tourBase: null } });
            await heardFormats(driver);
            await driver.emit('BeamCompRaceMeta', { id: RACE_CIRCUIT, closed: true, defaultLaps: 3 });
            await clickButton(driver, 'Confirm & Build Grid');
            checkpoint('Confirm sends the request');
            const built = JSON.parse(lastArgument(driver.world, 'start_race_from_ui'));
            await driver.emit('BeamCompSetupPhase', { phase: 'staging' });
            await driver.emit('BeamCompSetupBuild', { request: JSON.stringify(built) });
            checkpoint('built from these settings: Confirm idle');
            await typeInto(driver, 'Laps', '4');
            checkpoint('a change: the note and the pulse');
            await typeInto(driver, 'Laps', '5');
            checkpoint('undone: idle again');
            const hashKeyed = JSON.parse(JSON.stringify(built));
            hashKeyed.overrides.ai.roster.forEach((entry, index) => {
                entry.$$hashKey = `object:${index + 30}`;
            });
            hashKeyed.overrides.format.classes[0].$$hashKey = 'object:99';
            hashKeyed.$$hashKey = 'object:1';
            hashKeyed.overrides.$angularOnly = 'ignored';
            await driver.emit('BeamCompSetupBuild', { request: JSON.stringify(hashKeyed) });
            checkpoint('an old request carrying $$hashKey still matches');
            const reordered = { overrides: Object.fromEntries(Object.entries(built.overrides).reverse()), race: built.race };
            await driver.emit('BeamCompSetupBuild', { request: JSON.stringify(reordered) });
            checkpoint('key order does not matter');
            await driver.emit('BeamCompSetupBuild', {});
            checkpoint('nothing known: no claim, Confirm enabled');
            await driver.emit('BeamCompSetupBuild', { request: 'not json' });
            checkpoint('unreadable: no claim');
            await driver.emit('BeamCompSetupBuild', { request: JSON.stringify(built) });
            await driver.emit('BeamCompSetupPhase', {});
            checkpoint('the lobby: no claim, no Start Race');
            await driver.emit('BeamCompSetupPhase', { phase: 'staging' });
            await typeInto(driver, 'Laps', '6');
            await clickButton(driver, 'Confirm & Build Grid');
            checkpoint('Confirm flushes the pending save first');
            await clickButton(driver, 'Start Race');
            checkpoint('Start Race ends the staging and closes');
        },
    },
    'the staged grid makes no claim before the formats are heard': {
        async run(driver, checkpoint) {
            await openPanel(driver);
            await driver.emit('BeamCompSetupPhase', { phase: 'staging' });
            await clickButton(driver, 'Confirm & Build Grid');
            const built = lastArgument(driver.world, 'start_race_from_ui');
            await driver.emit('BeamCompSetupBuild', { request: built });
            checkpoint('no format heard: no claim');
            await driver.emit('BeamCompChampionship', { active: false });
            checkpoint('one heard: still none');
            await driver.emit('BeamCompTournament', { active: false });
            checkpoint('both heard: idle');
        },
    },
    'the lock: a password box until the server unlocks the panel': {
        async run(driver, checkpoint) {
            await driver.emit('BeamCompSetupLock', { locked: true });
            checkpoint('locked');
            await typePassword(driver, 'wrong');
            await keydownEnter(driver, driver.query(PASSWORD));
            checkpoint('Enter sends it and clears the box');
            await driver.emit('BeamCompSetupUnlock', { ok: false, reason: 'wrong', triesLeft: 2 });
            checkpoint('wrong');
            await driver.emit('BeamCompSetupUnlock', { ok: false, reason: 'lockout', wait: 30 });
            checkpoint('lockout');
            await driver.emit('BeamCompSetupUnlock', { ok: false, reason: 'unavailable' });
            checkpoint('no password set');
            await driver.emit('BeamCompSetupUnlock', {});
            checkpoint('no reason given');
            await typePassword(driver, 'it\'s \\ right');
            await clickButton(driver, 'Unlock');
            checkpoint('Unlock sends it escaped');
            await driver.emit('BeamCompSetupUnlock', { ok: true });
            await driver.emit('BeamCompSetupLock', { locked: false });
            checkpoint('unlocked: the panel');
            await driver.emit('BeamCompSetupLock', { locked: true });
            await typePassword(driver, 'half');
            await driver.emit('BeamCompSetupLock', {});
            checkpoint('a lock push without a lock clears the box');
            await driver.emit('BeamCompSetupLock', { locked: true });
            await clickButton(driver, 'Close');
            checkpoint('Close from the lock');
        },
    },
    'the settings menu: race options, a preference, a server switch and the layout reset': {
        async run(driver, checkpoint) {
            await driver.emit('BeamCompSetupData', SETUP_DATA);
            await clickButton(driver, '⚙');
            checkpoint('the menu');
            await toggleCheckbox(driver, 'incl. deprecated');
            await toggleCheckbox(driver, 'Force (ignore mismatch)');
            checkpoint('deprecated races asked for, the menu stays open');
            await toggleCheckbox(driver, 'Show tooltips');
            checkpoint('tooltips off');
            await toggleCheckbox(driver, 'Show tooltips');
            await toggleCheckbox(driver, 'Show driver names');
            checkpoint('the server asked to hide the names');
            await driver.emit('BeamCompNamePolicy', { showDriverNames: true });
            checkpoint('the server answers: still on');
            await driver.emit('BeamCompNamePolicy', { showDriverNames: false });
            await driver.emit('BeamCompSetupData', { ...SETUP_DATA, showDriverNames: undefined });
            checkpoint('a push without the switch reads as on');
            await clickButton(driver, 'Reset UI layout');
            checkpoint('reset sent, the menu closed');
            await clickButton(driver, '⚙');
            await clickOutside(driver);
            checkpoint('an outside click closes it');
            await clickButton(driver, '⚙');
            await openDropdown(driver, 'Race');
            checkpoint('one open dropdown at a time');
            await toggleCheckbox(driver, 'Reverse');
            checkpoint('a click outside every dropdown closes it');
        },
    },
    'the players list and the two reminders': {
        async run(driver, checkpoint) {
            await driver.emit('BeamCompPlayers', {
                players: [
                    { id: 3, name: 'guest4711', temporary: true },
                    { id: 1, name: 'Rene', isYou: true },
                    { id: 2, name: 'Rene', temporary: false },
                    { id: 4, name: 'A player with a very long chosen race name' },
                ],
            });
            checkpoint('everyone, guests marked, my row');
            await clickButton(driver, 'Remind (1)');
            await clickButton(driver, 'Send keys');
            checkpoint('both reminders');
            await driver.emit('BeamCompPlayers', { players: {} });
            await driver.emit('BeamCompPlayers', null);
            checkpoint('nobody: Remind disabled');
        },
    },
    'race control follows the phase': {
        async run(driver, checkpoint) {
            for (const phase of ['lobby', 'spawning', 'staging', 'countdown', 'racing', 'drag', 'finished', '']) {
                await driver.emit('BeamCompSetupPhase', { phase });
                checkpoint(`phase "${phase}"`);
            }
            await driver.emit('BeamCompSetupPhase', { phase: 'racing' });
            await clickButton(driver, 'Cancel race');
            await clickButton(driver, 'End & score');
            checkpoint('cancel and end sent');
        },
    },
    'unmounting flushes a pending save and stops the heartbeat': {
        async run(driver, checkpoint) {
            await driver.emit('BeamCompSetupData', SETUP_DATA);
            await driver.emit('BeamCompSetupForm', {});
            await toggleCheckbox(driver, 'Reverse');
            await driver.advance(300);
            checkpoint('a save pending');
            await driver.unmount();
            checkpoint('unmounted: the save flushed');
            await driver.advance(3000);
            checkpoint('no heartbeat, no second save');
        },
    },
    'hover help on every control': {
        async run(driver, checkpoint) {
            const hoverAll = async label => checkpoint(label, { tips: await hoverEveryTip(driver) });
            await openPanel(driver);
            await driver.emit('BeamCompSetupPresets', { names: ['Friday'] });
            await driver.emit('BeamCompSetupCars', { model: 'etk800', configs: ETK_CONFIGS });
            await driver.emit('BeamCompRaceMeta', { id: RACE_CIRCUIT, closed: true, defaultLaps: 3 });
            await driver.advance(250);
            await driver.emit('BeamCompAiLimit', {
                token: limitToken(driver.world),
                entries: [
                    { name: 'Ada', origin: 'etk800:856_ttsport', car: 'covet', carLabel: 'Ibishu Covet', typeLabel: 'Base', originLabel: 'ETK', breaks: ['maxhp'] },
                    { name: 'Bo', origin: 'host', unmet: true, originLabel: 'host', breaks: ['list'] },
                ],
            });
            await clickButton(driver, 'Edit…', 1);
            await toggleCheckbox(driver, 'F1 start (launch yourself)');
            await clickButton(driver, 'Save');
            await hoverAll('a full panel, collapsed drivers');
            await clickButton(driver, 'Change…');
            await clickButton(driver, 'Load');
            await hoverAll('one driver opened, the preset list open');
            await clickButton(driver, '⚙');
            await hoverAll('the settings menu open');
            await choose(driver, 'Mode', 'Class-Drop', 1);
            await driver.emit('BeamCompTournament', { active: true, classCount: 2, raceCount: 1, classes: [{ car: 'covet' }, { maxhp: 150 }] });
            await hoverAll('a class-drop tournament');
            await choose(driver, 'Mode', 'Points Championship', 1);
            await driver.emit('BeamCompChampionship', { active: true, preset: 'f1', order: 'quali', raceCount: 1 });
            await driver.emit('BeamCompTournament', { active: false });
            await driver.emit('BeamCompSetupPhase', { phase: 'staging' });
            await driver.emit('BeamCompSetupData', { ...SETUP_DATA, assistKeys: {}, aiDefaults: null });
            await hoverAll('a championship while staging, no keys known');
            await choose(driver, 'Race', 'strip: Drag Strip');
            await hoverAll('a drag strip');
            await driver.emit('BeamCompSetupLock', { locked: true });
            await hoverAll('locked');
        },
    },
};

// The tooltip preference lives in localStorage: a fresh jsdom window has none on the Angular side, and the port shares
// Node's one window, so it starts every run from the same absent key.
const TOOLTIP_KEY = 'apps:beamComp.tooltips';

export async function runScenario(mount, scenario, { timers }) {
    globalThis.window.localStorage.removeItem(TOOLTIP_KEY);
    const world = createWorld();
    const driver = await mount({ world, timers });
    const record = recorder(driver);
    const cleanups = [];
    let isMounted = true;
    const unmount = driver.unmount;
    driver.unmount = async () => {
        isMounted = false;
        await unmount();
    };
    try {
        await scenario.run(driver, record.checkpoint, cleanup => cleanups.push(cleanup));
    } finally {
        cleanups.forEach(cleanup => cleanup());
        if (isMounted) {
            await driver.unmount();
        }
    }
    return record.log;
}

// Timer ids as a browser hands them out: numbers. Node's mock clock returns objects, which all stringify to
// "[object Object]", and AngularJS keys its pending timeouts by id ($browser.defer, $timeout.cancel): with two
// timeouts pending, a cancel deletes the shared key and every later cancel silently does nothing, so a debounce the
// original restarts would fire early. The Angular window's timer functions call these at call time (lib/angular.mjs),
// so the original gets numbers while the mock clock still drives every timer.
async function withNumericTimerIds(run) {
    const mock = {
        setTimeout: globalThis.setTimeout,
        clearTimeout: globalThis.clearTimeout,
        setInterval: globalThis.setInterval,
        clearInterval: globalThis.clearInterval,
    };
    const live = new Map();
    let nextId = 1;
    function start(schedule, fn, ms, args, isRepeating) {
        const id = nextId++;
        live.set(id, schedule((...callArgs) => {
            if (!isRepeating) {
                live.delete(id);
            }
            fn(...callArgs);
        }, ms, ...args));
        return id;
    }
    function stop(cancel, id) {
        if (live.has(id)) {
            cancel(live.get(id));
            live.delete(id);
        }
    }
    globalThis.setTimeout = (fn, ms, ...args) => start(mock.setTimeout, fn, ms, args, false);
    globalThis.clearTimeout = id => stop(mock.clearTimeout, id);
    globalThis.setInterval = (fn, ms, ...args) => start(mock.setInterval, fn, ms, args, true);
    globalThis.clearInterval = id => stop(mock.clearInterval, id);
    try {
        return await run();
    } finally {
        Object.assign(globalThis, mock);
    }
}

// Runs one scenario on the Angular original and on the Vue port (served from `vfs`, so a mutation test can hand in a
// changed copy) and fails unless the two transcripts match.
// The original's transcript never changes within a test process, and neither does the port's from unchanged sources:
// the mutation suite runs every check on the real files before it runs it on a mutant.
const originalTranscripts = new Map();
const portTranscripts = new Map();

async function cached(cache, key, isCacheable, record) {
    if (isCacheable && cache.has(key)) {
        return cache.get(key);
    }
    const transcript = await record();
    if (isCacheable) {
        cache.set(key, transcript);
    }
    return transcript;
}

export async function assertParity(name, { timers, vfs }) {
    const scenario = SCENARIOS[name];
    const original = await cached(originalTranscripts, name, true, () => withNumericTimerIds(
        () => runScenario(options => mountAngularApp(APP, options), scenario, { timers })));
    const isUnchanged = !vfs || vfs.overlay.size === 0;
    const port = await cached(portTranscripts, name, isUnchanged,
        () => runScenario(({ world }) => mountVueApp(APP, { world, timers, vfs }), scenario, { timers }));
    assert.ok(original.length > 0, 'the scenario recorded checkpoints');
    for (let index = 0; index < original.length; index++) {
        assert.deepEqual(port[index], original[index], `checkpoint "${original[index].label}"`);
    }
    assert.equal(port.length, original.length, 'the same number of checkpoints');
}
