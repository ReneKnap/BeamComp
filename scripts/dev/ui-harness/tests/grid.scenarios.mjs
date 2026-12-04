// Scenarios of the grid editor, written once and run against both the Angular original and the Vue port. Each
// returns a transcript: at every checkpoint the panel as a tree (tags, the classes that carry meaning, the
// attributes a player or the plan sees, input values, disabled buttons, hidden subtrees, each element's own text),
// the GE payloads sent since the previous checkpoint, which control holds the focus and which help text is up.
// The parity test compares the two transcripts line by line.
//
// Both sides share one mock clock for setTimeout AND Date: the hold's throttle and its ramp read Date.now(). The
// Angular original runs in the jsdom window's own realm, whose Date the mock cannot reach, so its Date.now is
// pointed at the mocked one after the mount.
//
// Two traps of node:test's MockTimers, both handled in enableClock / advanceBy:
//   * A mocked timer is an object that stringifies to "[object Object]". AngularJS's $browser.defer keeps its
//     pending timers in an object keyed by that id, so every pending timer shares one key: once any deferred timer
//     has fired, $timeout.cancel of another one silently fails and the cancelled callback runs anyway. The ids are
//     therefore mapped to numbers, as a browser hands them out.
//   * tick(ms) runs each due timer once at the END time, and a timer scheduled from a callback inside that window
//     waits for the next tick. A repeating timer (the hold) is therefore advanced in small steps.
// The Vue side's animation frame (FitText measures in one) is put on the same clock as a 16 ms timer, which is also
// what the Angular original falls back to in a window without requestAnimationFrame.
//
// A frozen Date has one more trap, on the Vue side: Vue skips a listener that was attached at or after the moment
// the event was first seen (runtime-dom's invoker compares event._vts with invoker.attached), so a click bubbling
// through two Vue listeners attached in the same mocked millisecond would never reach the outer one. Every user
// event is therefore dispatched one millisecond after the one before it, as no two clicks of a real admin coincide.

import assert from 'node:assert/strict';
import { createWorld } from '../lib/world.mjs';
import { mountAngularApp } from '../lib/angular.mjs';
import { mountVueApp } from '../lib/vue.mjs';
import {
    GRIDS, KNOBS, NO_SESSION, RACE_A, RACE_B, RACE_C, RACES, gridData, gridList, gridState, makePlan,
} from './grid.fixtures.mjs';

export const APP = 'BeamCompGridEditor';

// Far from zero on purpose: the hold sends its first step only when Date.now() is SEND_INTERVAL past 0, which a
// real clock always is.
export const CLOCK_START = 1_700_000_000_000;

export function enableClock(t) {
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: CLOCK_START });
    const mockSetTimeout = globalThis.setTimeout;
    const mockClearTimeout = globalThis.clearTimeout;
    const pending = new Map();
    let nextId = 1;
    globalThis.setTimeout = (callback, ms, ...args) => {
        const id = nextId++;
        pending.set(id, mockSetTimeout(() => {
            pending.delete(id);
            callback(...args);
        }, ms));
        return id;
    };
    globalThis.clearTimeout = id => {
        if (pending.has(id)) {
            mockClearTimeout(pending.get(id));
            pending.delete(id);
        }
    };
    window.requestAnimationFrame = callback => setTimeout(() => callback(Date.now()), 16);
    window.cancelAnimationFrame = id => clearTimeout(id);
}

export async function advanceBy(driver, ms, step = 10) {
    for (let done = 0; done < ms; done += step) {
        await driver.advance(Math.min(step, ms - done));
    }
}

// ---- What a checkpoint records -----------------------------------------------------------------------------

// The attributes that reach the player or draw the plan. Angular's own (ng-*), Vue's scope ids and the tooltip
// root marker are deliberately not among them.
const ATTRIBUTES = ['type', 'placeholder', 'min', 'max', 'height', 'transform', 'x', 'y', 'width', 'fill', 'x1', 'y1',
    'x2', 'y2', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-dasharray', 'r', 'text-anchor', 'dy',
    'data-start', 'data-slot'];

// What the long-label fit writes inline (FitText / bcGridFit).
const FIT_STYLES = ['font-size', 'letter-spacing', '--bc-fit-shift', '--bc-fit-dur'];

function isHiddenHere(element) {
    return element.classList.contains('ng-hide') || (element.style && element.style.display === 'none');
}

function ownText(element) {
    return [...element.childNodes]
        .filter(node => node.nodeType === 3)
        .map(node => node.textContent.replace(/\s+/g, ' ').trim())
        .filter(Boolean)
        .join('|');
}

// The panel as lines, one per element, indented by depth. The tooltip box is left out (its look is inline in the
// Vue app and a class in the original); `tip` below records what it says.
export function describePanel(root) {
    const lines = [];
    function walk(element, depth, hidden) {
        if (element.tagName === 'STYLE' || element.classList.contains('bc-tip')) {
            return;
        }
        const isHidden = hidden || isHiddenHere(element);
        const classes = [...element.classList].filter(name => !name.startsWith('ng-')).sort();
        const details = ATTRIBUTES.filter(name => element.hasAttribute(name))
            .map(name => `${name}=${element.getAttribute(name)}`);
        if (element.tagName === 'INPUT') {
            details.push(`value=${element.value}`);
        }
        if (element.tagName === 'BUTTON' && element.disabled) {
            details.push('disabled');
        }
        if (element.style && element.style.backgroundColor) {
            details.push(`background=${element.style.backgroundColor}`);
        }
        for (const property of FIT_STYLES) {
            const value = element.style && element.style.getPropertyValue(property);
            if (value) {
                details.push(`${property}=${value}`);
            }
        }
        const text = ownText(element);
        lines.push(`${'  '.repeat(depth)}${element.tagName.toLowerCase()}${classes.length ? `.${classes.join('.')}` : ''}`
            + `${isHidden ? ' [hidden]' : ''}${details.length ? ` ${details.join(' ')}` : ''}${text ? ` "${text}"` : ''}`);
        for (const child of element.children) {
            walk(child, depth + 1, isHidden);
        }
    }
    if (root) {
        walk(root, 0, false);
    }
    return lines;
}

