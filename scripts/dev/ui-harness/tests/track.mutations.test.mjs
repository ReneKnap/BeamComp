// The track editor's promises, each broken once in an in-memory copy of the sources (the files on disk are never
// touched) and caught by a named check: the check first passes on the real sources, then must fail on the mutant with
// an assertion. vfs.mutate throws when its pattern is absent, so a mutation that changed nothing cannot count as caught.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createVfs } from '../lib/vfs.mjs';
import { installDom } from '../lib/dom.mjs';
import {
    assertAiVerdict, assertCloseAndStartOver, assertFieldKeepsTyping, assertGates, assertKeyLine, assertMountLine,
    assertMouseKeyLine,
    assertMouseRow, assertNameVerdict, assertPlaceWith, assertPlacing, assertSave, assertSavedList, assertTypingGuard,
    assertTypingGuardFallback, assertUndo,
    assertEditSwitch, assertEmptyPartLists, assertPartList, assertPartListAskedOnce, assertPartPlacing,
    assertPartSearchGuard, assertSelectedPart,
} from './track.checks.mjs';

await installDom();

const APP = '/ui/modules/apps/BeamCompTrackEditor';

const MUTATIONS = [
    {
        what: 'a field loses the typing guard',
        file: `${APP}/SaveSection.vue`,
        find: '<input v-model="form.saveName" v-typing-guard type="text"',
        replace: '<input v-model="form.saveName" type="text"',
        check: assertTypingGuard,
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
        find: "const UI_BUILD = '0.11.0-props-pictures-r1/2026-12-22';",
        replace: "const UI_BUILD = '0.10.0-trackeditor-r1/2026-12-04';",
        check: assertMountLine,
    },
    {
        what: 'a push rewrites a number field the admin is typing in',
        file: `${APP}/NumberField.vue`,
        find: 'document.activeElement !== field.value',
        replace: 'true',
        check: assertFieldKeepsTyping,
    },
    {
        what: 'a refused number stays on screen because only a moved value re-renders',
        file: `${APP}/NumberField.vue`,
        find: "watch([() => props.value, track.state], render, { flush: 'post' });",
        replace: 'watch(() => props.value, render);',
        check: assertFieldKeepsTyping,
    },
    {
        what: 'an empty Lua list of problems blocks the save',
        file: `${APP}/track.js`,
        find: '        next.problems = asArray(next.problems);\n',
        replace: '',
        check: assertSave,
    },
    {
        what: 'an empty Lua track list throws in the list handler',
        file: `${APP}/track.js`,
        find: 'tracks.value = asArray(payload && payload.tracks);',
        replace: 'tracks.value = (payload && payload.tracks) || [];',
        check: assertSavedList,
    },
    {
        what: 'an answer for another text enables Save',
        file: `${APP}/track.js`,
        find: 'return verdict.name === form.saveName.trim() ? verdict : null;',
        replace: 'return verdict.name === null ? null : verdict;',
        check: assertNameVerdict,
    },
    {
        what: 'typing a name asks GE nothing',
        file: `${APP}/SaveSection.vue`,
        find: ' @input="track.checkName()"',
        replace: '',
        check: assertNameVerdict,
    },
    {
        what: 'a seeded name is not judged',
        file: `${APP}/track.js`,
        find: '            form.saveName = next.name || \'\';\n            checkName();\n',
        replace: '            form.saveName = next.name || \'\';\n',
        check: assertNameVerdict,
    },
    {
        what: 'Save judges the session instead of the field (round 2)',
        file: `${APP}/track.js`,
        find: 'return state.value.active && state.value.problems.length === 0 && verdict !== null && !verdict.problem;',
        replace: 'return state.value.active && state.value.problems.length === 0 && form.saveName.trim() !== \'\' && state.value.name !== \'\';',
        check: assertNameVerdict,
    },
    {
        what: 'a save over a stored name goes on one click',
        file: `${APP}/track.js`,
        find: 'if (exists && armedSave.value !== name) {',
        replace: 'if (false) {',
        check: assertSave,
    },
    {
        what: 'the save name keeps the old track after a load',
        file: `${APP}/track.js`,
        find: 'next.name !== previous.name',
        replace: 'false',
        check: assertSave,
    },
    {
        what: 'a delete goes on one click',
        file: `${APP}/track.js`,
        find: '        if (armedDelete.value !== name) {',
        replace: '        if (false) {',
        check: assertSavedList,
    },
    {
        what: 'a row that left the list stays armed',
        file: `${APP}/track.js`,
        find: '        if (!tracks.value.some(track => track.name === armedDelete.value)) {',
        replace: '        if (false) {',
        check: assertSavedList,
    },
    {
        what: 'close throws unsaved changes away on one click',
        file: `${APP}/track.js`,
        find: 'if (state.value.active && state.value.dirty && !armedClose.value) {',
        replace: 'if (false) {',
        check: assertCloseAndStartOver,
    },
    {
        what: 'the key line names a key the engine switched off',
        file: `${APP}/keys.js`,
        find: 'bind.unused !== true && ',
        replace: '',
        check: assertKeyLine,
    },
    {
        what: 'the key line reads the key of another action',
        file: `${APP}/keys.js`,
        find: "{ what: 'place', action: 'beamcompTrackPlace' },",
        replace: "{ what: 'place', action: 'recover_vehicle' },",
        check: assertKeyLine,
    },
    {
        what: 'Place gate asks GE for a start of its own',
        file: `${APP}/track.js`,
        find: "        callInit('track_place');\n",
        replace: "        callInit('track_place', 'start');\n",
        check: assertPlacing,
    },
    {
        what: 'the order line calls a sprint a circuit',
        file: `${APP}/PlaceSection.vue`,
        find: "return state.value.kind === 'sprint' ?",
        replace: 'return false ?',
        check: assertPlacing,
    },
    {
        what: 'a gate click selects the gate before it',
        file: `${APP}/GatesSection.vue`,
        find: '@click="track.selectGate(index + 1)"',
        replace: '@click="track.selectGate(index)"',
        check: assertGates,
    },
    {
        what: 'the start cannot be deleted',
        file: `${APP}/GatesSection.vue`,
        find: 'class="bc-mini bc-danger" v-bc-tip',
        replace: 'class="bc-mini bc-danger" :disabled="state.selected === 1" v-bc-tip',
        check: assertGates,
    },
    {
        what: 'Undo is offered with nothing to undo',
        file: `${APP}/TrackEditor.vue`,
        find: ':disabled="!state.canUndo"',
        replace: ':disabled="!state.active"',
        check: assertUndo,
    },
    {
        what: 'Undo asks GE for nothing',
        file: `${APP}/track.js`,
        find: "        callInit('track_undo');\n",
        replace: '',
        check: assertUndo,
    },
    {
        what: 'the switch lights Mouse while the car places',
        file: `${APP}/TrackEditor.vue`,
        find: ':class="{ on: state.mouse }"',
        replace: ':class="{ on: !state.mouse }"',
        check: assertPlaceWith,
    },
    {
        what: 'every button of the switch asks for the mouse',
        file: `${APP}/track.js`,
        find: "callInit('track_place_with', mode);",
        replace: "callInit('track_place_with', 'mouse');",
        check: assertPlaceWith,
    },
    {
        what: 'the mouse mode keeps the car row',
        file: `${APP}/PlaceSection.vue`,
        find: '<template v-if="state.mouse">',
        replace: '<template v-if="false">',
        check: assertPlaceWith,
    },
    {
        what: 'Place at crosshair asks GE for nothing',
        file: `${APP}/track.js`,
        find: "        callInit('track_crosshair');\n",
        replace: '',
        check: assertMouseRow,
    },
    {
        what: 'without the action map the key line still promises the keys',
        file: `${APP}/PlaceSection.vue`,
        find: "return state.value.mouseKeys ? mouseKeysLine() : 'The click and the keys are not available. Use Place at crosshair.';",
        replace: 'return mouseKeysLine();',
        check: assertMouseRow,
    },
    {
        what: 'the AI route verdict is not shown',
        file: `${APP}/TrackSection.vue`,
        find: '<div v-if="state.aiVerdict" class="bc-hint bc-ai-verdict">',
        replace: '<div v-if="false" class="bc-hint bc-ai-verdict">',
        check: assertAiVerdict,
    },
    {
        what: 'the key line names a key the input map does not ship',
        file: `${APP}/keys.js`,
        find: "control: 'ctrl z'",
        replace: "control: 'ctrl y'",
        check: assertMouseKeyLine,
    },
    {
        what: 'the parts show although the gates are placed from the car',
        file: `${APP}/track.js`,
        find: "return state.value.active && state.value.mouse && state.value.parts.what === 'parts';",
        replace: "return state.value.active && state.value.parts.what === 'parts';",
        check: assertEditSwitch,
    },
    {
        what: 'the crosshair offers to place a row',
        file: `${APP}/PartsSection.vue`,
        find: "return !!parts().file && parts().form !== 'row';",
        replace: 'return !!parts().file;',
        check: assertPartPlacing,
    },
    {
        what: 'a nearly full track is not told',
        file: `${APP}/PartsSection.vue`,
        find: 'return parts().nearlyFull ? ',
        replace: 'return false ? ',
        check: assertPartPlacing,
    },
    {
        what: 'a step on a part setting starts from zero',
        file: `${APP}/track.js`,
        find: '((Number(selected[knob]) || 0) + delta)',
        replace: '(0 + delta)',
        check: assertSelectedPart,
    },
    {
        what: 'a row offers the tilt of a single part',
        file: `${APP}/track.js`,
        find: '!(knob.singleOnly && selected.row)',
        replace: 'true',
        check: assertSelectedPart,
    },
    {
        what: 'the slope switch sends the same for on and off',
        file: `${APP}/track.js`,
        find: "setPartKnob('followSlope', isOn ? 1 : 0);",
        replace: "setPartKnob('followSlope', 1);",
        check: assertSelectedPart,
    },
    {
        what: 'the slope switch always shows on',
        file: `${APP}/PartsSection.vue`,
        find: ':class="{ on: parts().selected.followSlope }"',
        replace: ':class="{ on: true }"',
        check: assertSelectedPart,
    },
    {
        what: 'the parts list is asked for with every push',
        file: `${APP}/track.js`,
        find: ' || partListAsked === map',
        replace: '',
        check: assertPartListAskedOnce,
    },
    {
        what: "another map's parts stay on offer",
        file: `${APP}/PartList.vue`,
        find: ' && partList.value.map === state.value.parts.map',
        replace: '',
        check: assertPartListAskedOnce,
    },
    {
        what: 'every row of a category is rendered at once',
        file: `${APP}/PartRows.vue`,
        find: 'props.files.slice(0, limit.value)',
        replace: 'props.files',
        check: assertPartList,
    },
    {
        what: 'the search is content with one of its words',
        file: `${APP}/parts.js`,
        find: 'words.every(',
        replace: 'words.some(',
        check: assertPartList,
    },
    {
        what: 'the search field loses the typing guard',
        file: `${APP}/PartList.vue`,
        find: '<input v-model="partForm.search" v-typing-guard type="text"',
        replace: '<input v-model="partForm.search" type="text"',
        check: assertPartSearchGuard,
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
    test(`track mutation caught: ${mutation.what}`, async () => {
        await mutation.check({ vfs: createVfs() });
        const mutant = createVfs();
        mutant.mutate(mutation.file, mutation.find, mutation.replace);
        await assert.rejects(mutation.check({ vfs: mutant }), caughtForTheRightReason(mutation));
    });
}
