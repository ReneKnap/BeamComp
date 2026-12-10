// Checks of the Vue race HUD that a parity scenario cannot make: the pure functions input by input against the
// Angular originals, the mount line, the hook guard, the stylesheet moved verbatim, the listeners released, and
// the promises that live in the source (no watchers over the payload, no invisible title=, the frame warning). Plain
// functions taking { vfs }, so the normal suite runs them on the real files and the mutation suite on changed
// copies (and expects them to fail).

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createVfs, appFolderPath, REPO_DIR } from '../lib/vfs.mjs';
import { createWorld } from '../lib/world.mjs';
import { loadUiModule, mountVueApp } from '../lib/vue.mjs';
import { angularOriginal } from '../lib/angular.mjs';
import { APP, COUNTDOWN, HEARTBEAT, HUD, MOUNT_LINE, NOTICE } from './hud.scenarios.mjs';

const FOLDER = `/ui/modules/apps/${APP}`;
// The base of part 1, whose Angular apps are the behaviour contract of the migration (lib/angular.mjs PARITY_REF).
const ANGULAR_BASE = '40e226d';

function hudSources() {
    return fs.readdirSync(appFolderPath(APP)).filter(file => /\.(vue|js)$/.test(file) && file !== 'app.js');
}

// Mount the HUD with the console captured (its reporter writes there), run `check`, and unmount whatever happens: a
// HUD left mounted keeps its heartbeat interval, which would keep the test process alive.
async function withHud(vfs, check) {
    const world = createWorld();
    const lines = [];
    const original = console.info;
    console.info = (...args) => lines.push(args.join(' '));
    let app = null;
    try {
        app = await mountVueApp(APP, { world, vfs });
        return await check({ app, world, lines });
    } finally {
        console.info = original;
        if (app) {
            await app.unmount();
        }
    }
}

// ---- the pure functions -------------------------------------------------------------------------------------------

const PURE_NAMES = [
    'formatTime', 'formatDelta', 'formatReaction', 'formatInterval', 'formatLeaderGap', 'intervalLabel',
    'formatSeconds', 'formatDuration', 'formatStaging', 'formatAfk', 'computeSizeBucket', 'qualiBoard',
    'qualiQueueSorted', 'qualiStatusText', 'qualiRowTime', 'qualiLapCell', 'qualiResultCell', 'findLocalEntry',
    'windowLiveEntries', 'dragSeconds', 'dragSpeed', 'dragTreeColumns', 'dragTimeslip', 'dragRounds',
    'buildDragView', 'dragReached',
];

// The Angular HUD keeps them as locals of its directive factory: the factory's body, from its first line to the
// `return {` of the directive definition, is evaluated on its own and hands them out.
function angularPureFunctions() {
    const source = angularOriginal(APP, 'app.js').replace(/\r\n/g, '\n');
    const head = 'function ($timeout, $interval) {';
    const start = source.indexOf(head);
    const end = source.indexOf('\n  return {\n    templateUrl');
    assert.ok(start > 0 && end > start, 'the directive factory was found in app.js');
    return new Function(`${source.slice(start + head.length, end)}\nreturn { ${PURE_NAMES.join(', ')} };`)();
}

async function portPureFunctions(vfs) {
    const load = file => loadUiModule(`${FOLDER}/${file}`, { world: createWorld(), vfs });
    return Object.assign({}, ...await Promise.all(['format.js', 'standings.js', 'drag.js'].map(load)));
}

const NUMBERS = [
    -3725.4, -130.5, -61, -60, -59.999, -1.005, -0.004, -0, 0, 0.004, 0.005, 1.005, 9.5, 9.995, 9.999, 59.994,
    59.995, 59.999, 60, 61.25, 69.5, 83.4, 599.999, 3599.5, 3600, 3725.4, 86399.9, Number.NaN, Number.POSITIVE_INFINITY,
];
const NOT_NUMBERS = [undefined, null, '12', true, {}];

function field(size, localIndex, extra = () => ({})) {
    return Array.from({ length: size }, (_, i) => ({
        id: `s${i}`, position: i + 1, name: `D${i}`, isLocal: i === localIndex, ...extra(i),
    }));
}

