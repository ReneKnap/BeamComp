// A green suite that cannot fail proves nothing. Each mutation below breaks one promise of the Vue sources in an
// in-memory copy (the files on disk are never touched) and names the check that must catch it. The test first
// runs that check against the real sources, where it must pass, then against the mutant, where it must fail.
// vfs.mutate throws when its pattern is absent, so a mutation that changed nothing cannot count as caught.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createVfs } from '../lib/vfs.mjs';
import { installDom } from '../lib/dom.mjs';
import { assertParity } from './controls.scenarios.mjs';
import { assertDrawingProbe, assertHookGuard, DRAWING_VARIANTS } from './controls.checks.mjs';
import { assertErrorContainedAfterMount, assertTipDelay } from './shared.checks.mjs';

await installDom();

const CONTROLS = '/ui/modules/apps/BeamCompControls';
const SHARED = '/ui/modules/apps/BeamCompShared';

const parity = name => options => assertParity(name, options);
const drawingProbe = name => options => assertDrawingProbe(DRAWING_VARIANTS[name].variant, DRAWING_VARIANTS[name].reason, options);

const MUTATIONS = [
    {
        what: 'end() leaves the capture open',
        file: `${CONTROLS}/capture.js`,
        find: '        capture = null;\n        generation++;',
        replace: '        generation++;',
        check: parity('right-click cancels, the late resolution writes nothing'),
    },
    {
        what: 'end() forgets to give the input back',
        file: `${CONTROLS}/capture.js`,
        find: "        status.value = outcome || null;\n        callInitIfLoaded('release_input_capture');",
        replace: '        status.value = outcome || null;',
        check: parity('the backstop ends a capture after 8 s'),
    },
    {
        what: 'the late resolution is not compared against its generation',
        file: `${CONTROLS}/capture.js`,
        find: 'if (!capture || capture.gen !== gen) {\n            return;\n        }\n        const { row',
        replace: 'if (!capture) {\n            return;\n        }\n        const { row',
        check: parity('a stale capture never writes into the next one'),
    },
    {
        what: 'a key the action holds is written again',
        file: `${CONTROLS}/capture.js`,
        find: 'if (alreadyBound(payload, devname, control, row.action)) {',
        replace: 'if (false) {',
        check: parity('a key the action already holds is refused'),
    },
    {
        what: 'the capture is not armed in GE first',
        file: `${CONTROLS}/capture.js`,
        find: "        callInitIfLoaded('arm_input_capture');\n",
        replace: '\n',
        check: parity('change a key on its chip'),
    },
    {
        what: 'any raw input cancels, not only the right mouse button',
        file: `${CONTROLS}/capture.js`,
        find: "if (String(data.devName || '').indexOf(CANCEL_DEVICE) !== 0 || data.control !== CANCEL_CONTROL) {",
        replace: 'if (false) {',
        check: parity('right-click cancels, the late resolution writes nothing'),
    },
    {
        what: 'the backstop waits longer than 8 s',
        file: `${CONTROLS}/capture.js`,
        find: 'const CAPTURE_TIMEOUT = 8000;',
        replace: 'const CAPTURE_TIMEOUT = 9000;',
        check: parity('the backstop ends a capture after 8 s'),
    },
    {
        what: 'unmounting mid-capture does not end it',
        file: `${CONTROLS}/ControlsWindow.vue`,
        find: '    if (capture.isCapturing()) {\n        capture.end(null);\n    }\n});',
        replace: '});',
        check: parity('closing the window mid-capture releases the input'),
    },
    {
        what: 'an early [N/A] instead of the wait line',
        file: `${CONTROLS}/ControlsWindow.vue`,
        find: '<div v-if="!rows" class="bc-ctl-wait">',
        replace: '<div v-if="false" class="bc-ctl-wait">',
        check: parity('mount, route answer and bindings push'),
    },
    {
        what: 'the probe line is written more than once',
        file: `${CONTROLS}/ControlsWindow.vue`,
        find: '    isProbeLineWritten = true;\n',
        replace: '\n',
        check: parity('no answer from GE: the probe line says so after 2 s'),
    },
    {
        what: 'the duplicate line is repeated on every push',
        file: `${CONTROLS}/ControlsWindow.vue`,
        find: '        isDuplicateNoted = true;\n',
        replace: '\n',
        check: parity('mount, route answer and bindings push'),
    },
    {
        what: 'BngBinding is used without asking it for its props',
        file: `${CONTROLS}/ControlsWindow.vue`,
        find: "const missing = componentProblem(BngBinding, 'BngBinding', BINDING_PROPS);",
        replace: 'const missing = null;',
        check: drawingProbe('prop renamed'),
    },
    {
        what: 'the gear stays visible during a capture',
        file: `${CONTROLS}/TitleBar.vue`,
        find: '<div v-if="!capturing" ref="gear" class="bc-ctl-gear">',
        replace: '<div v-if="true" ref="gear" class="bc-ctl-gear">',
        check: parity('the gear menu: reset, outside click, hidden during a capture'),
    },
    {
        what: 'a click outside the gear leaves the menu open',
        file: `${CONTROLS}/TitleBar.vue`,
        find: '    menuOpen.value = false;\n}\n\nonMounted',
        replace: '}\n\nonMounted',
        check: parity('the gear menu: reset, outside click, hidden during a capture'),
    },
    {
        what: 'the x lets its click through to the chip',
        file: `${CONTROLS}/AssistRow.vue`,
        find: '@click.stop="emit(\'remove\', chip)"',
        replace: '@click="emit(\'remove\', chip)"',
        check: parity('the x removes one entry, or every copy of a pair'),
    },
    {
        what: 'the x shows without rebinding',
        file: `${CONTROLS}/AssistRow.vue`,
        find: '<span v-if="canBind" class="bc-ctl-del"',
        replace: '<span v-if="true" class="bc-ctl-del"',
        check: parity('without the store functions a chip opens the settings'),
    },
    {
        what: 'a binding the engine marked unused is shown',
        file: `${CONTROLS}/bindings.js`,
        find: "if (bind.unused !== true && bind.active !== false && !chips.includes(chip)) {",
        replace: 'if (!chips.includes(chip)) {',
        check: parity('mount, route answer and bindings push'),
    },
    {
        what: 'an unused binding of another action counts as a conflict',
        file: `${CONTROLS}/bindings.js`,
        find: ' || bind.action === action || bind.unused === true) {',
        replace: ' || bind.action === action) {',
        check: parity('a key another action holds is written and named'),
    },
    {
        what: 'asArray lets a Lua {} through',
        file: `${SHARED}/lists.js`,
        find: 'return Array.isArray(value) ? value : [];',
        replace: 'return value || [];',
        check: parity('an empty Lua list arrives as {}'),
    },
    {
        what: 'luaQuote does not escape a single quote',
        file: `${SHARED}/ge.js`,
        find: ".replace(/'/g, \"\\\\'\")",
        replace: '',
        check: parity('mount, route answer and bindings push'),
    },
    {
        what: 'callInitIfLoaded drops its guard',
        file: `${SHARED}/ge.js`,
        find: 'return engineLua(`if beamcomp_init then beamcomp_init.${fn}(${args.map(luaQuote).join(\', \')}) end`);',
        replace: 'return engineLua(`beamcomp_init.${fn}(${args.map(luaQuote).join(\', \')})`);',
        check: parity('the X and the footer button'),
    },
    {
        what: 'a throwing hook handler reaches the game bus',
        file: `${SHARED}/hooks.js`,
        find: '            try {\n                handler(...args);\n            } catch (error) {',
        replace: '            handler(...args);\n            if (false) { const error = null;',
        check: assertHookGuard,
        failsWith: /poisoned payload/,
    },
    {
        what: 'the boundary lets errors through after the mount',
        file: `${SHARED}/errors.js`,
        find: '        return !isMounted;',
        replace: '        return true;',
        check: assertErrorContainedAfterMount,
    },
    {
        what: 'hover help comes without the deliberate rest',
        file: `${SHARED}/tips.js`,
        find: 'const SHOW_DELAY = 1200;',
        replace: 'const SHOW_DELAY = 600;',
        check: assertTipDelay,
    },
];

// Caught means caught by the check's own assertion (or, where named, by the very error the guard exists for). A
// mutant that no longer compiles or loads is a broken mutation, not a caught one.
function caughtForTheRightReason(mutation) {
    return error => {
        const isAssertion = error instanceof assert.AssertionError;
        const isNamedFailure = mutation.failsWith !== undefined && mutation.failsWith.test(String(error && error.message));
        if (!isAssertion && !isNamedFailure) {
            throw new Error(`"${mutation.what}" failed for another reason: ${error && error.stack}`);
        }
        return true;
    };
}

for (const mutation of MUTATIONS) {
    test(`mutation caught: ${mutation.what}`, async t => {
        t.mock.timers.enable({ apis: ['setTimeout'] });
        await mutation.check({ timers: t.mock.timers, vfs: createVfs() });
        const mutant = createVfs();
        mutant.mutate(mutation.file, mutation.find, mutation.replace);
        await assert.rejects(mutation.check({ timers: t.mock.timers, vfs: mutant }), caughtForTheRightReason(mutation));
    });
}
