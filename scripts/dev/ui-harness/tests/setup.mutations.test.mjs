// A green suite that cannot fail proves nothing. Each mutation below breaks one promise of the setup panel's Vue
// sources in an in-memory copy (the files on disk are never touched) and names the check that must catch it. The test
// first runs that check against the real sources, where it must pass, then against the mutant, where it must fail.
// vfs.mutate throws when its pattern is absent, so a mutation that changed nothing cannot count as caught.
//
// Kept beside the app's other tests rather than in mutations.test.mjs, so the parts moving the other apps in parallel
// do not edit one list.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createVfs } from '../lib/vfs.mjs';
import { installDom } from '../lib/dom.mjs';
import { assertParity } from './setup.scenarios.mjs';
import { assertBuildersMatch, assertHelpersMatch, assertTipsMatch } from './setup.logic.mjs';
import { assertEveryFieldGuarded, assertStylesheetVerbatim, assertTipKeysBothWays } from './setup.checks.mjs';
import {
    assertAvoidCarsRidesTheRequest, assertCopyRules, assertOldAvoidIgnored, assertStagedGridSeesSwitches,
    assertStoredDeviationRestores, assertSwitchesRideTheRequest, assertSwitchRows, assertUntouchedSendsNothing,
} from './setup.airacing.mjs';
import {
    assertBoxFitsPanel, assertChoiceShown, assertClosedRows, assertGridStandsAlone, assertLineupPictures,
    assertNothingSent, assertOnlyNearPictures, assertPickersAreTiles, assertSearch, assertSearchGuarded,
    assertTilePictures, assertTilesKeepHelpAway,
} from './setup.pictures.mjs';

await installDom();

const SETUP = '/ui/modules/apps/BeamCompSetup';
const SHARED = '/ui/modules/apps/BeamCompShared';

const parity = name => options => assertParity(name, options);

// The two AI driving switches added after the port (ADR-0036 amendment 2026-12-06): what they send, what the form
// keeps of them, and that the parity suite's filter for their two rows hides nothing else.
const AI_SWITCH_MUTATIONS = [
    {
        what: 'an untouched Racing mode is sent as off',
        file: `${SETUP}/form.js`,
        find: "    if (!isAiSwitchOn(form, 'aiRacing')) {",
        replace: "    if (isAiSwitchOn(form, 'aiRacing')) {",
        check: assertBuildersMatch,
    },
    {
        what: 'an untouched Off-road style is sent as on',
        file: `${SETUP}/form.js`,
        find: "    if (isAiSwitchOn(form, 'aiOffroad')) {",
        replace: "    if (!isAiSwitchOn(form, 'aiOffroad')) {",
        check: assertUntouchedSendsNothing,
    },
    {
        what: 'Racing mode opens unticked for a form that never heard of it',
        file: `${SETUP}/form.js`,
        find: 'export const AI_SWITCH_DEFAULTS = { aiRacing: true, aiOffroad: false, aiAvoidCars: true };',
        replace: 'export const AI_SWITCH_DEFAULTS = { aiRacing: false, aiOffroad: false, aiAvoidCars: true };',
        check: assertSwitchRows,
    },
    {
        what: 'a switch back on its default stays in the form',
        file: `${SETUP}/panel.js`,
        find: '        if (isOn === AI_SWITCH_DEFAULTS[field]) {\n            delete panel.form[field];\n            return;\n        }\n',
        replace: '',
        check: assertSwitchesRideTheRequest,
    },
    {
        what: 'unticking Racing mode never reaches the form',
        file: `${SETUP}/AiAdvanced.vue`,
        find: "@change=\"event => panel.setAiSwitch('aiRacing', event.target.checked)\"",
        replace: "@change=\"event => panel.setAiSwitch('aiRacing', true)\"",
        check: assertSwitchesRideTheRequest,
    },
    {
        what: 'Off-road style moved after the build is not seen by the staged-grid note',
        file: `${SETUP}/AiAdvanced.vue`,
        find: "@change=\"event => panel.setAiSwitch('aiOffroad', event.target.checked)\"",
        replace: "@change=\"event => panel.setAiSwitch('aiOffroad', false)\"",
        check: assertStagedGridSeesSwitches,
    },
    {
        what: 'a third row in the Advanced block slips past the parity filter',
        file: `${SETUP}/AiAdvanced.vue`,
        find: '<span>Off-road style</span></label>',
        replace: '<span>Off-road style</span></label>\n        <label class="bc-row bc-check"><input type="checkbox"><span>Launch control</span></label>',
        check: parity('a restore fills the form once, cleans what an old build left, and arms the autosave'),
    },
    {
        what: 'the Skill help is the old text again',
        file: `${SETUP}/helpText.js`,
        find: "    aiSkill: 'How well they take corners and how quickly they make room for a car beside them, 0 to 1. '\n        + 'Empty uses the value from the difficulty setting.',",
        replace: "    aiSkill: 'How cleanly and quickly they drive, 0 to 1. Empty uses the value from the difficulty setting.',",
        check: assertTipsMatch,
    },
    {
        what: 'a help text of the switches gets a dash',
        file: `${SETUP}/helpText.js`,
        find: "aiOffroad: 'For races mainly on rough ground: they ease off less when the wheels slip.',",
        replace: "aiOffroad: 'For races mainly on rough ground -- they ease off less when the wheels slip.',",
        check: assertCopyRules,
    },
];

