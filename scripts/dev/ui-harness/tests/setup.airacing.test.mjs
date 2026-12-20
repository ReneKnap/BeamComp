// The setup panel's three AI driving switches (checks in setup.airacing.mjs): Racing mode and Off-road style, added
// after the port from Angular, and Avoid cars, which the original could not switch off (bug
// setup-avoid-cars-box-cannot-turn-off). There is no original to compare these promises with: each is a named check
// here and a mutant in setup.mutations.test.mjs.

import test from 'node:test';
import { installDom } from '../lib/dom.mjs';
import {
    assertAvoidCarsRidesTheRequest,
    assertCopyRules,
    assertFormLogic,
    assertOldAvoidIgnored,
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

test('Avoid cars, Racing mode and Off-road style close the Advanced block: on, on, off for a form without them',
    withClock(assertSwitchRows));

test('an untouched set sends avoid: true and nothing else, and stores nothing', withClock(assertUntouchedSendsNothing));

test('Avoid cars unticked sends avoid: false, ticked again the untouched request',
    withClock(assertAvoidCarsRidesTheRequest));

test('a stored aiAvoid from before the fix is not read: the box opens ticked, the request is the default',
    withClock(assertOldAvoidIgnored));

test('a moved switch rides the request, and leaves it again on its default', withClock(assertSwitchesRideTheRequest));

test('a stored form or preset with all three moved restores them, a preset from before them puts them back',
    withClock(assertStoredDeviationRestores));

test('a saved preset carries a moved switch and nothing for one on its default', withClock(assertPresetCarriesDeviation));

test('any switch moved after Confirm shows the staged-grid note', withClock(assertStagedGridSeesSwitches));

test('form.js: the defaults, what counts as a switch, the request for every state', async () => {
    await assertFormLogic();
});

test('the help texts of Skill and the three switches follow the copy rules', async () => {
    await assertCopyRules();
});
