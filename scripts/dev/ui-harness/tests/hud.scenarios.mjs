// Scenarios of the race HUD, written once and run against both the Angular original and the Vue port. Each returns
// a transcript: at every checkpoint a snapshot of the visible DOM plus the GE payloads sent since the previous
// checkpoint. The parity test compares the two transcripts line by line.
//
// The snapshot is finer than the leaf texts the controls window compares: the HUD's meaning sits in its classes
// (the local row, the flash, DNF, podium, record colours, lamps) and in text mixed with elements (a name between a
// check mark and a penalty tag), so every visible element contributes its tag, its classes, `disabled`, and its
// own text runs in order with its child elements.

import assert from 'node:assert/strict';
import { createWorld } from '../lib/world.mjs';
import { mountAngularApp } from '../lib/angular.mjs';
import { mountVueApp } from '../lib/vue.mjs';

export const APP = 'BeamCompHud';
export const HUD = 'BeamCompHudUpdate';
export const COUNTDOWN = 'BeamCompCountdown';
export const NOTICE = 'BeamCompNotice';

export const HEARTBEAT = 'if beamcomp_init then beamcomp_init.note_hud_alive() end';

const INVISIBLE_TAGS = new Set(['STYLE', 'SCRIPT']);

function isInvisible(element) {
    return INVISIBLE_TAGS.has(element.tagName) || element.classList.contains('ng-hide') || element.style.display === 'none';
}

// One line per visible element: indentation by depth, tag, sorted classes (Angular's own ng-* classes left out),
// [disabled], then its text runs and child elements in order. A text run is everything between two child elements
// (comments do not split it; Angular and Vue leave different ones), whitespace collapsed to one space, dropped when
// it is only whitespace: the template indentation Angular keeps and Vue condenses never decides a line.
//
// Whitespace at the very start and end of an element counts only inside a span: there it separates the span's
// text from the text around it ("Record (any car)" + " Sunburst"), while at the edge of a div, a cell or a button
// the browser drops it. The HUD's inline elements are all spans.
function describe(element, depth, lines) {
    if (isInvisible(element)) {
        return;
    }
    const classes = [...element.classList].filter(name => !name.startsWith('ng-')).sort();
    const parts = [];
    const children = [];
    let run = null;
    for (const node of element.childNodes) {
        if (node.nodeType === 3) {
            run = run || { text: '' };
            run.text += node.data;
        } else if (node.nodeType === 1 && !isInvisible(node)) {
            if (run) {
                parts.push(run);
                run = null;
            }
            parts.push({ tag: node.tagName.toLowerCase() });
            children.push(node);
        }
    }
    if (run) {
        parts.push(run);
    }
    const first = parts[0];
    const last = parts[parts.length - 1];
    if (element.tagName !== 'SPAN') {
        if (first && 'text' in first) {
            first.text = first.text.trimStart();
        }
        if (last && 'text' in last) {
            last.text = last.text.trimEnd();
        }
    }
    const shown = [];
    for (const part of parts) {
        if ('tag' in part) {
            shown.push(`<${part.tag}>`);
            continue;
        }
        const text = part.text.replace(/\s+/g, ' ');
        if (text.trim()) {
            shown.push(JSON.stringify(text));
        }
    }
    const head = `${element.tagName.toLowerCase()}${classes.length ? `.${classes.join('.')}` : ''}`;
    const disabled = element.hasAttribute('disabled') ? ' [disabled]' : '';
    lines.push(`${'  '.repeat(depth)}${head}${disabled}${shown.length ? ` ${shown.join(' ')}` : ''}`);
    for (const child of children) {
        describe(child, depth + 1, lines);
    }
}

export function domSnapshot(host) {
    const root = host.querySelector('.beamcomp-root');
    if (!root) {
        return ['(no .beamcomp-root)'];
    }
    const lines = [];
    describe(root, 0, lines);
    return lines;
}

// GE decodes every push afresh, and both apps write derived fields onto the object they get: every emit hands over
// its own copy, and a field that is undefined travels the way Lua nil does, not at all.
function clone(payload) {
    return payload === null || payload === undefined ? payload : JSON.parse(JSON.stringify(payload));
}

// ---- payload builders ----------------------------------------------------------------------------------------

function entry(overrides) {
    return {
        id: 's1', position: 1, name: 'Alice', checkpoint: 3, count: 8, time: 61.25, finished: false, dnf: false,
        isLocal: false, lap: 1, lapCount: 1, ...overrides,
    };
}

function racing(entries, extra = {}) {
    return { active: true, phase: 'racing', entries, intervalMode: 'self', isCircuit: false, f1Start: false, ...extra };
}

// Five drivers covering every interval form: a finisher with a CP gap, a jump-starter over a minute, the local
// driver, an AI one CP behind, a DNF.
const FIELD = [
    entry({ id: 's1', position: 1, name: 'Alice', checkpoint: 8, finished: true, time: 95.5, reaction: 0.31, interval: -3.2, cpInterval: -2, bestLap: 31.2 }),
    entry({ id: 's2', position: 2, name: 'Bob', checkpoint: 6, jumpPenalty: 5, reaction: -0.8, interval: -65.4, cpInterval: 0 }),
    entry({ id: 's3', position: 3, name: 'Carla', checkpoint: 6, isLocal: true, currentLap: 2, lapCount: 3, cpInLap: 4, cpPerLap: 8, time: 75.3, lapTime: 30.12, bestLap: 40.5 }),
    entry({ id: 's4', position: 4, name: 'AI 1', checkpoint: 5, ai: true, interval: 1.5, cpInterval: 1 }),
    entry({ id: 's5', position: 5, name: 'Dave', checkpoint: 2, count: 24, dnf: true }),
];