// Avoid cars as it works since bug setup-avoid-cars-box-cannot-turn-off (ADR-0036 amendment 2026-12-20): unticked it
// sends avoid: false, and the form's old aiAvoid is neither kept in a fresh form nor read.
const AVOID_CARS_MUTATIONS = [
    {
        what: 'Avoid cars unticked sends nothing about avoidance again (the bug)',
        file: `${SETUP}/form.js`,
        find: "    params.avoid = isAiSwitchOn(form, 'aiAvoidCars');",
        replace: "    if (isAiSwitchOn(form, 'aiAvoidCars')) {\n        params.avoid = true;\n    }",
        check: assertAvoidCarsRidesTheRequest,
    },
    {
        what: 'the old aiAvoid is read again',
        file: `${SETUP}/form.js`,
        find: "    params.avoid = isAiSwitchOn(form, 'aiAvoidCars');",
        replace: "    params.avoid = isAiSwitchOn(form, 'aiAvoidCars') && form.aiAvoid !== false;",
        check: assertOldAvoidIgnored,
    },
    {
        what: 'the old aiAvoid read again slips past the builder parity',
        file: `${SETUP}/form.js`,
        find: "    params.avoid = isAiSwitchOn(form, 'aiAvoidCars');",
        replace: "    params.avoid = isAiSwitchOn(form, 'aiAvoidCars') && form.aiAvoid !== false;",
        check: assertBuildersMatch,
    },
    {
        what: 'Avoid cars opens unticked for a form that never heard of it',
        file: `${SETUP}/form.js`,
        find: 'export const AI_SWITCH_DEFAULTS = { aiRacing: true, aiOffroad: false, aiAvoidCars: true };',
        replace: 'export const AI_SWITCH_DEFAULTS = { aiRacing: true, aiOffroad: false, aiAvoidCars: false };',
        check: assertSwitchRows,
    },
    {
        what: 'the fresh form carries the old aiAvoid again',
        file: `${SETUP}/form.js`,
        find: "        aiAggr: '', aiSkill: '', aiRubber: '',\n",
        replace: "        aiAggr: '', aiSkill: '', aiRubber: '', aiAvoid: true,\n",
        check: assertHelpersMatch,
    },
    {
        what: 'unticking Avoid cars never reaches the form',
        file: `${SETUP}/AiAdvanced.vue`,
        find: "@change=\"event => panel.setAiSwitch('aiAvoidCars', event.target.checked)\"",
        replace: "@change=\"event => panel.setAiSwitch('aiAvoidCars', true)\"",
        check: assertAvoidCarsRidesTheRequest,
    },
    {
        what: 'Avoid cars moved after the build is not seen by the staged-grid note',
        file: `${SETUP}/AiAdvanced.vue`,
        find: "@change=\"event => panel.setAiSwitch('aiAvoidCars', event.target.checked)\"",
        replace: "@change=\"event => panel.setAiSwitch('aiAvoidCars', true)\"",
        check: assertStagedGridSeesSwitches,
    },
    {
        what: 'the Avoid cars box shows the old field',
        file: `${SETUP}/AiAdvanced.vue`,
        find: ":checked=\"panel.aiSwitch('aiAvoidCars')\"",
        replace: ":checked=\"form.aiAvoid !== false\"",
        check: assertStoredDeviationRestores,
    },
];