const DRAG_TIMERS = [
    { id: 'r', kind: 'distance', distance: 0.2, label: 'Reaction' },
    { id: 'a', kind: 'distance', distance: 18.288, short: '60 ft', label: '60 feet' },
    { id: 'b', kind: 'distance', distance: 201.168, label: '1/8 mile' },
    { id: 's', kind: 'speed', label: 'Trap speed' },
    { id: 'x', kind: 'other', label: 'Ignored' },
];

function heat(seq, entrants, extra = {}) {
    return { heat: seq, seq, label: `Heat ${seq}`, entrants, ...extra };
}

const MINE = { id: 1, name: 'Carla', mine: true, laneName: 'Left' };
const THEIRS = { id: 'ai:2', name: 'AI 2', laneName: 'Right' };

// [function name, argument list] for every input the comparison runs.
function pureCases() {
    const cases = [];
    const add = (name, ...args) => cases.push([name, args]);
    for (const name of ['formatTime', 'formatDelta', 'formatReaction', 'formatSeconds', 'formatDuration', 'formatStaging', 'formatAfk']) {
        [...NUMBERS, ...NOT_NUMBERS].forEach(value => add(name, value));
    }
    ['self', 'ahead', 'leader', undefined, 'other'].forEach(mode => add('intervalLabel', mode));
    for (const dnf of [false, true]) {
        for (const cp of [undefined, -3, -1, -0.5, 0, 0.5, 1, 2]) {
            for (const time of [undefined, -65.4, -1.2, 0, 3.2, 61]) {
                add('formatInterval', { dnf, checkpoint: 4, count: 12, cpInterval: cp, interval: time });
                add('formatLeaderGap', { cpGap: cp, gap: time });
            }
        }
    }
    for (let size = 0; size <= 12; size++) {
        for (let local = -1; local < size; local++) {
            add('windowLiveEntries', field(size, local));
            add('findLocalEntry', field(size, local));
        }
    }
    add('windowLiveEntries', undefined);
    add('findLocalEntry', undefined);
    for (const size of [0, 3, 4, 5, 8, 9]) {
        for (const lapCount of [1, 3, 4, 10, 11]) {
            for (const count of [8, 10, 11, 20, 21]) {
                add('computeSizeBucket', field(size, 0, () => ({ lapCount, count })));
            }
        }
    }
    add('computeSizeBucket', undefined);
    const laps = [undefined, 61.5, 59.2, undefined, 61.5, 70];
    add('qualiBoard', field(6, 2, i => ({ bestLap: laps[i], position: [3, 1, 2, 6, 5, 4][i] })));
    add('qualiBoard', field(3, 0, () => ({ position: undefined })));
    add('qualiBoard', undefined);
    add('qualiQueueSorted', [
        { slot: 4, status: 'done' }, { slot: 2, position: 2 }, { slot: 1, position: 1 }, { slot: 0, status: 'done' },
        { slot: 3, position: 3 }, { position: 4 },
    ]);
    add('qualiQueueSorted', undefined);
    for (const mine of [null, { status: 'running' }, { status: 'staged' }, { status: 'done' }, { queuePos: 1 },
        { queuePos: 4 }, { queuePos: 'x' }, {}]) {
        add('qualiStatusText', mine);
    }
    for (const row of [null, { best: 61.2 }, { cp: 3, cpTotal: 9 }, { cp: 3 }, {}, { cp: '3', cpTotal: '9' }]) {
        add('qualiRowTime', row);
        for (const perLap of [undefined, 0, -1, 8, '8']) {
            add('qualiResultCell', row && { ...row, time: row.best }, perLap);
            add('qualiResultCell', row, perLap);
            add('qualiLapCell', row && { bestLap: row.best, checkpoint: row.cp }, perLap);
        }
    }
    for (const value of [undefined, null, 0, 0.0004, 11.8765, -0.031]) {
        add('dragSeconds', value);
        add('dragSpeed', value, false);
        add('dragSpeed', value, true);
    }
    for (const lights of ['dark', 'amber', 'green', undefined]) {
        add('dragTreeColumns', heat(1, [MINE, { ...THEIRS, red: true }, {}]), lights);
    }
    add('dragTreeColumns', heat(1, {}), 'amber');
    const run = { rt: 0.4, et: 11.8, splits: { a: 1.9, b: 7.2 }, speeds: { s: 51.2 } };
    for (const finishTimer of [undefined, 'b']) {
        for (const imperial of [false, true]) {
            add('dragTimeslip', heat(3, [{ ...MINE, run, result: 'win' }, { ...THEIRS, result: 'red' }, { name: 'C', result: 'other' }]), DRAG_TIMERS, imperial, finishTimer);
        }
    }
    add('dragRounds', {
        rounds: [
            { label: 'Round 1', heats: [
                { entrants: [MINE, THEIRS], winner: 1, done: true },
                { entrants: [MINE, THEIRS], winner: 'ai:2', done: true, current: true },
                { entrants: [MINE, THEIRS], done: true },
                { entrants: [MINE, THEIRS], winner: 0 },
                { entrants: [MINE], bye: true, done: true, winner: 1 },
                { entrants: [], bye: true },
                { entrants: {}, bye: false },
            ] },
            { label: 'Final', heats: {} },
        ],
    });
    add('dragRounds', { rounds: {} });
    const own = [heat(5, [MINE, THEIRS], { done: true }), heat(3, [MINE, THEIRS], { done: true }), heat(1, [MINE], { done: true })];
    const bracket = {
        rounds: [{ label: 'Round 1', heats: [{ entrants: [MINE, THEIRS], winner: 1, done: true }] }],
        qual: [{ name: 'Carla', et: 12.3 }, { name: 'B', ran: true }, { name: 'C' }], roundCount: 3, champion: 1,
    };
    const views = [
        { title: 'Drag race', timers: DRAG_TIMERS, lights: 'amber', heat: { seq: 6, label: 'Heat 6', entrants: [MINE, THEIRS] }, last: own[0], own, bracket },
        { title: 'Drag race', timers: DRAG_TIMERS, lights: 'green', heat: { seq: 6, label: 'Heat 6', entrants: [{ ...MINE, red: true }, THEIRS] }, last: heat(4, [THEIRS], { done: true }), own, bracket: { ...bracket, champion: null } },
        { title: 'Drag race', timers: DRAG_TIMERS, heat: { seq: 6, label: 'Heat 6', done: true, entrants: [MINE, THEIRS] }, last: own[0], own: own.slice(0, 1), imperial: true, finishTimer: 'b' },
        { title: 'Drag race', timers: {}, own: {}, last: null },
    ];
    for (const drag of views) {
        for (const page of [-1, 0, 1, 2, 5]) {
            for (const closedSeq of [null, 5, 4, 9]) {
                add('buildDragView', drag, { page, closedSeq });
            }
        }
    }
    for (const entry of [{ dragRound: 3, position: 1 }, { dragRound: 3, position: 2 }, { dragRound: 2 }, { dragRound: 1 }, {}, { dragRound: 0 }]) {
        add('dragReached', entry, { roundCount: 3, champion: 1 });
        add('dragReached', entry, { roundCount: 3, champion: null });
        add('dragReached', entry, { roundCount: 0 });
        add('dragReached', entry, null);
    }
    return cases;
}