function panelRoot(driver) {
    return driver.query('.bc-grid');
}

function focusOf(driver) {
    const root = panelRoot(driver);
    const active = driver.host.ownerDocument.activeElement;
    if (!root || !active || !root.contains(active)) {
        return null;
    }
    const controls = [...root.querySelectorAll('input, button')];
    return `${active.tagName.toLowerCase()} #${controls.indexOf(active)}`;
}

function tipOf(driver) {
    const root = panelRoot(driver);
    const box = root && root.querySelector('.bc-tip');
    return box && box.style.display === 'block' ? box.textContent : null;
}

function recorder(driver) {
    const { world } = driver;
    const log = [];
    let luaSeen = 0;
    return {
        log,
        checkpoint(label) {
            log.push({
                label,
                tree: describePanel(panelRoot(driver)),
                lua: world.lua.slice(luaSeen),
                focus: focusOf(driver),
                tip: tipOf(driver),
            });
            luaSeen = world.lua.length;
        },
    };
}

// ---- Input, in the realm of the side under test -------------------------------------------------------------

function realm(driver) {
    return driver.window || globalThis;
}

function textOf(element) {
    return element.textContent.replace(/\s+/g, ' ').trim();
}

// A control the scenario expects and the side under test does not have. The scenarios run on the original first, so
// on the port this is a difference like any other: an assertion, not an error.
function missing(driver, what) {
    return new assert.AssertionError({ message: `no ${what} on the ${driver.side} side` });
}

export function find(driver, selector, index = 0) {
    const found = driver.queryAll(selector)[index];
    if (!found) {
        throw missing(driver, `${selector} [${index}]`);
    }
    return found;
}

export function byText(driver, selector, text, index = 0) {
    const found = driver.queryAll(selector).filter(element => textOf(element) === text)[index];
    if (!found) {
        throw missing(driver, `${selector} "${text}" [${index}]`);
    }
    return found;
}

// A knob, flag or other labelled row of the Layout / Height sections, by the label in its first span.
export function row(driver, label) {
    const found = driver.queryAll('.bc-row').find(element => {
        const first = element.querySelector('span');
        return first && first.parentNode === element && textOf(first) === label;
    });
    if (!found) {
        throw missing(driver, `row "${label}"`);
    }
    return found;
}

export async function dispatch(driver, element, type, init = {}, constructor = 'MouseEvent') {
    if (!element) {
        throw missing(driver, `element for ${type}`);
    }
    await driver.advance(1);
    const Event = realm(driver)[constructor];
    element.dispatchEvent(new Event(type, { bubbles: true, cancelable: true, ...init }));
    await driver.settle();
}

export const click = (driver, element) => dispatch(driver, element, 'click', { button: 0 });

// A stepper press as a browser delivers it: mousedown, then (its default action) the focus moves to the button.
export async function pressDown(driver, button) {
    await dispatch(driver, button, 'mousedown', { button: 0, buttons: 1 });
    button.focus();
    await driver.settle();
}

export async function pressUp(driver, button) {
    await dispatch(driver, button, 'mouseup', { button: 0 });
    await click(driver, button);
}

export async function tap(driver, button) {
    await pressDown(driver, button);
    await pressUp(driver, button);
}

export function stepper(driver, label, text) {
    return byText({ ...driver, queryAll: selector => [...row(driver, label).querySelectorAll(selector)] }, 'button', text);
}

export function field(driver, label) {
    return row(driver, label).querySelector('input');
}

// Typing as the browser reports it: focus, the input's new text, one input event.
export async function typeInto(driver, input, text) {
    input.focus();
    input.value = text;
    await dispatch(driver, input, 'input', {}, 'Event');
}

export const keydown = (driver, element, keyCode) => dispatch(driver, element, 'keydown', { keyCode }, 'KeyboardEvent');

export async function blur(driver, element) {
    element.blur();
    await driver.settle();
}

// The pointer arriving from outside the panel, as a browser reports it: mouseover (which jqLite's emulated
// mouseenter listens to) and mouseenter (which a native listener hears).
export async function enter(driver, element) {
    const outside = driver.host.ownerDocument.body;
    await dispatch(driver, element, 'mouseover', { relatedTarget: outside });
    await dispatch(driver, element, 'mouseenter', { bubbles: false, relatedTarget: outside });
}

export async function leave(driver, element) {
    const outside = driver.host.ownerDocument.body;
    await dispatch(driver, element, 'mouseout', { relatedTarget: outside });
    await dispatch(driver, element, 'mouseleave', { bubbles: false, relatedTarget: outside });
}

export async function hover(driver, element, ms = 1200) {
    await enter(driver, element);
    await driver.advance(ms);
}

export const unhover = leave;

const POINTER = { pointerId: 7, button: 0, buttons: 1, clientX: 200, clientY: 60 };

export const pointer = (driver, element, type, init = {}) => dispatch(driver, element, type, { ...POINTER, ...init }, 'PointerEvent');

export const wheel = (driver, element, init) => dispatch(driver, element, 'wheel', { deltaMode: 0, ...init }, 'WheelEvent');

// ---- Opening the panel --------------------------------------------------------------------------------------

async function openPanel(driver, { seedRace = RACE_A, grids = GRIDS, state = NO_SESSION } = {}) {
    await driver.emit('BeamCompGridData', gridData({ seedRace }));
    await driver.emit('BeamCompGridList', gridList(grids));
    await driver.emit('BeamCompGridState', state);
}