function tenCars(localIndex) {
    return Array.from({ length: 10 }, (_, i) => entry({
        id: `s${i + 1}`, position: i + 1, name: `Driver ${i + 1}`, isLocal: i === localIndex, interval: i * 1.25,
    }));
}

function ranked(names, extra = {}) {
    return names.map((name, i) => entry({ id: `id-${name}`, position: i + 1, name, ...extra }));
}

const CHAMPIONSHIP = {
    active: true, preset: 'F1 points', order: 'reverse', raceCount: 2,
    rows: [
        { position: 1, name: 'Alice', wins: 1, lastGain: 25, points: 43 },
        { position: 2, name: 'AI 1', ai: true, wins: 1, lastGain: 18, points: 43 },
        { position: 3, name: 'Bob', wins: 0, lastGain: 15, points: 30 },
        { position: 4, name: 'Carla', wins: 0, lastGain: 0, points: 12 },
    ],
};

function tournament(extra = {}) {
    return {
        active: true, classCount: 4, raceCount: 3, ended: false,
        rows: [
            { position: 1, name: 'Alice', class: 'C', classLabel: 'max 150 hp' },
            { position: 2, name: 'Bob', class: 'B' },
        ],
        ...extra,
    };
}

const ANALYSIS = {
    columns: ['S0', 'S1', 'S2'],
    drivers: [
        { name: 'Alice', isLocal: true, position: 1, cells: [{ value: 3.21, fastest: true }, { value: 64.5, fastest: false }, { fastest: false }], total: 67.71 },
        { name: 'Dave', dnf: true, position: 2, cells: [{ value: 3.4, fastest: false }, { value: 60.1, fastest: true }, { fastest: false }] },
    ],
    driver: {
        name: 'Alice', carLabel: 'Covet',
        rows: [
            { label: 'Races', kind: 'count', any: 12, this: null },
            { label: 'Raced time', kind: 'duration', any: 3725.4, this: 42 },
            { label: 'Best lap', kind: 'time', any: 61.234, this: null },
        ],
    },
    track: {
        name: 'Hirochi Raceway', carLabel: 'Covet', trackRuns: 40, trackTime: 5400, carRuns: 6,
        recordAnyCar: 58.1, recordAnyCarHolder: 'Bob', recordAnyCarLabel: 'Sunburst', recordAnyCarOld: 59.0,
        recordAnyCarOldHolder: 'Alice', recordThisCar: 61.0, recordThisCarHolder: 'Alice',
    },
    race: {
        isCircuit: true, columns: ['S1', 'S2'],
        yourBest: { cells: [{ value: 30.1 }, { value: 31.5 }], total: 61.6 },
        rows: [
            { label: 'Other drivers', holder: 'Bob', cells: [{ delta: -0.5 }, { delta: 0 }], total: -0.5 },
            { label: 'You, avg this race', cells: [{ delta: 1.25 }, {}], total: 1.25 },
        ],
    },
};

const DRAG_TIMERS = [
    { id: 'reaction', kind: 'distance', distance: 0.2, label: 'Reaction' },
    { id: 'ft60', kind: 'distance', distance: 18.288, short: '60 ft', label: '60 feet' },
    { id: 'mph', kind: 'speed', label: 'Trap speed' },
    { id: 'quarter', kind: 'distance', distance: 402.336, label: '1/4 mile' },
];

function dragHeat(seq, label, entrants, extra = {}) {
    return { heat: seq, seq, label, entrants, ...extra };
}

const DRAG_RUN_A = { rt: 0.412, et: 11.876, splits: { ft60: 1.9821, quarter: 11.876 }, speeds: { mph: 51.2 } };
const DRAG_RUN_B = { rt: -0.031, splits: { ft60: 2.1 }, speeds: {} };

function dragPayload(extra) {
    return {
        title: 'Drag race', heatSize: 2, timers: DRAG_TIMERS, imperial: false, lights: 'dark', own: [],
        bracket: {
            roundCount: 3,
            rounds: [{
                label: 'Round 1',
                heats: [
                    { entrants: [{ id: 1, name: 'Carla' }, { id: 'ai:1', name: 'AI 1' }], winner: 1, done: true },
                    { entrants: [{ id: 2, name: 'Bob' }, { id: 3, name: 'Dave' }], current: true },
                    { entrants: [{ id: 4, name: 'Eve' }], bye: true, done: true, winner: 4 },
                    { entrants: [], bye: true, done: true },
                ],
            }],
            qual: [{ name: 'Carla', et: 12.3456 }, { name: 'Bob', ran: true }, { name: 'Dave' }],
        },
        ...extra,
    };
}

function heatOnStrip(lights, entrants, extra = {}) {
    return { seq: 2, label: 'Round 1, heat 2', entrants, ...extra, lights };
}

// ---- the recorder and the drivers ------------------------------------------------------------------------------

function recorder(driver) {
    const log = [];
    let luaSeen = 0;
    return {
        log,
        checkpoint(label) {
            log.push({ label, dom: domSnapshot(driver.host), lua: driver.world.lua.slice(luaSeen) });
            luaSeen = driver.world.lua.length;
        },
    };
}

