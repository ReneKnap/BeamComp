// Checks of the car pictures in the setup panel (feature setup-car-pictures, ADR-0068 amendment 2026-12-22): the seven
// pickers of a car or its configuration open as picture tiles with a search, and the closed rows show the picture of the
// choice. The Angular original has none of it, so these run on the port alone; the parity suite still compares the
// pickers' names, order, marked choice and GE calls (setup.scenarios.mjs tileStates).
//
// jsdom has no layout and never intersects anything: the observer is a fake these checks report ranges through, and
// sizes are stubbed where a check needs one. What the tiles look like needs a real Chrome or the game.
// Plain functions taking { timers, vfs }, so the mutation suite can run them against changed copies.

import assert from 'node:assert/strict';
import { createVfs } from '../lib/vfs.mjs';
import { createWorld } from '../lib/world.mjs';
import { loadUiModule, loadVue, mountVueApp } from '../lib/vue.mjs';
import {
    choose, clickButton, clickOn, clickOutside, GRIDS, lastArgument, openDropdown, pickOption, POOL_NAMES, rowByLabel,
    SETUP_DATA, snapshot, STORED_FORM,
} from './setup.scenarios.mjs';

const SHARED = '/ui/modules/apps/BeamCompShared';

const ETK = '/vehicles/etk800/default.jpg';
const ETK_SPORT = '/vehicles/etk800/856_ttsport.jpg';
const ETKC = '/vehicles/etkc/default.png';
const COVET = '/vehicles/covet/default.jpg';
const COVET_SPORT = '/vehicles/covet/sport.jpg';

// The Pessima and the 844 (A) have no picture.
const CARS = [
    { model: 'etk800', label: 'ETK 800 Series', picture: ETK },
    { model: 'etkc', label: 'ETK K Series', picture: ETKC },
    { model: 'covet', label: 'Ibishu Covet', picture: COVET },
    { model: 'pessima', label: 'Ibishu Pessima' },
];
const CAR_NAMES = CARS.map(car => car.label);
const ETK_CONFIGS = [{ config: '844_150_A', name: '844 (A)' }, { config: '856_ttsport', name: '856 ttSport', picture: ETK_SPORT }];
const COVET_CONFIGS = [{ config: 'base', name: 'Base', picture: '/vehicles/covet/base.jpg' }, { config: 'sport', name: 'Sport', picture: COVET_SPORT }];

const FORM = { ...STORED_FORM, carModel: 'etk800', carConfig: '856_ttsport', tourMode: 'classdrop' };

// ----- The panel with a fake observer -------------------------------------------------------------------------------

class FakeObserver {
    static made = [];

    constructor(callback, options) {
        Object.assign(this, { callback, options, watched: new Set(), isLive: true });
        FakeObserver.made.push(this);
    }

    observe(element) {
        this.watched.add(element);
    }

    unobserve(element) {
        this.watched.delete(element);
    }

    disconnect() {
        this.watched.clear();
        this.isLive = false;
    }

    report(elements, isIntersecting) {
        this.callback(elements.map(target => ({ target, isIntersecting })), this);
    }
}

async function withFakeObserver(run) {
    const real = globalThis.IntersectionObserver;
    FakeObserver.made = [];
    globalThis.IntersectionObserver = FakeObserver;
    try {
        await run();
    } finally {
        globalThis.IntersectionObserver = real;
    }
}

// `run` with some of HTMLElement's sizes answered by `sizes` (name -> element => number or false).
async function withSizes(sizes, run) {
    const proto = globalThis.window.HTMLElement.prototype;
    const own = Object.keys(sizes).map(name => [name, Object.getOwnPropertyDescriptor(proto, name)]);
    for (const [name, read] of Object.entries(sizes)) {
        Object.defineProperty(proto, name, { configurable: true, get() { return read(this) || 0; } });
    }
    try {
        await run();
    } finally {
        for (const [name, descriptor] of own) {
            delete proto[name];
            if (descriptor) {
                Object.defineProperty(proto, name, descriptor);
            }
        }
    }
}