async function openSession(driver, stateOverrides = {}) {
    await openPanel(driver, { state: gridState(stateOverrides) });
}

const loadButton = driver => byText(driver, 'button', 'Load');
const gridRows = driver => driver.queryAll('.bc-grid-opt');

// ---- The scenarios -----------------------------------------------------------------------------------------

// name -> { run(driver, checkpoint) }
export const SCENARIOS = {
    'open: the race list, the saved grids, no session': {
        async run(driver, checkpoint) {
            checkpoint('mounted');
            await driver.emit('BeamCompGridData', gridData({ seedRace: RACE_A }));
            checkpoint('races, the carried race preselected');
            await driver.emit('BeamCompGridList', gridList());
            await driver.emit('BeamCompGridState', NO_SESSION);
            checkpoint('grids and an idle editor');
            await click(driver, find(driver, '.bc-dd-head'));
            checkpoint('race list open: facts under the names, a race without facts shows its name alone');
            await click(driver, find(driver, '.bc-dd-head + .bc-dd-list .bc-dd-opt', 1));
            checkpoint('picked the long race');
            await click(driver, loadButton(driver));
            checkpoint('its grid first, the divider, the rest labelled with their race');
            await click(driver, find(driver, '.bc-dd-head'));
            checkpoint('opening the race list closes the saved grids');
            await driver.clickOutside();
            checkpoint('an outside click closes it');
            await driver.emit('BeamCompGridData', gridData({ seedRace: RACE_C }));
            checkpoint('a later seed never overrides a pick');
            await click(driver, find(driver, '.bc-dd-head'));
            await click(driver, find(driver, '.bc-dd-head + .bc-dd-list .bc-dd-opt', 2));
            checkpoint('the race without facts');
        },
    },
    'a reopened panel restores the running session': {
        async run(driver, checkpoint) {
            await driver.emit('BeamCompGridData', gridData());
            await driver.emit('BeamCompGridState', gridState({ race: RACE_B, name: 'Wide' }));
            checkpoint('anchor and save name restored before the list arrives');
            await driver.emit('BeamCompGridList', gridList());
            await click(driver, loadButton(driver));
            checkpoint('the anchored race owns the first block');
            await driver.emit('BeamCompGridState', gridState({ race: RACE_A, name: 'MainGrid' }));
            checkpoint('a later push keeps the pick and the typed name');
        },
    },
    'Load: one click without a session, two with one': {
        async run(driver, checkpoint) {
            await openPanel(driver);
            await click(driver, loadButton(driver));
            await click(driver, gridRows(driver)[1]);
            checkpoint('loaded on one click, list closed');
            await driver.emit('BeamCompGridState', gridState({ name: 'NewGrid1' }));
            checkpoint('the session runs: name kept for the save');
            await click(driver, loadButton(driver));
            await click(driver, gridRows(driver)[0]);
            checkpoint('first click arms that row');
            await click(driver, gridRows(driver)[3]);
            checkpoint('another row takes the arm');
            await click(driver, find(driver, '.bc-dd-sep'));
            checkpoint('the divider does nothing');
            await click(driver, gridRows(driver)[3]);
            checkpoint('the second click replaces the session');
        },
    },
    'Delete is two-step, one armed thing at a time, closing disarms': {
        async run(driver, checkpoint) {
            await openSession(driver);
            await click(driver, loadButton(driver));
            await click(driver, find(driver, '.bc-grid-del', 1));
            checkpoint('delete armed: sure?');
            await click(driver, gridRows(driver)[0]);
            checkpoint('arming a load disarms the delete');
            await click(driver, find(driver, '.bc-grid-del', 0));
            checkpoint('arming a delete disarms the load, and the row did not load');
            await click(driver, find(driver, '.bc-grid-del', 0));
            checkpoint('second click deletes, nothing cleared by hand');
            await click(driver, find(driver, '.bc-grid-del', 2));
            await click(driver, loadButton(driver));
            await click(driver, loadButton(driver));
            checkpoint('closing and reopening the list disarmed the row');
            await click(driver, find(driver, '.bc-grid-del', 2));
            await driver.clickOutside();
            await click(driver, loadButton(driver));
            checkpoint('an outside click disarms too');
        },
    },
    'a list push prunes what it no longer carries': {
        async run(driver, checkpoint) {
            await openSession(driver);
            await click(driver, loadButton(driver));
            await click(driver, find(driver, '.bc-grid-del', 1));
            await driver.emit('BeamCompGridList', gridList(GRIDS.filter(grid => grid.name !== 'NewGrid1')));
            checkpoint('the armed grid is gone');
            await driver.emit('BeamCompGridList', gridList());
            checkpoint('re-created, it does not come back armed');
            await click(driver, gridRows(driver)[3]);
            await driver.emit('BeamCompGridList', gridList(GRIDS.filter(grid => grid.name !== 'Wide')));
            await driver.emit('BeamCompGridList', gridList());
            checkpoint('an armed load is pruned the same way');
            await driver.emit('BeamCompGridList', gridList([]));
            checkpoint('no grids at all: the list says so and Load stays usable while open');
            await click(driver, loadButton(driver));
            checkpoint('closed, Load greys out');
        },
    },
    'New grid: a race first, a free name per race': {
        async run(driver, checkpoint) {
            await driver.emit('BeamCompGridData', gridData());
            await driver.emit('BeamCompGridList', gridList());
            await driver.emit('BeamCompGridState', NO_SESSION);
            checkpoint('no race picked: New grid greyed out');
            await click(driver, find(driver, '.bc-dd-head'));
            await click(driver, find(driver, '.bc-dd-head + .bc-dd-list .bc-dd-opt', 0));
            await click(driver, loadButton(driver));
            await click(driver, byText(driver, 'button', 'New grid'));
            checkpoint('New grid for a race that has MainGrid and NewGrid1, list closed');
            await driver.emit('BeamCompGridState', gridState());
            await click(driver, byText(driver, 'button', 'Save grid'));
            checkpoint('the suggestion waits in the save row');
            await click(driver, find(driver, '.bc-dd-head'));
            await click(driver, find(driver, '.bc-dd-head + .bc-dd-list .bc-dd-opt', 2));
            checkpoint('re-anchoring moves no save target');
            await click(driver, byText(driver, 'button', 'New grid'));
            checkpoint('a race with no grid gets MainGrid');
        },
    },
    'variants, the carried direction line, Camera to grid, Close': {
        async run(driver, checkpoint) {
            await openSession(driver);
            checkpoint('no carried direction, no line');
            await driver.emit('BeamCompGridState', gridState({ setupDirection: 'reverse' }));
            checkpoint('the race setup runs it in reverse');
            await driver.emit('BeamCompGridState', gridState({ setupDirection: 'reverse', direction: 'reverse' }));
            checkpoint('the two agree: no line');
            await driver.emit('BeamCompGridState', gridState({ setupDirection: 'drag' }));
            checkpoint('as a drag race');
            await driver.emit('BeamCompGridState', gridState({ setupDirection: 'forward', direction: 'drag' }));
            checkpoint('forward, while the Drag layout is edited: cars per heat');
            await driver.emit('BeamCompGridState', gridState({ setupDirection: 'sideways' }));
            checkpoint('an unknown value draws nothing');
            await driver.emit('BeamCompGridState', gridState({ setupDirection: 'reverse' }));
            await driver.emit('BeamCompGridState', gridState());
            checkpoint('a push without it keeps nothing from the one before');
            await click(driver, byText(driver, 'button', 'Reverse'));
            await click(driver, byText(driver, 'button', 'Drag'));
            await click(driver, byText(driver, 'button', 'Forward'));
            await click(driver, byText(driver, 'button', 'Camera to grid'));
            await click(driver, byText(driver, 'button', 'Close'));
            checkpoint('direction, camera and close calls');
        },
    },
    'steppers: a tap is one step, clamped like GE': {
        async run(driver, checkpoint) {
            await openSession(driver);
            await tap(driver, stepper(driver, 'Row gap', '−1'));
            checkpoint('row gap 8 -> 7, one send for one tap');
            await driver.emit('BeamCompGridState', gridState({ knobs: { ...KNOBS, rowGap: 7 } }));
            await tap(driver, stepper(driver, 'Behind start line', '+'));
            await tap(driver, stepper(driver, 'Behind start line', '+'));
            checkpoint('fine steps count from the echo, not from the field');
            await tap(driver, stepper(driver, 'Number of rows', '+1'));
            checkpoint('the unpinned axis starts at 0 and clamps to 1');
            await driver.emit('BeamCompGridState', gridState({ knobs: { ...KNOBS, rows: 32, columns: null } }));
            await tap(driver, stepper(driver, 'Number of rows', '+1'));
            checkpoint('rows stop at 32');
            await driver.emit('BeamCompGridState', gridState({ knobs: { ...KNOBS, colGap: 0.02 } }));
            await tap(driver, stepper(driver, 'Column gap', '−'));
            checkpoint('a gap stops at 0');
            await keydown(driver, stepper(driver, 'Shift sideways', '+1'), 13);
            await keydown(driver, stepper(driver, 'Shift sideways', '+1'), 32);
            await keydown(driver, stepper(driver, 'Shift sideways', '+1'), 65);
            checkpoint('Enter and Space step once each, other keys nothing');
            await click(driver, byText(driver, '.bc-knob .bc-seg button', 'On'));
            checkpoint('Mirror On sends a Lua boolean');
            await driver.emit('BeamCompGridState', gridState({ knobs: { ...KNOBS, mirror: true } }));
            await click(driver, byText(driver, '.bc-knob .bc-seg button', 'Off'));
            checkpoint('the highlight follows the echo; Off sends false');
        },
    },
    'holding a stepper repeats, throttles and sends the last value': {
        async run(driver, checkpoint) {
            await openSession(driver);
            const plus = stepper(driver, 'Row gap', '+1');
            await pressDown(driver, plus);
            checkpoint('the press is the first step');
            await advanceBy(driver, 390);
            checkpoint('no repeat before 400 ms');
            await advanceBy(driver, 710);
            checkpoint('repeating, at most one send per 100 ms');
            await driver.emit('BeamCompGridState', gridState({ knobs: { ...KNOBS, rowGap: 9 } }));
            checkpoint('an older echo does not yank the held field back');
            await advanceBy(driver, 2500);
            checkpoint('the ramp reached 25 steps a second');
            await pressUp(driver, plus);
            checkpoint('released: the last value goes out once');
            await advanceBy(driver, 1000);
            checkpoint('nothing after the release');
            const minus = stepper(driver, 'Column gap', '−1');
            await pressDown(driver, minus);
            await advanceBy(driver, 3000);
            await leave(driver, minus);
            checkpoint('held below zero it parks at 0; leaving the button ends the hold');
            await dispatch(driver, minus, 'mousedown', { button: 2 });
            await driver.advance(1000);
            checkpoint('a right press starts nothing');
            await pressDown(driver, minus);
            await dispatch(driver, minus, 'mousedown', { button: 0 });
            await pressUp(driver, minus);
            checkpoint('a second press while one is held starts nothing');
        },
    },
    'a typed number applies after the pause, on Enter, on blur': {
        async run(driver, checkpoint) {
            await openSession(driver);
            const rowGap = field(driver, 'Row gap');
            await typeInto(driver, rowGap, '1');
            await driver.advance(500);
            await typeInto(driver, rowGap, '12');
            await driver.advance(749);
            checkpoint('the pause restarts with every change');
            await driver.advance(1);
            checkpoint('sent after 750 ms without a keystroke');
            await driver.emit('BeamCompGridState', gridState({ knobs: { ...KNOBS, rowGap: 12 } }));
            await keydown(driver, rowGap, 13);
            checkpoint('Enter after the pause sends nothing twice');
            await typeInto(driver, rowGap, '5');
            await keydown(driver, rowGap, 13);
            checkpoint('Enter sends at once');
            await typeInto(driver, rowGap, '6');
            await keydown(driver, rowGap, 65);
            await driver.advance(700);
            await keydown(driver, rowGap, 65);
            await driver.advance(700);
            checkpoint('any key restarts the pause');
            await blur(driver, rowGap);
            checkpoint('blur sends');
            const rows = field(driver, 'Number of rows');
            await typeInto(driver, rows, '50');
            await driver.advance(750);
            await driver.emit('BeamCompGridState', gridState({ knobs: { ...KNOBS, rows: 32, columns: null } }));
            checkpoint('the echo leaves a field that is being typed in alone');
            await blur(driver, rows);
            checkpoint('blur with nothing new to send puts the echo back');
            await typeInto(driver, field(driver, 'Rotate grid'), '');
            await driver.advance(750);
            await keydown(driver, field(driver, 'Rotate grid'), 13);
            checkpoint('an empty field sends nothing and reads its value again');
            await typeInto(driver, field(driver, 'Column gap'), '3');
            await tap(driver, stepper(driver, 'Column gap', '+1'));
            checkpoint('± after typing: the typed number goes first, the step counts on from it');
            await typeInto(driver, field(driver, 'Shift sideways'), '2');
            await driver.emit('BeamCompGridState', gridState({ starts: [0, 4], activeSegment: 2 }));
            await driver.advance(750);
            checkpoint('a push that moves the target drops the typing unsent');
        },
    },
    'the preview count: a refused number waits for Enter, the drag count has its own label': {
        async run(driver, checkpoint) {
            await openSession(driver);
            const preview = field(driver, 'Preview / warn above');
            await typeInto(driver, preview, '40');
            await driver.advance(750);
            checkpoint('40 is above max: nothing after the pause');
            await driver.emit('BeamCompGridState', gridState());
            checkpoint('a push leaves the refused text standing');
            await keydown(driver, preview, 13);
            checkpoint('Enter clamps it to 32');
            await typeInto(driver, preview, '0');
            await blur(driver, preview);
            checkpoint('0 after a refused 40 changes no model: nothing to settle');
            await typeInto(driver, preview, '5');
            await typeInto(driver, preview, '0');
            await blur(driver, preview);
            checkpoint('0 after 5 is refused: blur reads its text and clamps it to 1');
            await driver.emit('BeamCompGridState', gridState({ previewCount: 1 }));
            await tap(driver, stepper(driver, 'Preview / warn above', '−'));
            checkpoint('the stepper stops at 1');
            await driver.emit('BeamCompGridState', gridState({ direction: 'drag', previewCount: 2 }));
            await tap(driver, stepper(driver, 'Cars per heat', '+'));
            checkpoint('Drag: cars per heat');
        },
    },
    'breakpoints: step, typed draft, Enter, Add breakpoint, Remove, part chips': {
        async run(driver, checkpoint) {
            await openSession(driver);
            const breakpoint = field(driver, 'Breakpoint at P');
            await tap(driver, stepper(driver, 'Breakpoint at P', '+'));
            checkpoint('stepped to P2: the dashed line, P2 to P4 outlined, the window centred on it');
            await click(driver, byText(driver, 'button', 'Add breakpoint'));
            checkpoint('Add breakpoint sends the GE slot of P2');
            await typeInto(driver, breakpoint, '7');
            checkpoint('typed P7: a draft in part 2');
            await keydown(driver, breakpoint, 13);
            checkpoint('Enter adds it');
            await typeInto(driver, breakpoint, '5');
            checkpoint('P5 already starts a part: no line');
            await typeInto(driver, breakpoint, '0');
            await click(driver, byText(driver, 'button', 'Add breakpoint'));
            checkpoint('below P1 is refused');
            await typeInto(driver, breakpoint, '');
            await click(driver, byText(driver, 'button', 'Add breakpoint'));
            checkpoint('an empty field adds nothing');
            await typeInto(driver, breakpoint, '3');
            await blur(driver, breakpoint);
            checkpoint('blur settles a typed draft');
            await click(driver, byText(driver, '.bc-seg button', 'P5'));
            checkpoint('a chip selects its part');
            await driver.emit('BeamCompGridState', gridState({ activeSegment: 2 }));
            await click(driver, byText(driver, 'button', 'Remove'));
            checkpoint('part 2 can be removed');
            await driver.emit('BeamCompGridState', gridState({ starts: [0], activeSegment: 1 }));
            checkpoint('one part: no chips, Remove greyed out');
            await driver.emit('BeamCompGridState', gridState({ starts: [0, 4, 12], activeSegment: 3 }));
            checkpoint('a part past the preview says so');
            await driver.emit('BeamCompGridState', gridState({ starts: [0, 4, 7], activeSegment: 3 }));
            checkpoint('a part of one position');
        },
    },
    'the plan: drag, wheel zoom, a dot click, the press log': {
        async run(driver, checkpoint) {
            await openSession(driver, { previewCount: 32, starts: [0, 12] });
            const strip = find(driver, '.bc-plan');
            checkpoint('a long field: the window at the start line');
            await pointer(driver, strip, 'pointerdown');
            await dispatch(driver, strip, 'mousedown', { button: 0 });
            await pointer(driver, strip, 'pointermove', { clientX: 202 });
            checkpoint('inside the click slop nothing moves');
            await pointer(driver, strip, 'pointermove', { clientX: 120, clientY: 50 });
            await pointer(driver, strip, 'pointermove', { clientX: 40, clientY: 40 });
            await pointer(driver, strip, 'pointerup', { buttons: 0 });
            checkpoint('dragged left: the window follows, no log line');
            await wheel(driver, strip, { deltaY: -300, clientX: 100, clientY: 50 });
            checkpoint('zoomed in around the cursor');
            await wheel(driver, strip, { deltaY: 3, deltaMode: 1, clientX: 100, clientY: 50 });
            checkpoint('line mode converts');
            await wheel(driver, strip, { deltaY: 20000 });
            await wheel(driver, strip, { deltaY: 20000 });
            await wheel(driver, strip, { deltaY: 20000 });
            await wheel(driver, strip, { deltaY: 20000 });
            checkpoint('zoomed fully out: small dots, no labels');
            await driver.emit('BeamCompGridState', gridState({ previewCount: 32, starts: [0, 12], knobs: { ...KNOBS, rowGap: 9 } }));
            checkpoint('a push no longer moves a window the admin moved');
            await driver.emit('BeamCompGridState', gridState({ previewCount: 32, starts: [0, 12], activeSegment: 2 }));
            checkpoint('a new edit target: the window jumps to part 2');
            await typeInto(driver, field(driver, 'Row gap'), '6');
            const dot = driver.queryAll('.bc-plan-dot circle')[3];
            await pointer(driver, dot, 'pointerdown');
            await pointer(driver, dot, 'pointerup', { buttons: 0 });
            checkpoint('a dot click: the typed knob first, then its part, its number in the field');
            await driver.advance(0);
            checkpoint('focus in Breakpoint at P');
            await driver.emit('BeamCompGridState', gridState({ previewCount: 32, starts: [0, 12], activeSegment: 1 }));
            checkpoint('the clicked number survives the echo, the window stays');
            await pointer(driver, strip, 'pointerdown', { clientX: 300 });
            await pointer(driver, strip, 'pointermove', { clientX: 260 });
            await pointer(driver, strip, 'pointercancel', { buttons: 0 });
            checkpoint('a press the engine cancelled is logged');
            await pointer(driver, strip, 'pointerdown', { clientX: 300 });
            await pointer(driver, strip, 'pointermove', { clientX: 280 });
            await pointer(driver, strip, 'pointermove', { clientX: 250, buttons: 0 });
            checkpoint('a move with the button up ends the press');
            await pointer(driver, strip, 'pointerdown', { clientX: 300 });
            await wheel(driver, strip, { deltaY: -100, clientX: 300, clientY: 60 });
            await pointer(driver, strip, 'pointerup', { buttons: 0 });
            checkpoint('a press with a wheel turn is no click');
            await dispatch(driver, strip, 'mousedown', { button: 0, clientX: 100, clientY: 60 });
            await dispatch(driver, strip, 'mousemove', { buttons: 1, clientX: 160, clientY: 60 });
            await dispatch(driver, strip, 'mouseup', { clientX: 160, clientY: 60 });
            checkpoint('a press with no pointerdown rides on mouse events');
            await pointer(driver, strip, 'pointerdown', { clientX: 300 });
            await pointer(driver, strip, 'pointerup', { buttons: 0 });
            checkpoint('a click beside the dots does nothing');
        },
    },
    'a field that fits: a drag that cannot move it is logged': {
        async run(driver, checkpoint) {
            await openSession(driver, { previewCount: 2, starts: [0] });
            const strip = find(driver, '.bc-plan');
            await pointer(driver, strip, 'pointerdown');
            await pointer(driver, strip, 'pointermove', { clientX: 1200, clientY: 900 });
            await pointer(driver, strip, 'pointerup', { clientX: 1200, clientY: 900, buttons: 0 });
            checkpoint('dragged to the clamp: the last dot at the edge');
            await pointer(driver, strip, 'pointerdown');
            await pointer(driver, strip, 'pointermove', { clientX: 300, clientY: 160 });
            await pointer(driver, strip, 'pointerup', { clientX: 300, clientY: 160, buttons: 0 });
            checkpoint('a drag that cannot move the window is logged');
            await driver.unmount();
            checkpoint('unmounted');
        },
    },
    'height options: revealed on demand, kept across a session': {
        async run(driver, checkpoint) {
            await openSession(driver);
            checkpoint('collapsed');
            await click(driver, byText(driver, 'button', 'Height options'));
            checkpoint('revealed: the drop knobs, a missing knob shows its default');
            await tap(driver, stepper(driver, 'Drop starts higher', '+'));
            await click(driver, stepper(driver, 'Disable downcast', 'On'));
            checkpoint('a knob and a switch of this part');
            await driver.emit('BeamCompGridState', NO_SESSION);
            await driver.emit('BeamCompGridState', gridState({ knobDefaults: {} }));
            checkpoint('the session ended and came back: still revealed; no default known reads -');
            await click(driver, byText(driver, 'button', 'Hide height options'));
            checkpoint('collapsed again');
        },
    },
    'Save: reveal, no spaces, Enter, the overwrite hint, the default': {
        async run(driver, checkpoint) {
            await openSession(driver);
            checkpoint('nothing saved yet: no default to make');
            await click(driver, byText(driver, 'button', 'Save grid'));
            checkpoint('the name row');
            const name = find(driver, 'input[type=text]');
            await typeInto(driver, name, 'Main Grid');
            await keydown(driver, name, 13);
            checkpoint('a space disables the save, Enter does nothing');
            await typeInto(driver, name, ' Fast ');
            checkpoint('the name is trimmed');
            await keydown(driver, name, 13);
            checkpoint('saved: the row collapses, the name stays');
            await click(driver, byText(driver, 'button', 'Save grid'));
            checkpoint('reopened: it overwrites Fast');
            await click(driver, find(driver, '.bc-grid-ok'));
            await click(driver, byText(driver, 'button', "Make 'Fast' the default of this race"));
            checkpoint('saved again with the check mark; made the default');
            await click(driver, byText(driver, 'button', 'Save grid'));
            await typeInto(driver, name, '');
            await click(driver, find(driver, '.bc-grid-ok'));
            checkpoint('an empty name saves nothing');
        },
    },
    'an empty Lua list arrives as {}': {
        async run(driver, checkpoint) {
            await driver.emit('BeamCompGridData', { races: {}, seedRace: RACE_A });
            await driver.emit('BeamCompGridList', { grids: {} });
            await driver.emit('BeamCompGridState', NO_SESSION);
            checkpoint('no races, no grids, no session');
            await driver.emit('BeamCompGridData', gridData());
            await driver.emit('BeamCompGridList', gridList());
            await driver.emit('BeamCompGridState', gridState({
                starts: [0], plan: { poses: {}, boundaries: {}, parts: {}, start: { dx: 0, dy: 1 } },
            }));
            checkpoint('a session with an empty plan');
            await driver.emit('BeamCompGridState', gridState({ plan: { ...makePlan({ starts: [0] }), boundaries: {} } }));
            checkpoint('a one-part plan sends its boundaries as {}');
            await click(driver, loadButton(driver));
            await click(driver, find(driver, '.bc-grid-del', 0));
            await driver.emit('BeamCompGridList', { grids: {} });
            await driver.emit('BeamCompGridList', gridList());
            checkpoint('the {} push still disarmed the row');
        },
    },
    'the session ends under a typed number and a held stepper': {
        async run(driver, checkpoint) {
            await openSession(driver);
            await typeInto(driver, field(driver, 'Row gap'), '3');
            await driver.emit('BeamCompGridState', NO_SESSION);
            await driver.advance(1000);
            checkpoint('the typed number goes unsent');
            await driver.emit('BeamCompGridState', gridState());
            await pressDown(driver, stepper(driver, 'Column gap', '+1'));
            await advanceBy(driver, 1300);
            await driver.emit('BeamCompGridState', NO_SESSION);
            checkpoint('the held stepper went with its section and sent its last value');
            await driver.emit('BeamCompGridState', gridState());
            await advanceBy(driver, 1000);
            checkpoint('and stopped: a new session gets no step from the old press');
        },
    },
};