async function push(driver, payload) {
    await driver.emit(HUD, clone(payload));
}

async function countdown(driver, payload) {
    await driver.emit(COUNTDOWN, clone(payload));
}

async function notice(driver, payload) {
    await driver.emit(NOTICE, clone(payload));
}

// name -> run(driver, checkpoint)
export const SCENARIOS = {
    'mount: the heartbeat, and nothing drawn before the first push': async (driver, checkpoint) => {
        checkpoint('mounted');
        await driver.elapse(999);
        checkpoint('not yet a second');
        await driver.elapse(1);
        checkpoint('one second');
        await driver.elapse(2000);
        checkpoint('three seconds');
        await push(driver, { active: false });
        checkpoint('an inactive push');
        await push(driver, null);
        checkpoint('a push without data');
        await driver.unmount();
        await driver.elapse(3000);
        checkpoint('unmounted: the heartbeat stops');
    },

    'racing: the live board': async (driver, checkpoint) => {
        await push(driver, racing(FIELD));
        checkpoint('sprint, REL self, no grace');
        await push(driver, racing(FIELD, { isCircuit: true, grace: 83.4, graceCanFinish: true, intervalMode: 'ahead' }));
        checkpoint('circuit, finish grace');
        await push(driver, racing(FIELD, { isCircuit: true, grace: 9.05, graceCanFinish: false, intervalMode: 'leader' }));
        checkpoint('race ends, REL leader');
        await driver.click('.bc-relmode');
        checkpoint('REL clicked');
        await push(driver, racing(FIELD.map(e => ({ ...e, isLocal: false }))));
        checkpoint('no local entry');
        await push(driver, racing(FIELD.map(e => (e.id === 's2' ? { ...e, name: 'Carla' } : e))));
        checkpoint('two drivers called Carla: the row GE flagged is mine, not the name');
        await push(driver, racing(FIELD.map(e => (e.isLocal ? { ...e, currentLap: undefined, cpInLap: undefined } : e)), { isCircuit: true }));
        checkpoint('no lap and CP yet: the counters read empty, the space stays');
    },

    'racing: ten cars, the window and the size buckets': async (driver, checkpoint) => {
        await push(driver, racing(tenCars(0)));
        checkpoint('local P1: P1..P7');
        await push(driver, racing(tenCars(5)));
        checkpoint('local P6: leader and a slice around him');
        await push(driver, racing(tenCars(9)));
        checkpoint('local last: the slice slides to the end');
        await push(driver, racing(tenCars(-1)));
        checkpoint('no local driver: from the top');
        await push(driver, racing(ranked(['A', 'B', 'C', 'D'], { lapCount: 3, count: 10 })));
        checkpoint('four rows, three laps, ten CPs: normal');
        await push(driver, racing(ranked(['A', 'B', 'C', 'D'], { lapCount: 4 })));
        checkpoint('four laps: compact');
        await push(driver, racing(ranked(['A', 'B', 'C'], { count: 21 })));
        checkpoint('21 CPs: dense');
        await push(driver, { ...racing(tenCars(2)), phase: 'finished' });
        checkpoint('finished: the whole field counts, dense');
    },

    'racing: the position-gain flash': async (driver, checkpoint) => {
        await push(driver, racing(ranked(['A', 'B', 'C'])));
        checkpoint('first push only establishes');
        await push(driver, racing(ranked(['B', 'A', 'C'])));
        checkpoint('B gained: his row flashes');
        await driver.elapse(1999);
        await push(driver, racing(ranked(['B', 'A', 'C'])));
        checkpoint('1999 ms: still flashing');
        await driver.elapse(1);
        checkpoint('2000 ms without a push: unchanged until the next push');
        await push(driver, racing(ranked(['B', 'A', 'C'])));
        checkpoint('2000 ms: gone');
        await push(driver, racing(ranked(['B', 'C', 'A'])));
        checkpoint('C gained');
        await push(driver, { ...racing(ranked(['B', 'C', 'A'])), phase: 'finished' });
        await push(driver, racing(ranked(['C', 'B', 'A'])));
        checkpoint('after finished the ranks start over: no flash');
    },

    'racing: give up takes two clicks': async (driver, checkpoint) => {
        const available = racing(FIELD, { giveUpAvailable: true });
        await push(driver, available);
        checkpoint('offered');
        await driver.click('.bc-giveup-btn');
        checkpoint('armed');
        await driver.elapse(2999);
        checkpoint('2999 ms: still armed');
        await driver.elapse(1);
        checkpoint('3000 ms: disarmed by itself');
        await driver.click('.bc-giveup-btn');
        await driver.click('.bc-giveup-btn');
        checkpoint('confirmed: sent and gone');
        await push(driver, available);
        checkpoint('still available: stays gone');
        await push(driver, racing(FIELD, { giveUpAvailable: false }));
        await push(driver, available);
        checkpoint('the DNF arrived, next race offers it again');
        await driver.click('.bc-giveup-btn');
        await push(driver, racing(FIELD, { giveUpAvailable: false }));
        await push(driver, available);
        checkpoint('an arm does not outlive the button');
    },

    'racing: the finish banner, then the provisional card': async (driver, checkpoint) => {
        const finished = FIELD.map(e => (e.isLocal ? { ...e, finished: true, position: 3 } : e));
        await push(driver, racing(finished));
        checkpoint('first push already finished (a reload): no banner');
        await push(driver, { active: true, phase: 'lobby' });
        await push(driver, racing(FIELD));
        checkpoint('a new race, not finished');
        const provisional = {
            provisionalAvailable: true, provisionalOpen: true, isCircuit: true, f1Start: true, grace: 30, afkCutoff: 6.4,
            provisionalEntries: [
                entry({ id: 's1', position: 1, name: 'Alice', finished: true, time: 95.5, bestLap: 31.2, reaction: 0.31 }),
                entry({ id: 's3', position: 2, name: 'Carla', finished: true, time: 100.25, isLocal: true, gap: 4.75, cpGap: 0, jumpPenalty: 5 }),
                entry({ id: 's4', position: 3, name: 'AI 1', ai: true, afk: 'AFK in 7', gap: 70.1, cpGap: 2 }),
                entry({ id: 's5', position: 4, name: 'Dave', dnf: true, checkpoint: 2, count: 24, afk: 'AFK' }),
            ],
        };
        await push(driver, racing(finished, provisional));
        checkpoint('finished: banner up, the card waits for it');
        await driver.elapse(2999);
        await push(driver, racing(finished, provisional));
        checkpoint('2999 ms: banner still up');
        await driver.elapse(1);
        checkpoint('3000 ms: the banner fades by itself');
        await push(driver, racing(finished, provisional));
        checkpoint('the card shows the penalized rows');
        await driver.click('.bc-results-card .bc-analysis-btn');
        checkpoint('Close asks GE');
        await push(driver, racing(finished, { ...provisional, provisionalOpen: false, giveUpAvailable: false }));
        checkpoint('closed: Results button on the live board');
        await driver.click('.bc-tl .bc-analysis-btn');
        checkpoint('Results asks GE');
        await push(driver, racing(finished, { provisionalAvailable: true, provisionalOpen: true }));
        checkpoint('nothing re-ranked: the live rows, race in progress');
        await push(driver, racing(finished, { ...provisional, analysisOpen: true }));
        checkpoint('analysis open hides the card');
        await push(driver, racing(finished, { ...provisional, provisionalEntries: [entry({ id: 's5', name: 'Dave', dnf: true, checkpoint: undefined, count: undefined })] }));
        checkpoint('a DNF row without counts');
    },

    'racing: the jump-start banner': async (driver, checkpoint) => {
        await push(driver, { active: true, phase: 'countdown' });
        await push(driver, racing(FIELD.map(e => (e.isLocal ? { ...e, jumpPenalty: undefined } : e))));
        checkpoint('lights out, no penalty');
        await push(driver, racing(FIELD.map(e => (e.isLocal ? { ...e, jumpPenalty: 10 } : e))));
        checkpoint('penalty landed: banner');
        await driver.elapse(3499);
        checkpoint('3499 ms');
        await driver.elapse(1);
        checkpoint('3500 ms: gone');
        await push(driver, racing(FIELD.map(e => (e.isLocal ? { ...e, jumpPenalty: 10 } : e))));
        checkpoint('still penalized: no second banner');
        await push(driver, { active: true, phase: 'countdown' });
        await push(driver, racing(FIELD.map(e => (e.isLocal ? { ...e, jumpPenalty: 3 } : e))));
        checkpoint('a fresh race with a penalty from its first frame: re-armed by the countdown');
        await push(driver, { active: true, phase: 'finished', entries: FIELD });
        checkpoint('finished hides it');
    },

    'finished: the final standings': async (driver, checkpoint) => {
        const field = [
            entry({ id: 's1', position: 1, name: 'Alice', finished: true, time: 95.5, bestLap: 31.2, reaction: 0.31 }),
            entry({ id: 's2', position: 2, name: 'Bob', finished: true, time: 101.75, interval: 6.25, jumpPenalty: 5, reaction: -0.8, isLocal: true }),
            entry({ id: 's3', position: 3, name: 'AI 1', finished: true, time: 160.01, interval: 58.26, ai: true }),
            entry({ id: 's4', position: 4, name: 'Dave', dnf: true, checkpoint: 2, count: 24 }),
        ];
        const base = { active: true, phase: 'finished', entries: field };
        await push(driver, base);
        checkpoint('sprint: no Analysis, no Race setup');
        await push(driver, { ...base, isCircuit: true, f1Start: true, analysisAvailable: true, setupReopenAvailable: true });
        checkpoint('circuit, F1, both buttons on their flags');
        await driver.click('.bc-results-actions .bc-analysis-btn', 0);
        await driver.click('.bc-results-actions .bc-analysis-btn', 1);
        await driver.click('.bc-results-actions .bc-analysis-btn', 2);
        checkpoint('Analysis, Race setup, Minimize ask GE');
        await push(driver, { ...base, resultsMin: true });
        checkpoint('minimized: the restore bar');
        await driver.click('.bc-quali-restore');
        checkpoint('restore asks GE');
        await push(driver, { ...base, analysisOpen: true, analysisAvailable: true });
        checkpoint('analysis open without a block: card and bar hidden, no overlay');
        await push(driver, { ...base, entries: [...field.slice(0, 3), entry({ id: 's4', position: 4, name: 'Dave', dnf: true, checkpoint: undefined })] });
        checkpoint('a DNF row without its checkpoint count: "DNF (CP /8)", as the Angular card read');
    },

    'finished: the series, the box and the champion banner': async (driver, checkpoint) => {
        await push(driver, { active: true, phase: 'lobby', idleInfo: true, championship: CHAMPIONSHIP, tournament: tournament() });
        checkpoint('idle box between races');
        await push(driver, { active: true, phase: 'lobby', idleInfo: true, championship: { ...CHAMPIONSHIP, rows: [] }, tournament: { active: false } });
        checkpoint('championship without rows, no tournament');
        const field = ranked(['Alice', 'Bob', 'Carla']).map(e => (e.name === 'Carla' ? { ...e, isLocal: true } : e));
        await push(driver, { active: true, phase: 'finished', entries: field, idleInfo: true, championship: CHAMPIONSHIP, tournament: tournament() });
        checkpoint('finished: tables and box');
        await push(driver, racing(field, { tournament: tournament({ ended: true, winner: 'Bob' }) }));
        checkpoint('ended arrives while racing: owed, not shown');
        await push(driver, { active: true, phase: 'finished', entries: field, tournament: tournament({ ended: true, winner: 'Bob' }) });
        checkpoint('finished: TOURNAMENT WINNER, card collapsed');
        await driver.elapse(4999);
        checkpoint('4999 ms');
        await driver.elapse(1);
        checkpoint('5000 ms: the banner fades, the card waits for the next push');
        await push(driver, { active: true, phase: 'finished', entries: field, tournament: tournament({ ended: true, winner: 'Bob' }) });
        checkpoint('the card is back with the winner line');
        await push(driver, { active: true, phase: 'lobby', idleInfo: true, tournament: tournament() });
        await push(driver, { active: true, phase: 'finished', entries: field, tournament: tournament({ ended: true, winner: 'Carla' }) });
        checkpoint('a new tournament won by the local driver: CHAMPION');
        await push(driver, { active: true, phase: 'lobby', idleInfo: true, tournament: tournament({ ended: true, winner: 'Carla' }) });
        checkpoint('the idle box names the winner');
        await push(driver, { active: true, phase: 'lobby' });
        checkpoint('the tournament reset hides it');
    },

    'finished: the analysis overlay': async (driver, checkpoint) => {
        const field = [entry({ id: 's1', name: 'Alice', finished: true, isLocal: true })];
        await push(driver, { active: true, phase: 'finished', entries: field, analysisAvailable: true, analysisOpen: true, analysis: ANALYSIS });
        checkpoint('overlay');
        await driver.click('.bc-analysis-card .bc-analysis-btn');
        checkpoint('Close asks GE');
        const lean = { columns: [], drivers: [], driver: { rows: [] }, track: { name: 'Track', trackRuns: 0, carRuns: 0 } };
        await push(driver, { active: true, phase: 'finished', entries: field, analysisAvailable: true, analysisOpen: true, analysis: lean });
        checkpoint('a lean block: placeholders, no race section');
    },

    'qualifying: the circuit board': async (driver, checkpoint) => {
        const field = [
            entry({ id: 's1', position: 1, name: 'Alice', checkpoint: 9 }),
            entry({ id: 's2', position: 2, name: 'Bob', bestLap: 62.5, ai: true }),
            entry({ id: 's3', position: 3, name: 'Carla', bestLap: 61.0, isLocal: true, lapTime: 12.5, lastLap: 61.0 }),
            entry({ id: 's4', position: 4, name: 'Dave' }),
        ];
        const base = { active: true, phase: 'qualifying', entries: field, qualiRemaining: 299.2, qualiCpsPerLap: 8 };
        await push(driver, base);
        checkpoint('clock, board by best lap, CP cells');
        await push(driver, { ...base, qualiCpsPerLap: 0, sector: { sector: 3, split: 12.345, splitDelta: -0.2, cumulative: 0.75, record: 'personal' }, sectorBar: { cps: 4, states: ['session', 'personal', 'slower', 'none'] } });
        checkpoint('no per-lap count, an intermediate sector');
        await push(driver, { ...base, qualiGrace: 45, afkCutoff: 12.2, sector: { sector: 8, split: 70.2, cumulative: -1.5, cumulativeTotal: 61.0, record: 'session' }, sectorBar: { cps: 8, states: ['off', 'normal'] } });
        checkpoint('clock expired: FINISH LAP and the AFK addendum, the finish total');
        await push(driver, { ...base, qualiGrace: 10, qualiDone: true, sector: { sector: 8, split: 70.2, cumulativeTotal: 64.0 }, sectorBar: { states: ['personal', null] } });
        checkpoint('lap done: Waiting, no reference');
        await push(driver, { ...base, entries: field.map(e => ({ ...e, isLocal: false })) });
        checkpoint('no local entry: no time block');
    },

    'qualifying: the staged sprint': async (driver, checkpoint) => {
        const field = [entry({ id: 's3', name: 'Carla', isLocal: true, cpInLap: 2, cpPerLap: 9, time: 33.3 })];
        const queue = [
            { slot: 4, name: 'Dave', status: 'done', best: 80.5 },
            { slot: 2, name: 'Bob', position: 2, status: 'queued', queuePos: 1, cp: 0 },
            { slot: 1, name: 'Carla', position: 1, status: 'running', cp: 3, cpTotal: 9 },
            { slot: 3, name: 'AI 1', position: 3, status: 'queued', queuePos: 2, ai: true },
            { slot: 0, name: 'Eve', status: 'done', cp: 4 },
        ];
        const base = { active: true, phase: 'qualifying', qualiStaged: true, entries: field, qualiQueue: queue, qualiRemaining: 120 };
        const mine = status => ({ ...queue[2], status });
        await push(driver, { ...base, qualiMine: mine('running'), sector: { sector: 2, split: 15.5, cumulative: 0.25, record: 'slower' }, sectorBar: { states: ['personal', 'slower'] } });
        checkpoint('on the run: CP progress, Run, RUN delta');
        await push(driver, { ...base, qualiMine: { ...mine('staged'), best: 77.7 }, qualiWaiting: true });
        checkpoint('at the line, a driver still on the ramp');
        await push(driver, { ...base, qualiMine: { ...queue[1] } });
        checkpoint("You're next");
        await push(driver, { ...base, qualiMine: { ...queue[3] } });
        checkpoint('Queued - 1 ahead');
        await push(driver, { ...base, qualiMine: { slot: 9, status: 'queued' } });
        checkpoint('Queued');
        await push(driver, { ...base, qualiMine: { ...queue[0] }, qualiGrace: 20, afkCutoff: -0.4 });
        checkpoint('done, FINISH RUN with the addendum floored at 0');
        await push(driver, { ...base });
        checkpoint('no own row');
    },

    'qualifying: the results card': async (driver, checkpoint) => {
        const quali = {
            rows: [
                { position: 1, name: 'Carla', time: 60.5 },
                { position: 2, name: 'AI 1', ai: true, cp: 5, cpTotal: 9 },
                { position: 3, name: 'Bob', cp: 4 },
                { position: 4, name: 'Dave' },
            ],
        };
        const base = { active: true, phase: 'qualiResults', quali, qualiCpsPerLap: 8, qualiResultsPreRemaining: 12.2, qualiResultsRemaining: 20 };
        await push(driver, base);
        checkpoint('card');
        await driver.click('.bc-results-card .bc-analysis-btn');
        checkpoint('minimized locally, nothing to GE');
        await push(driver, { ...base, qualiCpsPerLap: undefined, qualiResultsPreRemaining: undefined });
        checkpoint('still minimized across pushes');
        await driver.click('.bc-quali-restore');
        checkpoint('restored');
        await driver.click('.bc-results-card .bc-analysis-btn');
        await push(driver, { ...base, qualiSettleActive: true, qualiResultsRemaining: 4.2 });
        checkpoint('settle: the small timer replaces card and bar');
        await push(driver, racing(FIELD));
        await push(driver, base);
        checkpoint('the next qualifying shows the card again');
        await push(driver, { ...base, quali: undefined });
        checkpoint('no classification: nothing');
    },

    'the countdown overlay': async (driver, checkpoint) => {
        await countdown(driver, { active: true, kind: 'staging', hint: 'F1 start: hold your position until the lights go out' });
        checkpoint('staging with hint');
        await countdown(driver, { active: true, kind: 'staging' });
        checkpoint('staging repaint without hint: replaced, not merged');
        await countdown(driver, { active: true, kind: 'start', value: 8 });
        checkpoint('start 8');
        await countdown(driver, { active: true, kind: 'lights', lit: 3, hint: 'Hold position' });
        checkpoint('three lights');
        await countdown(driver, { active: true, kind: 'lights', lit: 5 });
        checkpoint('all lit, hint line kept');
        await countdown(driver, { active: true, kind: 'go' });
        checkpoint('GO!');
        await driver.elapse(1199);
        checkpoint('1199 ms');
        await driver.elapse(1);
        checkpoint('1200 ms: GO! gone');
        await countdown(driver, { active: true, kind: 'go' });
        await driver.elapse(600);
        await countdown(driver, { active: true, kind: 'assist', label: 'Recover in', value: 2 });
        await driver.elapse(600);
        checkpoint('a later push cancels the GO timer');
        await countdown(driver, { active: true });
        checkpoint('active without a kind: the empty block');
        await countdown(driver, { active: false });
        checkpoint('cleared');
        await countdown(driver, null);
        checkpoint('a push without data');
    },

    'the notice overlay': async (driver, checkpoint) => {
        await notice(driver, { readout: { label: 'CP 3/8', time: 45.678 } });
        checkpoint('readout');
        await notice(driver, { readout: { label: 'CP 3/8', time: 45.678 }, line: { text: 'Parts are locked for this race', kind: 'warning' } });
        checkpoint('readout and a warning');
        await notice(driver, { line: { text: 'Recovered', kind: 'success' }, afk: { seconds: 7, hint: 'Drive on or you are counted out' } });
        checkpoint('success line, AFK count; the readout is gone');
        await notice(driver, { afk: { seconds: 6, hint: 'Drive on or you are counted out' } });
        checkpoint('only the count');
        await notice(driver, { line: { text: 'Qualifying run complete. Your car stays parked until the session ends', kind: 'info' } });
        checkpoint('info line');
        await notice(driver, { line: { text: 'No kind given' } });
        checkpoint('a line without a kind');
        await notice(driver, {});
        checkpoint('empty');
        await notice(driver, null);
        checkpoint('no data');
    },

    'the quali settle timer and the overlays stand beside the HUD': async (driver, checkpoint) => {
        await push(driver, { active: true, phase: 'qualiResults', qualiSettleActive: true, qualiResultsRemaining: 65.2 });
        await countdown(driver, { active: true, kind: 'start', value: 3 });
        await notice(driver, { line: { text: 'Grid set', kind: 'info' } });
        checkpoint('settle timer, count and line together');
        await push(driver, { active: false });
        checkpoint('the HUD hides; countdown and notice keep their own state');
    },

    'drag: the strip, the timeslip and the bracket': async (driver, checkpoint) => {
        const mineA = { id: 1, name: 'Carla', mine: true, laneName: 'Left' };
        const theirB = { id: 'ai:1', name: 'AI 1', ai: true, laneName: 'Right' };
        const drag = extra => ({ active: true, phase: 'drag', entries: [], drag: dragPayload(extra) });
        await push(driver, drag({ lights: 'amber', heat: heatOnStrip('amber', [mineA, theirB]) }));
        checkpoint('own heat, ambers, hold the brake');
        await push(driver, drag({ lights: 'green', heat: heatOnStrip('green', [mineA, theirB]) }));
        checkpoint('green: the hint goes');
        await push(driver, drag({ lights: 'amber', heat: heatOnStrip('amber', [mineA, { ...theirB, red: true }]) }));
        checkpoint('a red light stays lit');
        const decided = dragHeat(2, 'Round 1, heat 2', [{ ...mineA, run: DRAG_RUN_A, result: 'win' }, { ...theirB, run: DRAG_RUN_B, result: 'red' }], { done: true });
        await push(driver, drag({ heat: { ...heatOnStrip('dark', [mineA, theirB]), done: true }, last: decided, own: [decided] }));
        checkpoint('decided: the slip of the own heat');
        const next = dragHeat(3, 'Round 1, heat 3', [{ id: 2, name: 'Bob', run: { rt: 0.5, et: 13.2 }, result: 'win' }, { id: 3, name: 'Dave', result: 'loss' }], { done: true });
        const onStrip = heatOnStrip('dark', [{ id: 4, name: 'Eve' }, { id: 5, name: 'Finn' }], { seq: 4, label: 'Round 2, heat 1' });
        const later = drag({ heat: onStrip, last: next, own: [decided], imperial: true, finishTimer: 'quarter' });
        await push(driver, later);
        checkpoint('another heat decided, imperial, the strip finish');
        await driver.click('.bc-drag-btn', 0);
        checkpoint('older: the own slip');
        await push(driver, later);
        checkpoint('the page survives a push');
        await driver.click('.bc-drag-btn', 1);
        checkpoint('newer: the latest again');
        await driver.click('.bc-drag-btn', 2);
        checkpoint('closed: the Timeslips button');
        await push(driver, later);
        checkpoint('stays closed');
        await driver.click('.bc-tl .bc-analysis-btn');
        checkpoint('reopened');
        await driver.click('.bc-drag-btn', 2);
        const newer = dragHeat(5, 'Round 2, heat 1', [{ id: 4, name: 'Eve', result: 'noTime' }, { id: 5, name: 'Finn', result: 'time' }], { done: true });
        await push(driver, { ...later, drag: { ...later.drag, last: newer } });
        checkpoint('a newer heat brings the slip back');
        const ownOlder = dragHeat(1, 'Qualifying run 1', [{ ...mineA, run: { rt: 0.6, et: 12.9 }, result: 'time' }], { done: true });
        const ownNewest = { ...newer, entrants: [{ ...mineA, result: 'loss' }, { id: 5, name: 'Finn', result: 'win' }] };
        const ownLatest = drag({ heat: onStrip, last: ownNewest, own: [ownNewest, decided, ownOlder] });
        await push(driver, ownLatest);
        await driver.click('.bc-drag-btn', 0);
        checkpoint('the latest heat is my own newest: older skips its copy');
        await driver.click('.bc-drag-btn', 0);
        await driver.click('.bc-drag-btn', 0);
        checkpoint('the oldest own slip: older disabled');
        await driver.click('.bc-drag-btn', 1);
        await driver.click('.bc-drag-btn', 1);
        checkpoint('newer twice: back on the latest');
        await driver.click('.bc-drag-btn', 0);
        await push(driver, drag({ lights: 'amber', heat: heatOnStrip('amber', [mineA, theirB], { seq: 6 }), last: newer, own: [decided] }));
        checkpoint('the own next heat on the strip: the slip steps aside, the page resets');
        const field = [
            entry({ id: 's1', position: 1, name: 'Carla', dragRound: 3, dragBest: 11.8765, isLocal: true }),
            entry({ id: 's2', position: 2, name: 'Bob', dragRound: 3 }),
            entry({ id: 's3', position: 3, name: 'Eve', dragRound: 2, dragBest: 12.5 }),
            entry({ id: 's4', position: 4, name: 'AI 1', dragRound: 1, ai: true }),
            entry({ id: 's5', position: 5, name: 'Dave', dragRound: 1, dnf: true }),
            entry({ id: 's6', position: 6, name: 'Finn' }),
        ];
        await push(driver, { active: true, phase: 'finished', entries: field, drag: dragPayload({ last: newer, own: [decided], bracket: { ...dragPayload().bracket, champion: 1 } }) });
        checkpoint('finished: the drag results card beside the slip');
        await push(driver, { active: true, phase: 'finished', entries: field, drag: dragPayload({ bracket: { ...dragPayload().bracket, roundCount: 0 } }) });
        checkpoint('no rounds: every Reached cell is a placeholder');
    },

    'an empty Lua list arrives as {}': async (driver, checkpoint) => {
        await push(driver, { active: true, phase: 'racing', entries: {}, qualiQueue: {}, provisionalEntries: {}, provisionalAvailable: true, provisionalOpen: true });
        checkpoint('racing with no rows (the abort window)');
        await push(driver, { active: true, phase: 'racing', entries: FIELD, provisionalEntries: {}, provisionalAvailable: true, provisionalOpen: true });
        checkpoint('provisional rows {}: the live rows');
        await push(driver, { active: true, phase: 'qualifying', entries: {}, sectorBar: { states: {} } });
        await push(driver, { active: true, phase: 'qualifying', qualiStaged: true, qualiQueue: {}, entries: {} });
        checkpoint('both quali boards empty');
        await push(driver, { active: true, phase: 'qualiResults', quali: { rows: {} } });
        checkpoint('quali results without rows');
        const emptyDrag = { title: 'Drag race', timers: {}, own: {}, heat: { seq: 1, label: 'Heat 1', entrants: {} }, last: { heat: 1, entrants: {} }, bracket: { rounds: [{ label: 'Round 1', heats: {} }], qual: {} } };
        await push(driver, { active: true, phase: 'drag', entries: {}, drag: emptyDrag });
        checkpoint('drag lists {}');
        await push(driver, {
            active: true, phase: 'finished', entries: {}, idleInfo: true, analysisAvailable: true, analysisOpen: true,
            championship: { active: true, preset: 'F1 points', raceCount: 1, rows: {} },
            tournament: { active: true, classCount: 2, raceCount: 1, rows: {} },
            analysis: { columns: {}, drivers: {}, race: { columns: {}, rows: {}, yourBest: { cells: {} } } },
        });
        checkpoint('finished: tables and analysis without rows');
    },
};

