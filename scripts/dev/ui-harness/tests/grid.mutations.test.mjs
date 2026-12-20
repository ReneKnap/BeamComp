// The grid editor's promises, each broken once in an in-memory copy of the Vue sources (the files on disk are never
// touched) and caught by a named check: the check first passes on the real sources, then must fail on the mutant.
// vfs.mutate throws when its pattern is absent, so a mutation that changed nothing cannot count as caught. Kept
// beside mutations.test.mjs rather than in it, so the three app parts of the Vue migration never edit one file.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createVfs } from '../lib/vfs.mjs';
import { installDom } from '../lib/dom.mjs';
import { assertParity, enableClock } from './grid.scenarios.mjs';
import {
    assertFirstPressLines, assertMountLine, assertPointerCapture, assertTypingGuard, assertTypingGuardFallback,
} from './grid.checks.mjs';

await installDom();

const APP = '/ui/modules/apps/BeamCompGridEditor';

const parity = name => options => assertParity(name, options);

const MUTATIONS = [
    {
        what: 'a number field ignores its max',
        file: `${APP}/ModelInput.vue`,
        find: 'min: props.min, max: props.max });',
        replace: 'min: props.min });',
        check: parity('the preview count: a refused number waits for Enter, the drag count has its own label'),
    },
    {
        what: 'a field is rewritten while the admin types',
        file: `${APP}/ModelInput.vue`,
        find: '    if (value !== lastModel) {\n        render(value);\n    }',
        replace: '    render(value);',
        check: parity('the preview count: a refused number waits for Enter, the drag count has its own label'),
    },
    {
        what: 'a change event fires although the model did not change',
        file: `${APP}/ModelInput.vue`,
        find: '    if (model === lastModel) {\n        return;\n    }\n',
        replace: '',
        check: parity('the preview count: a refused number waits for Enter, the drag count has its own label'),
    },
    {
        what: 'a typed name is not trimmed',
        file: `${APP}/ModelInput.vue`,
        find: 'const text = field.value.value.trim();',
        replace: 'const text = field.value.value;',
        check: parity('Save: reveal, no spaces, Enter, the overwrite hint, the default'),
    },
    {
        what: 'the typing pause is shorter',
        file: `${APP}/editing.js`,
        find: 'const TYPE_DELAY = 750;',
        replace: 'const TYPE_DELAY = 500;',
        check: parity('a typed number applies after the pause, on Enter, on blur'),
    },
    {
        what: 'the echo overwrites a field that is being typed in',
        file: `${APP}/editing.js`,
        find: 'if (!isHeld(field) && !isTyping(field)) {',
        replace: 'if (!isHeld(field)) {',
        check: parity('a typed number applies after the pause, on Enter, on blur'),
    },
    {
        what: 'a push that moves the target keeps the typed number',
        file: `${APP}/editing.js`,
        find: 'typing.target !== editTarget()',
        replace: 'false',
        check: parity('a typed number applies after the pause, on Enter, on blur'),
    },
    {
        what: 'a tap sends its step twice',
        file: `${APP}/editing.js`,
        find: 'if (held.send && held.sentValue !== held.value) {',
        replace: 'if (held.send) {',
        check: parity('steppers: a tap is one step, clamped like GE'),
    },
    {
        what: 'a held stepper sends twice as often',
        file: `${APP}/editing.js`,
        find: 'const SEND_INTERVAL = 100;',
        replace: 'const SEND_INTERVAL = 50;',
        check: parity('holding a stepper repeats, throttles and sends the last value'),
    },
    {
        what: 'a held stepper is not clamped per tick',
        file: `${APP}/editing.js`,
        find: 'held.value = held.clamp(held.value + delta);',
        replace: 'held.value = held.value + delta;',
        check: parity('holding a stepper repeats, throttles and sends the last value'),
    },
    {
        what: 'the repeat starts sooner',
        file: `${APP}/hold.js`,
        find: 'const HOLD_DELAY = 400;',
        replace: 'const HOLD_DELAY = 300;',
        check: parity('holding a stepper repeats, throttles and sends the last value'),
    },
    {
        what: 'leaving the held button does not end the hold',
        file: `${APP}/hold.js`,
        find: "    button.addEventListener('mouseleave', release);\n",
        replace: '',
        check: parity('holding a stepper repeats, throttles and sends the last value'),
    },
    {
        what: 'a section that goes away leaves its held stepper running',
        file: `${APP}/hold.js`,
        find: '    return function destroy() {\n        release();',
        replace: '    return function destroy() {',
        check: parity('the session ends under a typed number and a held stepper'),
    },
    {
        what: 'closing the saved-grid list leaves a row armed',
        file: `${APP}/editor.js`,
        find: "        if (field !== 'loadName') {\n            armedLoad.value = '';\n            armedDelete.value = '';\n        }",
        replace: '',
        check: parity('Delete is two-step, one armed thing at a time, closing disarms'),
    },
    {
        what: 'a list push keeps an armed delete it no longer carries',
        file: `${APP}/editor.js`,
        find: "        if (armedDelete.value && !gridsByKey[armedDelete.value]) {\n            armedDelete.value = '';\n        }",
        replace: '',
        check: parity('a list push prunes what it no longer carries'),
    },
    {
        what: 'a row loads on one click while a session runs',
        file: `${APP}/editor.js`,
        find: 'if (state.value.active && armedLoad.value !== option.v) {',
        replace: 'if (false) {',
        check: parity('Load: one click without a session, two with one'),
    },
    {
        what: 'the delete click reaches the row',
        file: `${APP}/AnchorSection.vue`,
        find: '@click.stop="editor.deleteGrid(option.v)"',
        replace: '@click="editor.deleteGrid(option.v)"',
        check: parity('Delete is two-step, one armed thing at a time, closing disarms'),
    },
    {
        what: 'a race without facts gets an empty facts line',
        file: `${APP}/AnchorSection.vue`,
        find: '<div v-if="option.detail" class="bc-race-facts">',
        replace: '<div class="bc-race-facts">',
        check: parity('open: the race list, the saved grids, no session'),
    },
    {
        what: 'a Lua {} reaches the grid list',
        file: `${APP}/editor.js`,
        find: 'grids.value = asArray(payload && payload.grids);',
        replace: 'grids.value = (payload && payload.grids) || [];',
        check: parity('an empty Lua list arrives as {}'),
    },
    {
        what: 'the carried direction is kept from an earlier push',
        file: `${APP}/editor.js`,
        find: 'const next = { ...(payload || state.value) };',
        replace: 'const next = { ...state.value, ...(payload || {}) };',
        check: parity('variants, the carried direction line, Camera to grid, Close'),
    },
    {
        what: 'the save name is suggested across all races',
        file: `${APP}/grids.js`,
        find: "return grids.some(grid => grid && grid.race === race && grid.name === name);",
        replace: 'return grids.some(grid => grid && grid.name === name);',
        check: parity('New grid: a race first, a free name per race'),
    },
    {
        what: 'a name with a space can be saved',
        file: `${APP}/editor.js`,
        find: 'return Boolean(state.value.active && form.saveName && !/\\s/.test(form.saveName));',
        replace: 'return Boolean(state.value.active && form.saveName);',
        check: parity('Save: reveal, no spaces, Enter, the overwrite hint, the default'),
    },
    {
        what: 'the display slot is off by one',
        file: `${APP}/knobs.js`,
        find: 'return Number(slot) + 1;',
        replace: 'return Number(slot);',
        check: parity('breakpoints: step, typed draft, Enter, Add breakpoint, Remove, part chips'),
    },
    {
        what: 'the width pins lose their upper bound',
        file: `${APP}/knobs.js`,
        find: 'export const AXIS_PIN_MAX = 32;',
        replace: 'export const AXIS_PIN_MAX = 64;',
        check: parity('steppers: a tap is one step, clamped like GE'),
    },
    {
        what: 'the click slop shrinks',
        file: `${APP}/drag.js`,
        find: 'const CLICK_SLOP = 4;',
        replace: 'const CLICK_SLOP = 1;',
        check: parity('the plan: drag, wheel zoom, a dot click, the press log'),
    },
    {
        what: 'a drag that cannot move the window is not logged',
        file: `${APP}/plan.js`,
        find: "if (report.ended === 'pointerup' && !isStuck) {",
        replace: "if (report.ended === 'pointerup') {",
        check: parity('a field that fits: a drag that cannot move it is logged'),
    },
    {
        what: 'a dot click leaves the focus where it was',
        file: `${APP}/plan.js`,
        find: '        setTimeout(editor.focusBreakpoint, 0);\n',
        replace: '',
        check: parity('the plan: drag, wheel zoom, a dot click, the press log'),
    },
    {
        what: 'the echo overwrites a clicked breakpoint',
        file: `${APP}/plan.js`,
        find: "        } else if (draft === 'clicked') {\n            editor.edit.breakpointDisplay = view.clicked;\n",
        replace: "        } else if (draft === 'clicked') {\n",
        check: parity('the plan: drag, wheel zoom, a dot click, the press log'),
    },
    {
        what: 'the first presses go unlogged',
        file: `${APP}/plan.js`,
        find: 'const FIRST_PRESSES_LOGGED = 3;',
        replace: 'const FIRST_PRESSES_LOGGED = 0;',
        check: assertFirstPressLines,
    },
    {
        what: 'the press takes no pointer capture',
        file: `${APP}/drag.js`,
        find: '            strip.setPointerCapture(event.pointerId);\n',
        replace: '',
        check: assertPointerCapture,
    },
    {
        what: 'the height reveal is lost with the session',
        file: `${APP}/GridEditor.vue`,
        find: '            <HeightSection />',
        replace: '            <HeightSection v-if="editor.state.value.active" />',
        check: parity('height options: revealed on demand, kept across a session'),
    },
    {
        what: 'the shrink floor moves',
        file: `${APP}/FitText.vue`,
        find: 'const FLOOR_PX = 10.5;',
        replace: 'const FLOOR_PX = 9;',
        check: parity('long names shrink first, then scroll, and are measured again when they change'),
    },
    {
        what: 'a changed label is not measured again',
        file: `${APP}/FitText.vue`,
        find: 'onUpdated(schedule);',
        replace: '',
        check: parity('long names shrink first, then scroll, and are measured again when they change'),
    },
    {
        what: 'the Default help reads the dropdown instead of the session',
        file: `${APP}/editor.js`,
        find: 'race: state.value.race, grids: grids.value',
        replace: 'race: form.race, grids: grids.value',
        check: parity('hover help: every control, every state of the Default tip'),
    },
    {
        what: 'the drag count loses its label',
        file: `${APP}/LayoutSection.vue`,
        find: "{{ isDrag ? 'Cars per heat' : 'Preview / warn above' }}",
        replace: "{{ 'Preview / warn above' }}",
        check: parity('variants, the carried direction line, Camera to grid, Close'),
    },
    {
        what: 'a field does not carry the typing guard',
        file: `${APP}/ModelInput.vue`,
        find: '<input ref="field" v-typing-guard ',
        replace: '<input ref="field" ',
        check: assertTypingGuard,
    },
    {
        what: 'the game directive is used without asking it for its hooks',
        file: `${APP}/typing.js`,
        find: "const missing = ['mounted', 'beforeUnmount'].find(hook => typeof directive[hook] !== 'function');",
        replace: 'const missing = null;',
        check: assertTypingGuardFallback,
    },
    {
        what: 'the fallback leaves the game keys off behind a field that went away',
        file: `${APP}/typing.js`,
        find: '        if (guard.isFocused) {\n            guard.blur();\n        }\n',
        replace: '',
        check: assertTypingGuardFallback,
    },
    {
        what: 'the UI build drifts from BUILD_MARKER',
        file: `${APP}/app.vue`,
        find: "const UI_BUILD = '0.11.0-aicontrol-avoidcars-r1/2026-12-20';",
        replace: "const UI_BUILD = '0.10.0-vuebase-r1/2026-11-20';",
        check: assertMountLine,
    },
];

function caughtForTheRightReason(mutation) {
    return error => {
        if (!(error instanceof assert.AssertionError)) {
            throw new Error(`"${mutation.what}" failed for another reason: ${error && error.stack}`);
        }
        return true;
    };
}

for (const mutation of MUTATIONS) {
    test(`grid mutation caught: ${mutation.what}`, async t => {
        enableClock(t);
        await mutation.check({ timers: t.mock.timers, vfs: createVfs() });
        const mutant = createVfs();
        mutant.mutate(mutation.file, mutation.find, mutation.replace);
        await assert.rejects(mutation.check({ timers: t.mock.timers, vfs: mutant }), caughtForTheRightReason(mutation));
    });
}