// The car pictures (feature setup-car-pictures, ADR-0068 amendment 2026-12-22), one mutant or more per promise.
const PICTURE_MUTATIONS = [
    {
        what: 'the lineup picks its car from a list of names again',
        file: `${SETUP}/AiLineupEntry.vue`,
        find: '<PicturePicker\n                    v-bc-tip="() => panel.tip(\'rosterCar\')"',
        replace: '<SetupDropdown\n                    v-bc-tip="() => panel.tip(\'rosterCar\')"',
        check: assertPickersAreTiles,
    },
    {
        what: '"random" stands among the cars as a tile',
        file: `${SETUP}/panel.js`,
        find: "label: 'random', isPlain: true",
        replace: "label: 'random'",
        check: assertPickersAreTiles,
    },
    {
        what: 'a configuration shows the picture of its model',
        file: `${SETUP}/panel.js`,
        find: 'label: config.name, picture: config.picture }))',
        replace: 'label: config.name, picture: modelPicture(model) }))',
        check: assertTilePictures,
    },
    {
        what: 'a picture that does not load stays as a broken image',
        file: `${SHARED}/TilePicture.vue`,
        find: ' @error="failedSrc = src"',
        replace: '',
        check: assertTilePictures,
    },
    {
        what: 'one matching word is enough for a hit',
        file: `${SHARED}/TileGrid.vue`,
        find: 'words.every(',
        replace: '!words.length || words.some(',
        check: assertSearch,
    },
    {
        what: 'the search minds upper and lower case',
        file: `${SHARED}/TileGrid.vue`,
        find: 'query.value.toLowerCase()',
        replace: 'query.value',
        check: assertSearch,
    },
    {
        what: 'the search field takes the focus on opening',
        file: `${SHARED}/TileGrid.vue`,
        find: "    const chosen = scroller.value.querySelector('.sel');",
        replace: "    scroller.value.parentNode.querySelector('input').focus();\n    const chosen = scroller.value.querySelector('.sel');",
        check: assertSearch,
    },
    {
        what: 'the search field has no typing guard',
        file: `${SHARED}/TileGrid.vue`,
        find: '<input v-model="query" v-typing-guard ',
        replace: '<input v-model="query" ',
        check: assertSearchGuarded,
    },
    {
        what: 'the closed row has no picture',
        file: `${SETUP}/PicturePicker.vue`,
        find: '            <TilePicture class="bc-pic" :src="chosenPicture" />\n',
        replace: '',
        check: assertClosedRows,
    },
    {
        what: 'the AI car\'s "default" does not show the car it stands for',
        file: `${SETUP}/AiSection.vue`,
        find: ', picture: panel.modelPicture(form.value.carModel) }',
        replace: ' }',
        check: assertClosedRows,
    },
    {
        what: 'a replaced driver shows the picture of his own car',
        file: `${SETUP}/aiLimit.js`,
        find: 'return record ? record.picture : panel.roster.rosterCarPicture(entry);',
        replace: 'return panel.roster.rosterCarPicture(entry);',
        check: assertLineupPictures,
    },
    {
        what: 'the tiles open at the top instead of at the choice',
        file: `${SHARED}/TileGrid.vue`,
        find: '    if (chosen) {',
        replace: '    if (false) {',
        check: assertChoiceShown,
    },
    {
        what: 'a search keeps the scroll position of the full list',
        file: `${SHARED}/TileGrid.vue`,
        find: '    scroller.value.scrollTop = 0;\n',
        replace: '',
        check: assertChoiceShown,
    },
    {
        what: 'the tiles are as high as in the largest panel, whatever its size',
        file: `${SETUP}/PicturePicker.vue`,
        find: 'Math.min(room, MAX_HEIGHT)',
        replace: 'MAX_HEIGHT',
        check: assertBoxFitsPanel,
    },
    {
        what: 'every picture loads on opening',
        file: `${SHARED}/TileGrid.vue`,
        find: '<TilePicture v-if="inRange.has(entry.v)" ',
        replace: '<TilePicture ',
        check: assertOnlyNearPictures,
    },
    {
        what: 'a tile that left keeps its picture',
        file: `${SHARED}/TileGrid.vue`,
        find: '            inRange.delete(valueOf.get(target));\n',
        replace: '',
        check: assertOnlyNearPictures,
    },
    {
        what: 'near is measured against the whole window',
        file: `${SHARED}/TileGrid.vue`,
        find: 'root: scroller.value, ',
        replace: '',
        check: assertOnlyNearPictures,
    },
    {
        what: 'closed tiles are still watched',
        file: `${SHARED}/TileGrid.vue`,
        find: 'onBeforeUnmount(() => observer && observer.disconnect());',
        replace: '',
        check: assertOnlyNearPictures,
    },
    {
        what: 'a pick writes the picture into the form',
        file: `${SETUP}/panel.js`,
        find: '    function toggle(field) {\n',
        replace: '    function toggle(field) {\n        panel.form.carPicture = modelPicture(panel.form.carModel);\n',
        check: assertNothingSent,
    },
    {
        what: 'the help box covers the open tiles',
        file: `${SHARED}/tips.js`,
        find: ' || element.querySelector(QUIET_SELECTOR)',
        replace: '',
        check: assertTilesKeepHelpAway,
    },
    {
        what: 'the shared grid leans on the setup panel',
        file: `${SHARED}/TileGrid.vue`,
        find: "import TilePicture from './TilePicture.vue';",
        replace: "import TilePicture from './TilePicture.vue';\nimport '../BeamCompSetup/options.js';",
        check: assertGridStandsAlone,
    },
    {
        what: 'a tile hands back its name instead of its value',
        file: `${SHARED}/TileGrid.vue`,
        find: ":class=\"{ sel: entry.v === selected }\"\n                    @click=\"emit('pick', entry.v)\"\n                >\n",
        replace: ":class=\"{ sel: entry.v === selected }\"\n                    @click=\"emit('pick', entry.label)\"\n                >\n",
        check: assertGridStandsAlone,
    },
    // The parity suite reads the tiles back as the original's list: a wrong name, order or mark still fails there.
    {
        what: 'a tile without its name slips past the parity reading',
        file: `${SHARED}/TileGrid.vue`,
        find: '<span class="bc-tile-name">{{ entry.label }}</span>',
        replace: '<span class="bc-tile-name"></span>',
        check: parity('AI: ticking fields a lineup, the replies fill it, the editor changes one driver'),
    },
    {
        what: 'the tiles in another order slip past the parity reading',
        file: `${SHARED}/TileGrid.vue`,
        find: 'hits.value.filter(entry => !entry.isPlain)',
        replace: 'hits.value.filter(entry => !entry.isPlain).reverse()',
        check: parity('cars, configs, restrictions and car lists'),
    },
    {
        what: 'an unmarked choice slips past the parity reading',
        file: `${SHARED}/TileGrid.vue`,
        find: "class=\"bc-tile\"\n                    :class=\"{ sel: entry.v === selected }\"",
        replace: 'class="bc-tile"',
        check: parity('cars, configs, restrictions and car lists'),
    },
    {
        what: 'a rule of the tile sheet reaches out of the tiles',
        file: `${SHARED}/TileGrid.vue`,
        find: '.bc-tile-plain { padding: 3px 9px; }',
        replace: ':global(button) { padding: 3px 9px; }',
        check: assertStylesheetVerbatim,
    },
];