// ---- running a scenario on one side ------------------------------------------------------------------------------

// Lines the Vue app wrote to the console while the scenario ran (its reporter: the mount line, a hook that threw,
// an error after the mount). Node's console, because the runtime evaluates the app in Node's realm.
function captureConsoleInfo() {
    const lines = [];
    const original = console.info;
    console.info = (...args) => lines.push(args.join(' '));
    return { lines, restore: () => { console.info = original; } };
}

export async function runScenario(mount, run, { timers }) {
    const world = createWorld();
    const consoleLines = captureConsoleInfo();
    try {
        const driver = await mount({ world, timers });
        let isMounted = true;
        const unmount = driver.unmount;
        driver.unmount = async () => {
            isMounted = false;
            await unmount();
        };
        // The clock moves one millisecond at a time. The Angular heartbeat is jsdom's setInterval, which re-arms
        // a setTimeout from inside its own callback; a mock tick that jumps past a due time would re-arm it from
        // the end of the jump and drift it against the Vue side's native interval. A real clock does not jump.
        driver.elapse = async ms => {
            for (let i = 0; i < ms; i++) {
                timers.tick(1);
            }
            await driver.settle();
        };
        const record = recorder(driver);
        // A step that cannot run on one side (a button the other side still shows) is a divergence like any other:
        // it ends the transcript with a checkpoint naming it, so the comparison reports it as a difference.
        try {
            await run(driver, record.checkpoint);
        } catch (error) {
            record.log.push({ label: `scenario stopped: ${error.message}`, dom: [], lua: [] });
        }
        if (isMounted) {
            await driver.unmount();
        }
        return { log: record.log, consoleLines: consoleLines.lines, driver };
    } finally {
        consoleLines.restore();
    }
}