async function withPanel({ timers, vfs, form = FORM, cars = CARS }, run) {
    await withFakeObserver(async () => {
        const app = await mountVueApp('BeamCompSetup', { world: createWorld(), timers, vfs });
        await app.emit('BeamCompSetupData', { ...SETUP_DATA, cars });
        await app.emit('BeamCompAiPool', { names: POOL_NAMES });
        await app.emit('BeamCompSetupGrids', { grids: GRIDS });
        await app.emit('BeamCompSetupForm', { form: JSON.stringify(form) });
        await app.emit('BeamCompSetupCars', { model: 'etk800', configs: ETK_CONFIGS });
        await app.emit('BeamCompSetupCars', { model: 'covet', configs: COVET_CONFIGS });
        // Always: a panel a failed check left behind would answer the next check's clicks.
        try {
            await run(app);
        } finally {
            await app.unmount();
        }
    });
}

function namesOf(app, selector) {
    return app.queryAll(selector).map(element => element.textContent.trim());
}

function tileOf(app, name) {
    const tile = app.queryAll('.bc-tile').find(candidate => candidate.textContent.trim() === name);
    assert.ok(tile, `a tile "${name}"`);
    return tile;
}

function pictureIn(element) {
    const image = element.querySelector('img');
    return image ? image.getAttribute('src') : null;
}

// The second Edit… is the AI lineup's, the first one the grid's.
async function openLineup(app) {
    await clickButton(app, 'Edit…', 1);
}

function headPicture(app, label, index = 0) {
    return pictureIn(rowByLabel(app, label, index).querySelector('.bc-dd-head'));
}

function observer() {
    return FakeObserver.made.at(-1);
}

async function reportAll(app, isIntersecting = true) {
    observer().report(app.queryAll('.bc-tile'), isIntersecting);
    await app.settle();
}

async function search(app, text) {
    const field = app.query('.bc-tiles-search input');
    field.value = text;
    field.dispatchEvent(new globalThis.window.Event('input', { bubbles: true }));
    await app.settle();
}

// ----- The checks ---------------------------------------------------------------------------------------------------

// R1, R3: the seven pickers, each with its text choices on top and its cars or configurations as tiles.
export async function assertPickersAreTiles({ timers, vfs } = {}) {
    await withPanel({ timers, vfs }, async app => {
        const configs = ['844 (A)', '856 ttSport'];
        const pickers = [
            ['Car (all)', 0, ['keep own', 'random', 'same as host'], CAR_NAMES],
            ['Config', 0, [], ['default', ...configs]],
            ['Car', 0, ['keep own', 'random'], CAR_NAMES],
            ['Config', 1, [], ['stock', 'Base', 'Sport']],
            ['AI car', 0, ['default (ETK 800 Series)', 'random', 'same as host'], CAR_NAMES],
        ];
        for (const [label, index, plain, tiles] of pickers) {
            await openDropdown(app, label, index);
            assert.equal(app.queryAll('.bc-dd-list').length, 0, `${label}: no list of names`);
            assert.ok(rowByLabel(app, label, index).querySelector('.bc-tiles'), `${label}: tiles under its own row`);
            assert.deepEqual(namesOf(app, '.bc-tile-plain'), plain, `${label}: the text choices`);
            assert.deepEqual(namesOf(app, '.bc-tile'), tiles, `${label}: the tiles`);
        }
        await openLineup(app);
        await clickButton(app, 'Change…');
        const [car, type] = app.queryAll('.bc-roster-entry .bc-pick');  // the driver Change… opened
        await clickOn(app, car.querySelector('.bc-dd-head'));
        assert.deepEqual(namesOf(app, '.bc-tile-plain'), ["host's car"], 'lineup car: the text choice');
        assert.deepEqual(namesOf(app, '.bc-tile'), CAR_NAMES, 'lineup car: the tiles');
        await clickOn(app, type.querySelector('.bc-dd-head'));
        assert.deepEqual(namesOf(app, '.bc-tile'), ['stock', ...configs], 'lineup type: the tiles');
        await openDropdown(app, 'Race');
        assert.equal(app.queryAll('.bc-tiles').length, 0, 'any other dropdown has no tiles');
        assert.ok(app.query('.bc-dd-list'), 'and is the list it was');
    });
}