// jsdom lays nothing out, so the long-label fit is measured against sizes stubbed on the very elements it reads: a
// cell 100 px wide, and a text 7 px per character at 13px that narrows with the font size the fit sets.
function stubFitGeometry(driver) {
    for (const clip of driver.queryAll('.bc-fit-clip')) {
        Object.defineProperty(clip, 'clientWidth', { configurable: true, get: () => 100 });
        const text = clip.querySelector('.bc-fit-text');
        Object.defineProperty(text, 'scrollWidth', { configurable: true,
            get: () => text.textContent.length * 7 * (parseFloat(text.style.fontSize) || 13) / 13 });
    }
}

// Names that fit (13 characters), fit after the shrink (15), shrink to the floor and scroll a little (18) and a lot.
const FIT_RACES = [
    { id: RACE_A, label: 'Grinder Grand P', detail: 'circuit · 3 laps' },
    { id: RACE_B, label: 'The Very Long Sprint Across The Whole Map And Back Again' },
    { id: RACE_C, label: 'No Facts Race' },
    { id: 'gridmap_v2/timeTrial/eighteen', label: 'Grinder Grand Prix' },
];

SCENARIOS['long names shrink first, then scroll, and are measured again when they change'] = {
    async run(driver, checkpoint) {
        await driver.emit('BeamCompGridData', { races: FIT_RACES, seedRace: RACE_A });
        await driver.emit('BeamCompGridList', gridList());
        await driver.emit('BeamCompGridState', NO_SESSION);
        await click(driver, find(driver, '.bc-dd-head'));
        stubFitGeometry(driver);
        await driver.advance(20);
        checkpoint('the head shrinks to fit; in the list one fits, one shrinks, two scroll');
        await click(driver, find(driver, '.bc-dd-head + .bc-dd-list .bc-dd-opt', 1));
        stubFitGeometry(driver);
        await driver.advance(20);
        checkpoint('a new head label is measured again');
        await click(driver, loadButton(driver));
        stubFitGeometry(driver);
        await driver.advance(20);
        checkpoint('the saved-grid names');
    },
};