// Every function the Angular HUD had gives the same result in the port, for every case. Results cross two module
// worlds, so they are compared as data.
export async function assertPureFunctionsMatch({ vfs = createVfs() } = {}) {
    const original = angularPureFunctions();
    const port = await portPureFunctions(vfs);
    assert.deepEqual(PURE_NAMES.filter(name => typeof port[name] !== 'function'), [], 'every function is exported');
    const plain = value => (value === undefined ? 'undefined' : JSON.parse(JSON.stringify(value)));
    for (const [name, args] of pureCases()) {
        const copy = () => JSON.parse(JSON.stringify(args));
        assert.deepEqual(plain(port[name](...copy())), plain(original[name](...copy())), `${name}(${JSON.stringify(args)})`);
    }
}

// A run that gained no ground reads AFK in its result cell (ADR-0067 amendment 2026-12-10). The Angular HUD never had
// the value, so the comparison above cannot speak for it; its neighbours are read beside it, so a slip in the table
// shows as the wrong cell.
export async function assertAfkResult({ vfs = createVfs() } = {}) {
    const { dragTimeslip } = await portPureFunctions(vfs);
    const entrants = ['win', 'afk', 'loss', 'noTime', 'red'].map((result, i) => ({ id: i, name: `D${i}`, result }));
    const slip = dragTimeslip(heat(7, entrants), [], false, 'b');
    assert.deepEqual(JSON.parse(JSON.stringify(slip.results)), [
        { text: 'Win', kind: 'win' },
        { text: 'AFK', kind: 'afk' },
        { text: 'Loss', kind: 'loss' },
        { text: 'No time', kind: 'noTime' },
        { text: 'Red light', kind: 'red' },
    ]);
}

