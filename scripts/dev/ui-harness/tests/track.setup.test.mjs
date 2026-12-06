// The setup panel's part of the track editor (ADR-0069): the two doors (New track…, and Edit track… on a custom track)
// and the AI route row of a custom track, which rides raceRequest() as overrides.trackRoute and only when picked. The
// Angular original has none of it, so these run on the port alone; the parity suite keeps proving that nothing of it
// shows without a custom track and GE's trackEditor flag.

import test from 'node:test';
import assert from 'node:assert/strict';
import { installDom } from '../lib/dom.mjs';
import { createWorld } from '../lib/world.mjs';
import { mountVueApp } from '../lib/vue.mjs';
import {
    choose, clickButton, clickOn, GRIDS, lastArgument, openDropdown, POOL_NAMES, RACE_CIRCUIT, rowByLabel, SETUP_DATA,
    STORED_FORM, toggleCheckbox,
} from './setup.scenarios.mjs';

await installDom();

const LOOP = 'gridmap_v2/custom/Loop';
const BARE = 'gridmap_v2/custom/Bare';

// GE's dataset with the track editor and two custom tracks: Loop with a driven line and the road network as its
// default, Bare without a line although its default names one.
const TRACK_DATA = {
    ...SETUP_DATA,
    trackEditor: true,
    races: [
        ...SETUP_DATA.races,
        { id: LOOP, label: 'Loop', detail: 'custom · circuit · 3 laps · 4 cp · 1.2 km/lap', custom: true, aiRoute: 'road', hasLine: true },
        { id: BARE, label: 'Bare', detail: 'custom · sprint · 3 cp · 0.8 km', custom: true, aiRoute: 'line' },
    ],
};

async function mountPanel(t, { data = TRACK_DATA, form = { ...STORED_FORM, race: LOOP, mode: '', grid: '' } } = {}) {
    t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
    const world = createWorld();
    const app = await mountVueApp('BeamCompSetup', { world, timers: t.mock.timers });
    await app.emit('BeamCompSetupData', data);
    await app.emit('BeamCompAiPool', { names: POOL_NAMES });
    await app.emit('BeamCompSetupGrids', { grids: GRIDS });
    await app.emit('BeamCompSetupForm', { form: JSON.stringify(form) });
    return { app, world };
}

// The small buttons behind the race dropdown on the Race row: the track editor's doors.
function raceRowDoors(app) {
    return [...rowByLabel(app, 'Race').querySelectorAll('button.bc-refresh')];
}

function doorCaptions(app) {
    return raceRowDoors(app).map(button => button.textContent.trim());
}

function routeHead(app) {
    return rowByLabel(app, 'AI route').querySelector('.bc-dd-head').textContent.trim();
}

function hasRouteRow(app) {
    return app.queryAll('.bc-row > span').some(span => span.textContent.trim() === 'AI route');
}

// The AI route verdict GE answered for the current question, or '' when no line stands.
function routeVerdict(app) {
    const line = app.query('.bc-route-verdict');
    return line ? line.textContent.trim() : '';
}