// R2, R4: every entry its own picture above its full name; without one, or with one that does not load, the name alone.
export async function assertTilePictures({ timers, vfs } = {}) {
    await withPanel({ timers, vfs }, async app => {
        await openDropdown(app, 'Car (all)');
        await reportAll(app);
        assert.deepEqual(app.queryAll('.bc-tile').map(pictureIn), [ETK, ETKC, COVET, null], 'each car its own');
        const tile = tileOf(app, 'ETK K Series');
        tile.querySelector('img').dispatchEvent(new globalThis.window.Event('error'));
        await app.settle();
        assert.equal(pictureIn(tile), null, 'a picture that does not load is taken out');
        assert.ok(tile.querySelector('.bc-tile-picture'), 'the tile keeps its picture box, so its size');
        assert.deepEqual(namesOf(app, '.bc-tile'), CAR_NAMES, 'and every name stands');
        await openDropdown(app, 'Config');
        await reportAll(app);
        assert.deepEqual(app.queryAll('.bc-tile').map(pictureIn), [ETK, null, ETK_SPORT],
            'the default shows the model, a configuration its own');
    });
}

// R5: the search.
export async function assertSearch({ timers, vfs } = {}) {
    await withPanel({ timers, vfs }, async app => {
        const before = globalThis.document.activeElement;
        await openDropdown(app, 'Car (all)');
        assert.equal(globalThis.document.activeElement, before, 'the field does not take the focus');
        await search(app, 'etk');
        assert.deepEqual(namesOf(app, '.bc-tile, .bc-tile-plain'), ['ETK 800 Series', 'ETK K Series'], 'part of a name');
        await search(app, '  SERIES 80 ');
        assert.deepEqual(namesOf(app, '.bc-tile'), ['ETK 800 Series'], 'every word, in any order and case');
        assert.ok(!app.texts().includes('No match.'), 'a hit says nothing');
        await search(app, 'etk covet');
        assert.deepEqual(namesOf(app, '.bc-tile, .bc-tile-plain'), [], 'one word that fits is not enough');
        assert.ok(app.texts().includes('No match.'), 'no hit says so');
        await search(app, 'host');
        assert.deepEqual(namesOf(app, '.bc-tile-plain'), ['same as host'], 'the text choices are searched too');
        await search(app, 'covet');
        await pickOption(app, 'Ibishu Covet');
        assert.equal(app.query('.bc-tiles'), null, 'a pick closes the tiles');
        await openDropdown(app, 'Car (all)');
        assert.equal(app.query('.bc-tiles-search input').value, '', 'the next opening starts empty');
        assert.equal(app.queryAll('.bc-tile').length, CARS.length, 'with every car');
    });
}

// R5: the field pauses the game keys through the panel's guard, and lets go when the tiles close.
export async function assertSearchGuarded({ timers, vfs } = {}) {
    await withPanel({ timers, vfs }, async app => {
        const count = what => (app.world.textInput || []).filter(record => record === `${what} text`).length;
        const [mounted, unmounted] = [count('mounted'), count('unmounted')];
        await openDropdown(app, 'Car (all)');
        assert.equal(count('mounted'), mounted + 1, 'the search field is guarded');
        await clickOutside(app);
        assert.equal(app.query('.bc-tiles'), null, 'a click beside the tiles closes them');
        assert.equal(count('unmounted'), unmounted + 1, 'and the guard lets go');
    });
}

// R6: the closed rows.
export async function assertClosedRows({ timers, vfs } = {}) {
    await withPanel({ timers, vfs }, async app => {
        assert.equal(headPicture(app, 'Car (all)'), ETK);
        assert.equal(headPicture(app, 'Config'), ETK_SPORT);
        assert.equal(headPicture(app, 'Car'), COVET, 'a class car');
        assert.equal(headPicture(app, 'Config', 1), COVET_SPORT, 'a class configuration');
        assert.equal(headPicture(app, 'AI car'), ETK, 'default is the car Car (all) forces');
        await choose(app, 'Config', '844 (A)');
        assert.equal(headPicture(app, 'Config'), null, 'no picture, only the name');
        await choose(app, 'AI car', 'Ibishu Covet');
        assert.equal(headPicture(app, 'AI car'), COVET);
        await choose(app, 'Car (all)', 'random');
        assert.equal(headPicture(app, 'Car (all)'), null, 'random is no car');
    });
}