// Every control with hover help, in the order the parity test hovers them. Each entry finds the element on
// either side and prepares the panel state it needs.
export const TIP_TARGETS = [
    ['the race row', d => row(d, 'Race')],
    ['New grid', d => byText(d, 'button', 'New grid')],
    ['Load', d => loadButton(d)],
    ['Variant', d => find(d, '.bc-section .bc-seg')],
    ['Camera to grid', d => byText(d, 'button', 'Camera to grid')],
    ['the plan', d => find(d, '.bc-plan')],
    ['Breakpoint at P', d => row(d, 'Breakpoint at P')],
    ['Add breakpoint', d => byText(d, 'button', 'Add breakpoint')],
    ['Remove', d => byText(d, 'button', 'Remove')],
    ['Parts label', d => row(d, 'Parts').querySelector('span')],
    ['Parts chips', d => row(d, 'Parts').querySelector('.bc-seg')],
    ['Mirror', d => row(d, 'Mirror')],
    ...['Behind start line', 'Shift sideways', 'Rotate grid', 'Row gap', 'Column gap', 'Number of rows',
        'Number of columns'].map(label => [label, d => row(d, label)]),
    ['Preview / warn above', d => row(d, 'Preview / warn above')],
    ['Height options', d => byText(d, 'button', 'Hide height options')],
    ...['Drop starts higher', 'Lift above ground', 'Disable downcast', 'Disable slope'].map(label => [label, d => row(d, label)]),
    ['Save grid', d => byText(d, 'button', 'Save grid')],
    ['Name label', d => row(d, 'Name').querySelector('span')],
    ['Name field', d => find(d, 'input[type=text]')],
    ['the check mark', d => find(d, '.bc-grid-ok')],
    ['Make default', d => find(d, '.bc-section:last-child .bc-mini')],
    ['Close', d => byText(d, 'button', 'Close')],
];