const MUTATIONS = [
    ...PICTURE_MUTATIONS,
    ...AI_SWITCH_MUTATIONS,
    ...AVOID_CARS_MUTATIONS,
    {
        what: 'the race request builds its keys in another order',
        file: `${SETUP}/form.js`,
        find: '        force: !!form.force,\n        all: !!form.includeDeprecated,',
        replace: '        all: !!form.includeDeprecated,\n        force: !!form.force,',
        check: assertBuildersMatch,
    },
    {
        what: 'a blank optional number is sent as 0',
        file: `${SETUP}/form.js`,
        find: "    if (value === '' || value === null || value === undefined) {\n        return undefined;\n    }",
        replace: '    if (value === undefined) {\n        return undefined;\n    }',
        check: assertBuildersMatch,
    },
    {
        what: 'the structural compare counts keys that start with $',
        file: `${SETUP}/form.js`,
        find: "        const isExtra = !compared.has(key) && key.charAt(0) !== '$';",
        replace: '        const isExtra = !compared.has(key);',
        check: parity('the staged grid: the note, the idle Confirm, and a built request with $$hashKey'),
    },
    {
        what: 'a stored form keeps $$hashKey',
        file: `${SETUP}/form.js`,
        find: "(key.startsWith('$$') ? undefined : item)",
        replace: 'item',
        check: parity('a restore fills the form once, cleans what an old build left, and arms the autosave'),
    },
    {
        what: 'the autosave writes before the restore has landed',
        file: `${SETUP}/panel.js`,
        find: '        if (panel.autosaveArmed) {\n            scheduleStore();',
        replace: '        if (true) {\n            scheduleStore();',
        check: parity('a restore fills the form once, cleans what an old build left, and arms the autosave'),
    },
    {
        what: 'a restored cap leaves the restrictions hidden',
        file: `${SETUP}/panel.js`,
        find: '            form.restrictVehicles = true;',
        replace: '            form.restrictVehicles = false;',
        check: parity('a restore fills the form once, cleans what an old build left, and arms the autosave'),
    },
    {
        what: 'a server default is kept when GE no longer names it',
        file: `${SETUP}/panel.js`,
        find: '        data.serverDefaults = (payload && payload.serverDefaults) || null;',
        replace: '        data.serverDefaults = (payload && payload.serverDefaults) || data.serverDefaults;',
        check: parity('assist holds and the jump penalty name the defaults they were told'),
    },
    {
        what: 'a dataset without car lists blanks the known set',
        file: `${SETUP}/panel.js`,
        find: '        if (payload && payload.carLists) {\n            data.carLists = asArray(payload.carLists);\n        }',
        replace: '        data.carLists = asArray(payload && payload.carLists);',
        check: parity('cars, configs, restrictions and car lists'),
    },
    {
        what: 'a described race is asked for again',
        file: `${SETUP}/panel.js`,
        find: '        if (raceId && !panel.raceMetaById[raceId]) {',
        replace: '        if (raceId) {',
        check: parity('the dataset push fills the lists, the race list shows each race\'s facts'),
    },
    {
        what: 'Confirm does not flush the pending save first',
        file: `${SETUP}/panel.js`,
        find: "        flushAutosave();\n        callInit('start_race_from_ui'",
        replace: "        callInit('start_race_from_ui'",
        check: parity('the staged grid: the note, the idle Confirm, and a built request with $$hashKey'),
    },
    {
        what: 'the staged compare claims before both formats are heard',
        file: `${SETUP}/panel.js`,
        find: '        if (!panel.autosaveArmed || !panel.formats.isHeard()) {',
        replace: '        if (!panel.autosaveArmed) {',
        check: parity('the staged grid makes no claim before the formats are heard'),
    },
    {
        what: 'a click inside a dropdown closes it',
        file: `${SETUP}/panel.js`,
        find: "            if (node.classList && node.classList.contains('bc-dd') && root.value && root.value.contains(node)) {",
        replace: '            if (false) {',
        check: parity('the settings menu: race options, a preference, a server switch and the layout reset'),
    },
    {
        what: 'the heartbeat comes every two seconds',
        file: `${SETUP}/panel.js`,
        find: 'const HEARTBEAT_INTERVAL = 1000;',
        replace: 'const HEARTBEAT_INTERVAL = 2000;',
        check: parity('mount: the pulls a freshly added app sends, and the heartbeat'),
    },
    {
        what: 'a pending Tournament edit is overwritten by a server change',
        file: `${SETUP}/formats.js`,
        find: '        if (sameData(buildFormat(form), base)) {\n            seedFormat(server);\n        }',
        replace: '        seedFormat(server);',
        check: parity('the Tournament section follows the server without eating a pending edit'),
    },
    {
        what: 'a live setting rolls without comparing against the state acted on',
        file: `${SETUP}/roster.js`,
        find: '        if (now.car !== previous.car || now.randomTrim !== previous.randomTrim',
        replace: '        if (true || now.car !== previous.car || now.randomTrim !== previous.randomTrim',
        check: parity('the AI live settings re-roll the cars, a restore never does'),
    },
    {
        what: 'a restore does not record its settings as acted on',
        file: `${SETUP}/roster.js`,
        find: '    function settleRestoredLineup() {\n        aiLive = aiLiveState();',
        replace: '    function settleRestoredLineup() {',
        check: parity('the AI live settings re-roll the cars, a restore never does'),
    },
    {
        what: 'a shrink leaves the roll in flight alive',
        file: `${SETUP}/roster.js`,
        find: '            // add its entries onto the lineup just shortened.\n            rollToken += 1;',
        replace: '            // add its entries onto the lineup just shortened.',
        check: parity('the AI count applies on a pause, on blur and on Enter, never on an unreadable number'),
    },
    {
        what: 'a roll answered after the untick is applied',
        file: `${SETUP}/roster.js`,
        find: '        if (!payload || payload.token !== rollToken || !form.aiEnabled) {',
        replace: '        if (!payload || payload.token !== rollToken) {',
        check: parity('AI: ticking fields a lineup, the replies fill it, the editor changes one driver'),
    },
    {
        what: 'the count applies after a shorter pause',
        file: `${SETUP}/roster.js`,
        find: 'const ROSTER_COUNT_DELAY = 500;',
        replace: 'const ROSTER_COUNT_DELAY = 400;',
        check: parity('the AI count applies on a pause, on blur and on Enter, never on an unreadable number'),
    },
    {
        what: 'an old limit answer is drawn',
        file: `${SETUP}/aiLimit.js`,
        find: '        if (!payload || payload.token !== token) {',
        replace: '        if (!payload) {',
        check: parity('the vehicle restrictions on the AI lineup are asked for and drawn'),
    },
    {
        what: 'the limit question goes out without its pause',
        file: `${SETUP}/aiLimit.js`,
        find: 'const LIMIT_PREVIEW_DELAY = 250;',
        replace: 'const LIMIT_PREVIEW_DELAY = 0;',
        check: parity('the vehicle restrictions on the AI lineup are asked for and drawn'),
    },
    {
        what: 'the lineup tripwire ignores an AI car of their own',
        file: `${SETUP}/AiSection.vue`,
        find: '    if (form.value.aiCar) {\n        return false;\n    }\n    const forced',
        replace: '    const forced',
        check: parity('the lineup that holds another car than Car (all) forces is named'),
    },
    {
        what: 'a cleared number field stores an empty string',
        file: `${SETUP}/NumberField.vue`,
        find: '    if (isEmpty(view)) {\n        return null;\n    }',
        replace: "    if (isEmpty(view)) {\n        return '';\n    }",
        check: parity('a restore fills the form once, cleans what an old build left, and arms the autosave'),
    },
    {
        what: 'a number outside min and max is taken',
        file: `${SETUP}/NumberField.vue`,
        find: '    const next = parsed !== undefined && isInBounds(parsed) ? parsed : undefined;',
        replace: '    const next = parsed;',
        check: parity('the AI count applies on a pause, on blur and on Enter, never on an unreadable number'),
    },
    {
        what: 'the box is rewritten by the field\'s own model write',
        file: `${SETUP}/NumberField.vue`,
        find: '    if (value === modelValue || (modelValue !== modelValue && value !== value)) {\n        return;\n    }',
        replace: '',
        check: parity('start order, qualifying and the tournament lock'),
    },
    {
        what: 'a model written from outside fires the field\'s change',
        file: `${SETUP}/NumberField.vue`,
        find: '    modelValue = value;\n    if (!isEmpty(value)',
        replace: "    modelValue = value;\n    emit('change');\n    if (!isEmpty(value)",
        check: parity('the AI live settings re-roll the cars, a restore never does'),
    },
    {
        what: 'a number field without the typing guard',
        file: `${SETUP}/NumberField.vue`,
        find: '<input ref="input" v-typing-guard type="number"',
        replace: '<input ref="input" type="number"',
        check: assertEveryFieldGuarded,
    },
    {
        what: 'the delete click reaches its row and loads it',
        file: `${SETUP}/PresetsSection.vue`,
        find: '@click.stop="deletePreset(name)"',
        replace: '@click="deletePreset(name)"',
        check: parity('presets: save, load, delete, and an unasked list'),
    },
    {
        what: 'closing the preset list leaves a row armed',
        file: `${SETUP}/PresetsSection.vue`,
        find: "    if (open !== 'preset') {\n        armedName.value = '';\n    }",
        replace: "    if (false) {\n        armedName.value = '';\n    }",
        check: parity('presets: save, load, delete, and an unasked list'),
    },
    {
        what: 'the password stays in the box after a submit',
        file: `${SETUP}/LockScreen.vue`,
        find: "    callInit('submit_setup_password', password.value);\n    password.value = '';",
        replace: "    callInit('submit_setup_password', password.value);",
        check: parity('the lock: a password box until the server unlocks the panel'),
    },
    {
        what: 'the selected option is not marked',
        file: `${SETUP}/SetupDropdown.vue`,
        find: ':class="{ sel: option.v === selected, ',
        replace: ':class="{ sel: false, ',
        check: parity('the dataset push fills the lists, the race list shows each race\'s facts'),
    },
    {
        what: 'a help text changes a word',
        file: `${SETUP}/helpText.js`,
        find: "race: 'The track this race runs on. Pick it first, everything below applies to it.',",
        replace: "race: 'The track this race runs on. Pick it first, everything else applies to it.',",
        check: assertTipsMatch,
    },
    {
        what: 'the markup asks for a help key that does not exist',
        file: `${SETUP}/BasicsSection.vue`,
        find: "v-bc-tip=\"() => panel.tip('race')\"",
        replace: "v-bc-tip=\"() => panel.tip('rase')\"",
        check: assertTipKeysBothWays,
    },
    {
        what: 'a declaration of the stylesheet changes',
        file: `${SETUP}/SetupPanel.vue`,
        find: '.bc-setup :deep(.bc-row > span) { flex: 0 0 min(42%, 185px); }',
        replace: '.bc-setup :deep(.bc-row > span) { flex: 0 0 min(44%, 185px); }',
        check: assertStylesheetVerbatim,
    },
    {
        what: 'a rule loses :deep() and stops reaching the sections',
        file: `${SETUP}/SetupPanel.vue`,
        find: '.bc-setup :deep(.bc-warn) {',
        replace: '.bc-setup .bc-warn {',
        check: assertStylesheetVerbatim,
    },
];

// Caught means caught by the check's own assertion. A mutant that no longer compiles or loads is a broken mutation,
// not a caught one.
function caughtForTheRightReason(mutation) {
    return error => {
        if (!(error instanceof assert.AssertionError)) {
            throw new Error(`"${mutation.what}" failed for another reason: ${error && error.stack}`);
        }
        return true;
    };
}

for (const mutation of MUTATIONS) {
    test(`mutation caught: ${mutation.what}`, async t => {
        t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
        await mutation.check({ timers: t.mock.timers, vfs: createVfs() });
        const mutant = createVfs();
        mutant.mutate(mutation.file, mutation.find, mutation.replace);
        await assert.rejects(mutation.check({ timers: t.mock.timers, vfs: mutant }), caughtForTheRightReason(mutation));
    });
}