// R6: the lineup's closed entries show the car the driver races, a replacement by the vehicle limit included.
export async function assertLineupPictures({ timers, vfs } = {}) {
    await withPanel({ timers, vfs, form: { ...FORM, tourMode: 'off' } }, async app => {
        await openLineup(app);
        // The car line of an entry is the one with his color.
        const cars = () => app.queryAll('.bc-roster-carshown').filter(span => span.querySelector('.bc-swatch')).map(pictureIn);
        assert.deepEqual(cars(), [ETK_SPORT, null], "his own configuration; the host's car is not known");
        await app.advance(250);
        const { token } = JSON.parse(lastArgument(app.world, 'limit_ai_lineup'));
        await app.emit('BeamCompAiLimit', { token, entries: [{
            name: 'Ada', origin: 'etk800:856_ttsport', car: 'covet:sport', carLabel: 'Ibishu Covet', typeLabel: 'Sport',
            originLabel: 'ETK 800 Series', breaks: ['maxhp'], picture: COVET_SPORT,
        }] });
        assert.deepEqual(cars(), [COVET_SPORT, null], 'the replacement');
    });
}

// R7: the choice is marked and stands in the middle of the visible part on opening.
export async function assertChoiceShown({ timers, vfs } = {}) {
    const sizes = {
        offsetTop: element => element.classList.contains('sel') && 900,
        offsetHeight: element => element.classList.contains('bc-tile') && 100,
        clientHeight: element => element.classList.contains('bc-tiles-scroll') && 400,
    };
    await withSizes(sizes, () => withPanel({ timers, vfs, form: { ...FORM, carModel: 'covet', carConfig: '' } }, async app => {
        await openDropdown(app, 'Car (all)');
        assert.deepEqual(namesOf(app, '.bc-tiles .sel'), ['Ibishu Covet']);
        assert.equal(app.query('.bc-tiles-scroll').scrollTop, 750);
        await search(app, 'series');
        assert.equal(app.query('.bc-tiles-scroll').scrollTop, 0, 'a search starts at its first hit');
    }));
}

// R8: the box is as high as the panel has room for, never higher.
export async function assertBoxFitsPanel({ timers, vfs } = {}) {
    for (const [area, expected] of [[200, '162px'], [2000, '560px']]) {
        const sizes = {
            clientHeight: element => element.classList.contains('bc-setup-scroll') && area,
            offsetHeight: element => element.classList.contains('bc-row') && 30,
        };
        await withSizes(sizes, () => withPanel({ timers, vfs }, async app => {
            await openDropdown(app, 'Car (all)');
            assert.equal(app.query('.bc-tiles').style.maxHeight, expected, `in ${area} px`);
        }));
    }
}

// R9: only tiles in or near the visible part hold a picture.
export async function assertOnlyNearPictures({ timers, vfs } = {}) {
    await withPanel({ timers, vfs }, async app => {
        await openDropdown(app, 'Car (all)');
        const images = () => app.queryAll('.bc-tiles img').length;
        assert.equal(images(), 0, 'nothing is loaded before its tile is reported near');
        assert.equal(observer().options.root, app.query('.bc-tiles-scroll'), 'near means near in the tiles\' own scroll box');
        assert.equal(observer().watched.size, CARS.length, 'every tile is watched');
        const etk = tileOf(app, 'ETK 800 Series');
        observer().report([etk], true);
        await app.settle();
        assert.equal(images(), 1, 'the near one');
        assert.equal(pictureIn(etk), ETK);
        observer().report([etk], false);
        observer().report([tileOf(app, 'Ibishu Covet')], true);
        await app.settle();
        assert.deepEqual(app.queryAll('.bc-tiles img').map(image => image.getAttribute('src')), [COVET],
            'a tile that leaves drops its picture');
        await search(app, 'etk');
        assert.equal(observer().watched.size, 2, 'a tile the search takes away is no longer watched');
        await search(app, '');
        assert.equal(images(), 0, 'and comes back without a picture until it is near again');
        const last = observer();
        await clickOutside(app);
        assert.equal(last.isLive, false, 'closing stops the watching');
    });
}