SCENARIOS['hover help: every control, every state of the Default tip'] = {
    async run(driver, checkpoint) {
        await openSession(driver);
        await click(driver, byText(driver, 'button', 'Height options'));
        await click(driver, byText(driver, 'button', 'Save grid'));
        for (const [name, target] of TIP_TARGETS) {
            const element = target(driver);
            await hover(driver, element);
            checkpoint(`help: ${name}`);
            await unhover(driver, element);
        }
        await click(driver, loadButton(driver));
        await hover(driver, find(driver, '.bc-grid-opt-name', 0));
        checkpoint('help: a saved grid');
        await unhover(driver, find(driver, '.bc-grid-opt-name', 0));
        await hover(driver, find(driver, '.bc-grid-del', 0));
        checkpoint('help: its delete');
        await unhover(driver, find(driver, '.bc-grid-del', 0));
        await hover(driver, find(driver, '.bc-dd-sep .bc-grid-opt-name'));
        checkpoint('the divider has none');
        await driver.emit('BeamCompGridState', gridState({ direction: 'drag' }));
        await hover(driver, row(driver, 'Cars per heat'));
        checkpoint('help: cars per heat');
        const makeDefault = () => find(driver, '.bc-section:last-child .bc-mini');
        for (const [label, state] of [
            ['saved under the race default', gridState({ name: 'MainGrid' })],
            ['saved, another grid is the default', gridState({ name: 'NewGrid1' })],
            ['the race has no grid of its own', gridState({ race: RACE_C, name: 'Copy' })],
        ]) {
            await driver.emit('BeamCompGridState', state);
            await hover(driver, makeDefault());
            checkpoint(`Default help: ${label}`);
            await unhover(driver, makeDefault());
        }
        await hover(driver, makeDefault(), 600);
        await click(driver, makeDefault());
        await driver.advance(600);
        checkpoint('a click cancels the help');
        await hover(driver, byText(driver, 'button', 'Close'));
        await dispatch(driver, panelRoot(driver).querySelector('.bc-scroll'), 'scroll', { bubbles: false }, 'Event');
        checkpoint('a scroll hides it');
    },
};

