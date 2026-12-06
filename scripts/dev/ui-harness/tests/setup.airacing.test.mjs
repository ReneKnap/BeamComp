// The setup panel's two AI driving switches, Racing mode and Off-road style (checks in setup.airacing.mjs). They were
// added after the port from Angular, so there is no original to compare with: each promise is a named check here and
// a mutant in setup.mutations.test.mjs.

import test from 'node:test';
import { installDom } from '../lib/dom.mjs';
import {
    assertCopyRules,
    assertFormLogic,
    assertPresetCarriesDeviation,
    assertStagedGridSeesSwitches,
    assertStoredDeviationRestores,
    assertSwitchesRideTheRequest,
    assertSwitchRows,
    assertUntouchedSendsNothing,
} from './setup.airacing.mjs';

await installDom();

function withClock(check) {
    return async t => {
        t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
        await check({ timers: t.mock.timers });
    };
}

test('Racing mode and Off-road style close the Advanced block: on and off for a form that never heard of them',
    withClock(assertSwitchRows));

test('an untouched pair sends nothing and stores nothing', withClock(assertUntouchedSendsNothing));

test('a moved switch rides the request, and leaves it again on its default', withClock(assertSwitchesRideTheRequest));

test('a stored form with both moved restores them, a preset from before them puts them back',
    withClock(assertStoredDeviationRestores));

test('a saved preset carries a moved switch and nothing for one on its default', withClock(assertPresetCarriesDeviation));

test('either switch moved after Confirm shows the staged-grid note', withClock(assertStagedGridSeesSwitches));

test('form.js: the defaults, what counts as a switch, the request for every state', async () => {
    await assertFormLogic();
});

test('the help texts of Skill and the two switches follow the copy rules', async () => {
    await assertCopyRules();
});
