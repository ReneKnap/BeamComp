// The race HUD's mutations, by the rule of mutations.test.mjs: each breaks one promise of the Vue sources in an
// in-memory copy (the files on disk are never touched) and names the check that must catch it. The check first runs
// against the real sources, where it must pass, then against the mutant, where it must fail with its own assertion.
// vfs.mutate throws when its pattern is absent, so a mutation that changed nothing cannot count as caught.
//
// A file of its own rather than more rows in mutations.test.mjs, which the other apps' parts extend in parallel.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createVfs } from '../lib/vfs.mjs';
import { installDom } from '../lib/dom.mjs';
import { assertParity } from './hud.scenarios.mjs';
import {
    assertAfkResult,
    assertNoPerFrameReactivity,
    assertNoTitleAttribute,
    assertPureFunctionsMatch,
    assertStylesheetVerbatim,
} from './hud.checks.mjs';

await installDom();

const HUD = '/ui/modules/apps/BeamCompHud';

const parity = name => options => assertParity(name, options);

const MUTATIONS = [
    {
        what: 'asArray dropped for entries: a Lua {} reaches the board',
        file: `${HUD}/snapshot.js`,
        find: 'hud.entries = asArray(hud.entries);',
        replace: 'hud.entries = hud.entries || [];',
        check: parity('an empty Lua list arrives as {}'),
    },
    {
        what: 'the provisional card shows the empty re-ranked list instead of the live rows',
        file: `${HUD}/snapshot.js`,
        find: 'hud.provisionalEntries.length ? hud.provisionalEntries : hud.entries;',
        replace: 'hud.provisionalEntries;',
        check: parity('racing: the finish banner, then the provisional card'),
    },
    {
        what: 'the provisional card does not wait for the finish banner',
        file: `${HUD}/snapshot.js`,
        find: '&& !hud.analysisOpen && !isFinishBannerUp);',
        replace: '&& !hud.analysisOpen);',
        check: parity('racing: the finish banner, then the provisional card'),
    },
    {
        what: 'the live window keeps two rows behind instead of three',
        file: `${HUD}/standings.js`,
        find: 'const rowsBehind = 3;',
        replace: 'const rowsBehind = 2;',
        check: parity('racing: ten cars, the window and the size buckets'),
    },
    {
        what: 'the position-gain flash lasts one second',
        file: `${HUD}/standings.js`,
        find: 'const FLASH_MS = 2000;',
        replace: 'const FLASH_MS = 1000;',
        check: parity('racing: the position-gain flash'),
    },
    {
        what: 'the time is padded wrongly below ten seconds',
        file: `${HUD}/format.js`,
        find: "return `${m}:${s < 10 ? '0' : ''}${s.toFixed(2)}`;",
        replace: "return `${m}:${s < 9 ? '0' : ''}${s.toFixed(2)}`;",
        check: assertPureFunctionsMatch,
    },
    {
        what: 'the finish banner stands 2.5 s',
        file: `${HUD}/banners.js`,
        find: 'const FINISH_BANNER_MS = 3000;',
        replace: 'const FINISH_BANNER_MS = 2500;',
        check: parity('racing: the finish banner, then the provisional card'),
    },
    {
        what: 'the finish banner fires on the first push of a reload',
        file: `${HUD}/banners.js`,
        find: '        if (wasLocalFinished === null) {\n            wasLocalFinished = isFinished;\n            return;\n        }\n',
        replace: '',
        check: parity('racing: the finish banner, then the provisional card'),
    },
    {
        what: 'the jump-start banner stands 3 s',
        file: `${HUD}/banners.js`,
        find: 'const JUMP_BANNER_MS = 3500;',
        replace: 'const JUMP_BANNER_MS = 3000;',
        check: parity('racing: the jump-start banner'),
    },
    {
        what: 'the champion banner stands 4 s',
        file: `${HUD}/banners.js`,
        find: 'const WINNER_BANNER_MS = 5000;',
        replace: 'const WINNER_BANNER_MS = 4000;',
        check: parity('finished: the series, the box and the champion banner'),
    },
    {
        what: 'the final card is not collapsed behind the champion banner',
        file: `${HUD}/banners.js`,
        find: 'isCardCollapsed.value = !!(pendingWinner || winnerBanner.value.active);',
        replace: 'isCardCollapsed.value = false;',
        check: parity('finished: the series, the box and the champion banner'),
    },
    {
        what: 'give up stays armed for 4 s',
        file: `${HUD}/giveup.js`,
        find: 'const GIVE_UP_ARM_MS = 3000;',
        replace: 'const GIVE_UP_ARM_MS = 4000;',
        check: parity('racing: give up takes two clicks'),
    },
    {
        what: 'give up sends on the first click',
        file: `${HUD}/giveup.js`,
        find: '        if (!isArmed.value) {',
        replace: '        if (false) {',
        check: parity('racing: give up takes two clicks'),
    },
    {
        what: 'the heartbeat goes every two seconds',
        file: `${HUD}/RaceHud.vue`,
        find: 'const HEARTBEAT_MS = 1000;',
        replace: 'const HEARTBEAT_MS = 2000;',
        check: parity('mount: the heartbeat, and nothing drawn before the first push'),
    },
    {
        what: 'the heartbeat outlives the app',
        file: `${HUD}/RaceHud.vue`,
        find: '    clearInterval(heartbeat);\n',
        replace: '',
        check: parity('mount: the heartbeat, and nothing drawn before the first push'),
    },
    {
        what: 'the timeslip page is not reset when the own heat goes onto the strip',
        file: `${HUD}/RaceHud.vue`,
        find: '    if (dragView.value && dragView.value.ownRunning) {\n        dragSlip.page = -1;\n    }\n',
        replace: '',
        check: parity('drag: the strip, the timeslip and the bracket'),
    },
    {
        what: 'paging older does not skip the copy of the latest own heat',
        file: `${HUD}/drag.js`,
        find: '    if (next === 0 && view.latestIsOwn) {',
        replace: '    if (false) {',
        check: parity('drag: the strip, the timeslip and the bracket'),
    },
    {
        what: 'a drag run that gained no ground reads nothing on its timeslip',
        file: `${HUD}/drag.js`,
        find: ", afk: 'AFK' };",
        replace: ' };',
        check: assertAfkResult,
    },
    {
        what: 'the live board decides "which row is me" by name',
        file: `${HUD}/LiveRace.vue`,
        find: "'bc-local': e.isLocal, 'bc-finished'",
        replace: "'bc-local': e.name === hud.localEntry?.name, 'bc-finished'",
        check: parity('racing: the live board'),
    },
    {
        what: 'the REL toggle asks GE for something else',
        file: `${HUD}/LiveRace.vue`,
        find: "callInitIfLoaded('cycle_interval_mode');",
        replace: "callInitIfLoaded('cycle_interval');",
        check: parity('racing: the live board'),
    },
    {
        what: 'the lap readout loses the space before the CP count',
        file: `${HUD}/LiveRace.vue`,
        find: "LAP {{ hud.localEntry.currentLap }}/{{ hud.localEntry.lapCount }}{{ ' ' }}",
        replace: 'LAP {{ hud.localEntry.currentLap }}/{{ hud.localEntry.lapCount }} ',
        check: parity('racing: the live board'),
    },
    {
        what: 'a DNF cell prints "undefined" for a count GE left out',
        file: `${HUD}/FinalStandings.vue`,
        find: "joinDefined('DNF (CP ', e.checkpoint, '/', e.count, ')')",
        replace: '`DNF (CP ${e.checkpoint}/${e.count})`',
        check: parity('finished: the final standings'),
    },
    {
        what: 'a lap counter GE left out reads "undefined"',
        file: `${HUD}/LiveRace.vue`,
        find: "LAP {{ hud.localEntry.currentLap }}/{{ hud.localEntry.lapCount }}{{ ' ' }}",
        replace: "{{ `LAP ${hud.localEntry.currentLap}/${hud.localEntry.lapCount} ` }}",
        check: parity('racing: the live board'),
    },
    {
        what: 'a null record class reads "bc-rec-" instead of "bc-rec-null"',
        file: `${HUD}/format.js`,
        find: "return parts.filter(part => part !== undefined).map(String).join('');",
        replace: "return parts.filter(part => part !== undefined).join('');",
        check: parity('qualifying: the circuit board'),
    },
    {
        what: 'Race setup shows without the server\'s verdict',
        file: `${HUD}/FinalStandings.vue`,
        find: '<button v-if="hud.setupReopenAvailable"',
        replace: '<button v-if="true"',
        check: parity('finished: the final standings'),
    },
    {
        what: 'Analysis shows while statistics are off',
        file: `${HUD}/FinalStandings.vue`,
        find: '<button v-if="hud.analysisAvailable"',
        replace: '<button v-if="true"',
        check: parity('finished: the final standings'),
    },
    {
        what: 'the countdown push is merged into the last one instead of replacing it',
        file: `${HUD}/CountdownOverlay.vue`,
        find: 'countdown.value = data || { active: false };',
        replace: 'countdown.value = { ...countdown.value, ...(data || { active: false }) };',
        check: parity('the countdown overlay'),
    },
    {
        what: 'GO! stands 1 s',
        file: `${HUD}/CountdownOverlay.vue`,
        find: 'const GO_SHOWN_MS = 1200;',
        replace: 'const GO_SHOWN_MS = 1000;',
        check: parity('the countdown overlay'),
    },
    {
        what: 'the notice push is merged into the last one, a surface outlives its push',
        file: `${HUD}/NoticeOverlay.vue`,
        find: 'notice.value = data || {};',
        replace: 'notice.value = { ...notice.value, ...(data || {}) };',
        check: parity('the notice overlay'),
    },
    {
        what: 'the quali-results minimize goes to the next qualifying',
        file: `${HUD}/RaceHud.vue`,
        find: '<QualiResults v-if="hud.phase === \'qualiResults\'" :hud="hud" />',
        replace: '<QualiResults v-show="hud.phase === \'qualiResults\'" :hud="hud" />',
        check: parity('qualifying: the results card'),
    },
    {
        what: 'a panel loses its pointer-events: auto (the frame no longer hands it down)',
        file: `${HUD}/RaceHud.vue`,
        find: '  box-sizing: border-box;\n  pointer-events: auto;\n}\n.beamcomp-hud :deep(.bc-standings-panel) {',
        replace: '  box-sizing: border-box;\n}\n.beamcomp-hud :deep(.bc-standings-panel) {',
        check: assertStylesheetVerbatim,
    },
    {
        what: 'the series box rule is dropped, and the panel margin wins over it',
        file: `${HUD}/RaceHud.vue`,
        find: '.beamcomp-hud :deep(.bc-series-box) {\n  padding: 6px 10px;\n  margin-top: 6px;\n  min-width: 160px;\n}\n',
        replace: '',
        check: assertStylesheetVerbatim,
    },
    {
        what: 'the HUD payload becomes deep reactive',
        file: `${HUD}/RaceHud.vue`,
        find: 'const hud = shallowRef(emptySnapshot());',
        replace: 'const hud = shallowRef(emptySnapshot()); const deep = reactive({});',
        check: assertNoPerFrameReactivity,
    },
    {
        what: 'the invisible title= comes back',
        file: `${HUD}/LiveRace.vue`,
        find: '<div class="bc-relmode" @click="cycleIntervalMode">',
        replace: '<div class="bc-relmode" title="Gap relative to: toggle (self / ahead / leader)" @click="cycleIntervalMode">',
        check: assertNoTitleAttribute,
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
    test(`hud mutation caught: ${mutation.what}`, async t => {
        t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
        await mutation.check({ timers: t.mock.timers, vfs: createVfs() });
        const mutant = createVfs();
        mutant.mutate(mutation.file, mutation.find, mutation.replace);
        await assert.rejects(mutation.check({ timers: t.mock.timers, vfs: mutant }), caughtForTheRightReason(mutation));
    });
}