// ---- the mount line, the hook guard, the listeners ------------------------------------------------------------------

// The UI half of the build proof, and the heartbeat as the first word to GE.
export async function assertMountLine({ vfs } = {}) {
    await withHud(vfs, ({ world, lines }) => {
        assert.deepEqual(lines, [MOUNT_LINE]);
        assert.deepEqual(world.lua, [HEARTBEAT]);
    });
}

// A push that throws while the HUD derives it: the guard keeps it off the game's bus, says so once in the client
// log, and the HUD keeps listening.
export async function assertHookGuard({ vfs } = {}) {
    const poisoned = () => ({
        active: true, phase: 'racing',
        entries: [{ id: 's1', get position() { throw new Error('poisoned payload'); } }],
    });
    await withHud(vfs, async ({ app, lines }) => {
        await app.emit(HUD, poisoned());
        await app.emit(HUD, poisoned());
        await app.emit(HUD, { active: true, phase: 'racing', entries: [{ id: 's1', position: 1, name: 'Alice', isLocal: true }] });
        assert.deepEqual(lines, [MOUNT_LINE, '[beamcomp.ui] race HUD: hook BeamCompHudUpdate threw: Error: poisoned payload']);
        assert.deepEqual(app.hostErrors, []);
        assert.ok(app.texts().includes('Alice'), 'and still listening');
    });
}

// Every hook listener goes with the app: a remount (every layout change remounts every HUD app) must not leave the
// old one listening.
export async function assertListenersReleased({ vfs } = {}) {
    let counts = null;
    await withHud(vfs, ({ world }) => {
        counts = () => [HUD, COUNTDOWN, NOTICE].map(name => world.bus.listenerCount(name));
        assert.deepEqual(counts(), [1, 1, 1], 'one listener per hook while mounted');
    });
    assert.deepEqual(counts(), [0, 0, 0], 'none after the unmount');
}

// ---- the stylesheet ---------------------------------------------------------------------------------------------

// Top-level rules of a sheet as [selector, body], comments removed, whitespace normalised; a @keyframes block is one
// rule whose body is its inner text.
function cssRules(css) {
    const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
    const rules = [];
    let depth = 0;
    let start = 0;
    let selector = null;
    for (let i = 0; i < text.length; i++) {
        if (text[i] === '{') {
            if (depth === 0) {
                selector = text.slice(start, i);
                start = i + 1;
            }
            depth++;
        } else if (text[i] === '}') {
            depth--;
            if (depth === 0) {
                rules.push([selector, text.slice(start, i)]);
                start = i + 1;
            }
        }
    }
    const squash = value => value.replace(/\s+/g, ' ').trim();
    return rules.map(([sel, body]) => [
        sel.split(',').map(squash).join(', '),
        sel.trim().startsWith('@')
            ? squash(body).replace(/\s*([{};])\s*/g, '$1')
            : body.split(';').map(squash).filter(Boolean).join('; '),
    ]);
}