// ---- Running a scenario on one side -------------------------------------------------------------------------

export async function runScenario(mount, scenario, { timers }) {
    const world = createWorld();
    const driver = await mount({ world, timers });
    if (driver.window) {
        driver.window.Date.now = () => Date.now();
        driver.window.localStorage.removeItem('apps:beamComp.tooltips');
    } else {
        window.localStorage.removeItem('apps:beamComp.tooltips');
    }
    let isMounted = true;
    const unmount = driver.unmount;
    driver.unmount = async () => {
        isMounted = false;
        await unmount();
    };
    const record = recorder(driver);
    await scenario.run(driver, record.checkpoint);
    if (isMounted) {
        await driver.unmount();
        record.checkpoint('unmounted at the end');
    }
    return record.log;
}

// What differs by design between the two sides, and nothing else (tested in grid.parity.test.mjs):
//   * the Vue plan writes one extra line for each of its first presses (`plan first press <n> of <N>, ...`), the
//     in-game proof of its drag that the task asks for (memory beamng-ui-drag-needs-pointer-events).
//   * the saved-grid divider reads `other races (copy)`, without the dashes the Angular original framed it with
//     (owner decision 2026-12-02, no dashes in shipped text). A shorter text fits differently, so the divider's
//     line keeps its place in the tree and its text, and drops the fitted size and scroll it measured.
const FIRST_PRESS_LINE = /^beamcomp_init\.note_grid_plan\('first press \d+ of \d+, /;
const DIVIDER_TEXTS = ['"— other races (copy) —"', '"other races (copy)"'];

function normaliseDivider(line) {
    if (!DIVIDER_TEXTS.some(text => line.endsWith(text))) {
        return line;
    }
    return `${line.match(/^ */)[0]}divider "other races (copy)"`;
}

export function normaliseTranscript(transcript) {
    return transcript.map(checkpoint => ({
        ...checkpoint,
        tree: checkpoint.tree.map(normaliseDivider),
        lua: checkpoint.lua.filter(line => !FIRST_PRESS_LINE.test(line)),
    }));
}

export function mountAngular(options) {
    return mountAngularApp(APP, options);
}

export function mountVue(vfs) {
    return options => mountVueApp(APP, { ...options, vfs });
}

// Run one scenario on the Angular original and on the Vue port (served from `vfs`, so a mutation test can hand
// in a changed copy) and fail unless the two transcripts match. Until the Vue port exists, `port` is the original
// again: the scenarios are characterization tests of the Angular app first.
export async function assertParity(name, { timers, vfs, port = mountVue(vfs) }) {
    const scenario = SCENARIOS[name];
    const original = await runScenario(mountAngular, scenario, { timers });
    const ported = await runScenario(port, scenario, { timers });
    assert.ok(original.length > 1, 'the scenario recorded checkpoints');
    assert.deepEqual(normaliseTranscript(ported), normaliseTranscript(original));
}

export { RACE_A, RACE_B, RACE_C, RACES };