// R10: pictures reach nothing the panel sends.
export async function assertNothingSent({ timers, vfs } = {}) {
    const sent = [];
    for (const cars of [CARS, CARS.map(({ model, label }) => ({ model, label }))]) {
        await withPanel({ timers, vfs, cars }, async app => {
            await choose(app, 'Car (all)', 'Ibishu Covet');
            await app.emit('BeamCompSetupCars', { model: 'covet', configs: COVET_CONFIGS });
            await choose(app, 'Config', 'Sport');
            await choose(app, 'AI car', 'ETK K Series');
            await clickButton(app, 'Confirm & Build Grid');
            const request = JSON.parse(lastArgument(app.world, 'start_race_from_ui'));
            assert.ok(JSON.stringify(request).includes('covet'), 'the picked car rides the request');
            sent.push(app.world.lua.slice());
        });
    }
    assert.ok(sent[0].every(line => !line.includes('/vehicles/') && !line.includes('picture')), 'no picture in any call');
    assert.deepEqual(sent[0], sent[1], 'the same calls with and without pictures');
}

// Hover help of the row does not cover its open tiles.
export async function assertTilesKeepHelpAway({ timers, vfs } = {}) {
    await withPanel({ timers, vfs }, async app => {
        const row = rowByLabel(app, 'Car (all)');
        const isHelpShown = async () => {
            row.dispatchEvent(new globalThis.window.MouseEvent('mouseenter', { bubbles: false }));
            await app.advance(1200);
            const box = app.query('.bc-setup > .bc-tip');
            const isShown = !!box && box.style.display === 'block';
            row.dispatchEvent(new globalThis.window.MouseEvent('mouseleave', { bubbles: false }));
            await app.settle();
            return isShown;
        };
        assert.equal(await isHelpShown(), true, 'closed: the help shows');
        await openDropdown(app, 'Car (all)');
        assert.equal(await isHelpShown(), false, 'open: it stays away');
    });
}

// The grid knows nothing of cars or of the panel: it stands alone on entries of any kind.
export async function assertGridStandsAlone({ vfs = createVfs() } = {}) {
    for (const file of ['TileGrid.vue', 'TilePicture.vue']) {
        const imports = [...vfs.read(`${SHARED}/${file}`).matchAll(/(?:from|import) '([^']+)'/g)].map(match => match[1]);
        assert.deepEqual(imports.filter(target => target !== 'vue' && !target.startsWith('./')), [], `${file}: nothing from an app`);
    }
    await withFakeObserver(async () => {
        const Vue = await loadVue();
        const { default: TileGrid } = await loadUiModule(`${SHARED}/TileGrid.vue`, { world: createWorld(), vfs });
        const host = globalThis.document.body.appendChild(globalThis.document.createElement('div'));
        const picked = [];
        const app = Vue.createApp(TileGrid, {
            entries: [{ v: 7, label: 'Traffic cone', picture: '/cone.png' }, { v: 8, label: 'Tyre wall' }],
            selected: 8,
            typingGuard: {},
            onPick: value => picked.push(value),
        });
        app.mount(host);
        await Vue.nextTick();
        const tiles = [...host.querySelectorAll('.bc-tile')];
        assert.deepEqual(tiles.map(tile => tile.textContent.trim()), ['Traffic cone', 'Tyre wall']);
        assert.ok(tiles[1].classList.contains('sel'));
        tiles[0].click();
        assert.deepEqual(picked, [7], 'a pick hands back the entry\'s own value');
        app.unmount();
        host.remove();
    });
}

// The parity suite reads an open tile box back as the list it replaced (setup.scenarios.mjs tileStates): one box, then
// one option with its label per entry, the choice marked, nothing for what only the tiles have.
export async function assertParityReading({ timers, vfs } = {}) {
    await withPanel({ timers, vfs }, async app => {
        const closed = snapshot(app);
        await openDropdown(app, 'Car (all)');
        const option = chosen => [`div.bc-dd-opt${chosen ? '.sel' : ''}`, 'span.bc-fit-clip', 'span.bc-fit-text'];
        const added = snapshot(app).slice();
        const at = added.indexOf('div.bc-dd-list');
        const box = added.splice(at, 1 + 3 * (3 + CARS.length));
        assert.deepEqual(box, ['div.bc-dd-list', ...[0, 1, 2, 3, 4, 5, 6].flatMap(index => option(index === 3))]);
        assert.deepEqual(added, closed, 'and nothing else changed');
    });
}