// The one stylesheet of RaceHud.vue, compiled by the game's runtime, is the Angular HUD's <style> rule for rule and
// in the same order, with two differences by design: every rule is scoped to the HUD (one attribute on the
// .beamcomp-root / .beamcomp-hud part), and the root takes back the user-select: none the Angular slot gave it.
export async function assertStylesheetVerbatim({ vfs } = {}) {
    const compiledCss = await withHud(vfs, ({ app }) => {
        const scope = [...app.query('.beamcomp-root').attributes].map(attr => attr.name).find(name => name.startsWith('data-v-'));
        assert.ok(scope, 'the HUD root carries a scope id');
        // The runtime appends a <style> per load and the harness never removes one: this mount's is the last with
        // the HUD's scope (the id comes from the file path, so every mount of the HUD shares it).
        const sheets = [...document.head.querySelectorAll('style')].map(style => style.textContent)
            .filter(css => css.includes(`[${scope}]`));
        return { scope, css: sheets[sheets.length - 1] };
    });
    const { scope, css } = compiledCss;
    // The scope attribute marked, then the scope's suffix taken off the renamed keyframes and their uses.
    const marked = css.split(`[${scope}]`).join('[SCOPE]').split(`-${scope.slice('data-v-'.length)}`).join('');
    const compiled = cssRules(marked);
    for (const [selector] of compiled) {
        if (!selector.startsWith('@')) {
            for (const part of selector.split(', ')) {
                assert.equal(part.split('[SCOPE]').length, 2, `scoped exactly once: ${part}`);
            }
        }
    }
    assert.ok(compiled.some(([selector]) => selector === '@keyframes bc-flash-pulse'), 'the keyframes were renamed with the scope');
    const unscoped = compiled.map(([selector, body]) => [selector.split('[SCOPE]').join(''), body]);
    const html = angularOriginal(APP, 'app.html').replace(/\r\n/g, '\n');
    const original = cssRules(html.slice(html.indexOf('<style>') + '<style>'.length, html.indexOf('</style>')));
    original[0][1] += '; user-select: none';
    assert.deepEqual(unscoped, original);
}

// ---- the source -------------------------------------------------------------------------------------------------

function readSource(vfs, file) {
    return vfs.read(`${FOLDER}/${file}`).replace(/\r\n/g, '\n');
}

// No watcher and no deep reactivity anywhere in the HUD: the per-frame payload sits in shallowRefs and is handed down
// as props, which Vue never proxies.
export async function assertNoPerFrameReactivity({ vfs = createVfs() } = {}) {
    for (const file of hudSources()) {
        const source = readSource(vfs, file);
        assert.doesNotMatch(source, /\b(watch|watchEffect|computed|reactive)\s*\(/, `${file} watches or deep-wraps nothing`);
    }
    const raceHud = readSource(vfs, 'RaceHud.vue');
    assert.match(raceHud, /const hud = shallowRef\(/);
    assert.match(raceHud, /const dragView = shallowRef\(/);
    assert.match(readSource(vfs, 'CountdownOverlay.vue'), /const countdown = shallowRef\(/);
    assert.match(readSource(vfs, 'NoticeOverlay.vue'), /const notice = shallowRef\(/);
}

// `title=` never renders in BeamNG (CLAUDE.md "Hover help"); the one the Angular HUD carried is not ported.
export async function assertNoTitleAttribute({ vfs = createVfs() } = {}) {
    for (const file of hudSources().filter(name => name.endsWith('.vue'))) {
        assert.doesNotMatch(readSource(vfs, file), /\s:?title=/, `${file} carries no title=`);
    }
}

// The warning for whoever adds the next widget sits at the head of the top component, where app.html had it.
export async function assertFrameWarning({ vfs = createVfs() } = {}) {
    const head = readSource(vfs, 'RaceHud.vue').split('v-show="hud.active"')[0];
    assert.match(head, /"interactive": "no"/);
    assert.match(head, /anything\s+clickable or scrollable has to re-enable pointer-events on itself or on its enclosing panel/);
}

// app.json is the one file the port must not touch: geometry, interactive, version (package.ps1 checks it).
export function assertAppJsonUnchanged() {
    const tracked = `client/ui/modules/apps/${APP}/app.json`;
    const base = execFileSync('git', ['-C', REPO_DIR, 'show', `${ANGULAR_BASE}:${tracked}`], { encoding: 'utf8' });
    const now = fs.readFileSync(path.join(REPO_DIR, tracked), 'utf8');
    // A release moves the hand-mirrored "version" (package.ps1 checks it against PLUGIN_VERSION), so that
    // one line is left out; everything else must still be the Angular original's.
    const comparable = (text) => text.replace(/\r\n/g, '\n').replace(/^\s*"version": ".*",\n/m, '');
    assert.equal(comparable(now), comparable(base));
    assert.equal(JSON.parse(now).interactive, 'no');
}