// The panel's AI route question after its debounce, parsed, or null when it asked nothing since `mark`.
async function routeQuestion(t, app, world, mark) {
    t.mock.timers.tick(300);
    await app.settle();
    const prefix = "beamcomp_init.track_route_verdict('";
    const call = world.lua.slice(mark).reverse().find(line => line.startsWith(prefix));
    return call ? JSON.parse(call.slice(prefix.length, -2).replace(/\\(['\\])/g, '$1')) : null;
}

// The overrides Confirm & Build Grid sends now.
async function confirmedOverrides(app) {
    await clickButton(app, 'Confirm & Build Grid');
    return JSON.parse(lastArgument(app.world, 'start_race_from_ui')).overrides;
}

test('without GE\'s trackEditor flag the panel shows no door to the track editor', async t => {
    const { app } = await mountPanel(t, { data: SETUP_DATA, form: { ...STORED_FORM, race: LOOP } });
    assert.deepEqual(doorCaptions(app), []);
    assert.ok(!hasRouteRow(app));
    await app.unmount();
});

test('the doors sit behind the race dropdown like the grid row\'s Edit…: New… always, Edit… on a custom track', async t => {
    const { app, world } = await mountPanel(t, { form: STORED_FORM });
    assert.deepEqual(doorCaptions(app), ['New…'], 'a game race has no track to edit');
    const gridEdit = [...rowByLabel(app, 'Grid').querySelectorAll('button')].find(button => button.textContent.trim() === 'Edit…');
    assert.equal(raceRowDoors(app)[0].className, gridEdit.className, 'styled exactly like the grid row\'s Edit…');
    assert.equal(app.queryAll('.bc-track-actions').length, 0, 'no row of its own any more');
    await clickButton(app, 'New…');
    assert.equal(world.lua.at(-1), "beamcomp_init.open_track_editor('')");
    await choose(app, 'Race', 'Loop');
    assert.deepEqual(doorCaptions(app), ['New…', 'Edit…']);
    await clickOn(app, raceRowDoors(app)[1]);
    assert.equal(world.lua.at(-1), `beamcomp_init.open_track_editor('${LOOP}')`);
    await app.unmount();
});

test('the AI route row shows for a custom track only, preset to the track\'s default, and sends nothing then', async t => {
    const { app } = await mountPanel(t);
    assert.equal(routeHead(app), 'road network (track default)');
    assert.ok(!('trackRoute' in await confirmedOverrides(app)), 'absent means the track\'s default');
    await choose(app, 'Race', 'Grid Map Circuit');
    assert.ok(!hasRouteRow(app), 'a game race has no AI route row');
    await app.unmount();
});

test('a picked route rides the request; picking the default again takes the override back', async t => {
    const { app } = await mountPanel(t);
    await choose(app, 'AI route', 'driven line');
    assert.equal(routeHead(app), 'driven line');
    assert.equal((await confirmedOverrides(app)).trackRoute, 'line');
    await choose(app, 'AI route', 'road network (track default)');
    assert.ok(!('trackRoute' in await confirmedOverrides(app)));
    await app.unmount();
});

test('a track without a driven line greys it out, and its default falls back to the road network', async t => {
    const { app } = await mountPanel(t, { form: { ...STORED_FORM, race: BARE, mode: '', grid: '' } });
    assert.equal(routeHead(app), 'road network (track default)');
    await openDropdown(app, 'AI route');
    const options = app.queryAll('.bc-dd-list .bc-dd-opt');
    assert.deepEqual(options.map(option => option.textContent.trim()), ['road network (track default)', 'driven line']);
    assert.ok(options[1].classList.contains('bc-dd-off'));
    assert.ok(!options[0].classList.contains('bc-dd-off'));
    options[1].dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    await app.settle();
    assert.equal(routeHead(app), 'road network (track default)', 'a grey option cannot be picked');
    await app.unmount();
});

test('a pick belongs to its track: another race clears it', async t => {
    const { app } = await mountPanel(t);
    await choose(app, 'AI route', 'driven line');
    await choose(app, 'Race', 'Bare');
    await choose(app, 'Race', 'Loop');
    assert.equal(routeHead(app), 'road network (track default)');
    assert.ok(!('trackRoute' in await confirmedOverrides(app)));
    await app.unmount();
});

test('without AI in the race the route is neither shown nor sent', async t => {
    const { app } = await mountPanel(t);
    await choose(app, 'AI route', 'driven line');
    await toggleCheckbox(app, 'AI opponents');
    assert.ok(!hasRouteRow(app));
    const overrides = await confirmedOverrides(app);
    assert.ok(!('ai' in overrides) && !('trackRoute' in overrides));
    await app.unmount();
});

test('the race list shows a custom track with its gray detail line', async t => {
    const { app } = await mountPanel(t, { form: { ...STORED_FORM, race: RACE_CIRCUIT } });
    await openDropdown(app, 'Race');
    const loop = app.queryAll('.bc-dd-list .bc-dd-opt').find(option => option.textContent.includes('Loop'));
    assert.equal(loop.querySelector('.bc-race-facts').textContent.trim(), 'custom · circuit · 3 laps · 4 cp · 1.2 km/lap');
    await app.unmount();
});

test('a custom track with AI asks GE for its AI route and shows the answer under the AI route row', async t => {
    const { app, world } = await mountPanel(t);
    const asked = await routeQuestion(t, app, world, 0);
    assert.deepEqual({ ...asked, token: undefined },
        { race: LOOP, direction: 'forward', mode: '', trackRoute: '', token: undefined },
        'what Confirm would send now');
    assert.equal(routeVerdict(app), '', 'nothing before the answer');
    await app.emit('BeamCompTrackRoute', { token: asked.token - 1, text: 'AI: the road network all the way.' });
    assert.equal(routeVerdict(app), '', 'an answer to an older question is not shown');
    const text = 'AI: the road network, straight from CP 1 to CP 2.';
    await app.emit('BeamCompTrackRoute', { token: asked.token, text });
    assert.equal(routeVerdict(app), text);
    const line = app.query('.bc-route-verdict');
    assert.equal(line.previousElementSibling.querySelector(':scope > span').textContent.trim(), 'AI route',
        'right under the AI route row');
    await app.unmount();
});

test('the question follows the direction, the mode and the picked route, and the old answer goes', async t => {
    const { app, world } = await mountPanel(t);
    let asked = await routeQuestion(t, app, world, 0);
    await app.emit('BeamCompTrackRoute', { token: asked.token, text: 'AI: the road network all the way.' });
    let mark = world.lua.length;
    await toggleCheckbox(app, 'Reverse');
    assert.equal(routeVerdict(app), '', 'the old answer goes with the question');
    asked = await routeQuestion(t, app, world, mark);
    assert.equal(asked.direction, 'reverse');
    mark = world.lua.length;
    await choose(app, 'AI route', 'driven line');
    asked = await routeQuestion(t, app, world, mark);
    assert.equal(asked.trackRoute, 'line');
    await app.unmount();
});

test('a game race or a race without AI asks nothing and shows no AI route line', async t => {
    const { app, world } = await mountPanel(t, { form: { ...STORED_FORM, race: RACE_CIRCUIT } });
    assert.equal(await routeQuestion(t, app, world, 0), null, 'a game race');
    await choose(app, 'Race', 'Loop');
    const asked = await routeQuestion(t, app, world, 0);
    await app.emit('BeamCompTrackRoute', { token: asked.token, text: 'AI: straight from gate to gate.' });
    assert.equal(routeVerdict(app), 'AI: straight from gate to gate.');
    const mark = world.lua.length;
    await toggleCheckbox(app, 'AI opponents');
    assert.equal(await routeQuestion(t, app, world, mark), null, 'no AI, no question');
    assert.equal(routeVerdict(app), '', 'and no line');
    await app.unmount();
});