export const MOUNT_LINE = '[beamcomp.ui] race HUD: vue app mounted (ui 0.11.0-aicontrol-avoidcars-r1/2026-12-20, shared vuebase-r1 from /ui/modules/apps/BeamCompShared)';

// Run one scenario on the Angular original and on the Vue port (served from `vfs`, so a mutation test can hand in a
// changed copy) and fail unless the two transcripts match. Neither side may have hit an error on the way: the
// Angular original reports none for any scenario here, so the port must not either.
export async function assertParity(name, { timers, vfs }) {
    const run = SCENARIOS[name];
    const original = await runScenario(options => mountAngularApp(APP, options), run, { timers });
    const port = await runScenario(({ world }) => mountVueApp(APP, { world, timers, vfs }), run, { timers });
    assert.ok(original.log.length > 0, 'the scenario recorded checkpoints');
    assert.deepEqual(original.driver.angularErrors, [], 'the Angular original ran without an error');
    assert.deepEqual(port.driver.hostErrors, [], 'nothing reached the game error box');
    assert.deepEqual(port.consoleLines, [MOUNT_LINE], 'the port reported nothing but its mount line');
    assertSameTranscript(port.log, original.log);
}

// The transcripts compared checkpoint by checkpoint, a mismatch reported as the first lines that differ: a whole
// HUD transcript in one deepEqual message is too long to read.
function assertSameTranscript(port, original) {
    assert.deepEqual(port.map(c => c.label), original.map(c => c.label), 'the same checkpoints');
    original.forEach((expected, index) => {
        const actual = port[index];
        assert.deepEqual(actual.lua, expected.lua, `GE payloads at "${expected.label}"`);
        const first = expected.dom.findIndex((line, i) => actual.dom[i] !== line);
        const differs = first >= 0 || actual.dom.length !== expected.dom.length;
        if (differs) {
            const at = first >= 0 ? first : expected.dom.length;
            const around = lines => lines.slice(Math.max(0, at - 3), at + 4).join('\n');
            assert.fail(`DOM at "${expected.label}" differs from line ${at}:\n--- angular\n${around(expected.dom)}\n`
                + `--- vue\n${around(actual.dom)}`);
        }
    });
}
