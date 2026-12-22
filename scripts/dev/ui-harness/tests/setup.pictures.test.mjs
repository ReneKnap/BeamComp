// Car pictures in the setup panel (checks in setup.pictures.mjs, feature setup-car-pictures). There is no original to
// compare these promises with: each is a named check here and a mutant in setup.mutations.test.mjs.

import test from 'node:test';
import { installDom } from '../lib/dom.mjs';
import {
    assertBoxFitsPanel,
    assertChoiceShown,
    assertClosedRows,
    assertGridStandsAlone,
    assertLineupPictures,
    assertNothingSent,
    assertOnlyNearPictures,
    assertParityReading,
    assertPickersAreTiles,
    assertSearch,
    assertSearchGuarded,
    assertTilePictures,
    assertTilesKeepHelpAway,
} from './setup.pictures.mjs';

await installDom();

function withClock(check) {
    return async t => {
        t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
        await check({ timers: t.mock.timers });
    };
}

test('the seven car pickers open as tiles, the text choices on top, every other dropdown as a list',
    withClock(assertPickersAreTiles));

test('a tile shows its own picture and its full name, and the name alone without one', withClock(assertTilePictures));

test('the search filters by every typed word and starts empty on every opening', withClock(assertSearch));

test('the search field pauses the game keys and lets go when the tiles close', withClock(assertSearchGuarded));

test('the closed rows show the picture of the choice', withClock(assertClosedRows));

test('a lineup entry shows the car the driver races, a replacement included', withClock(assertLineupPictures));

test('the choice is marked and in view on opening', withClock(assertChoiceShown));

test('the tiles take the height the panel has under their row', withClock(assertBoxFitsPanel));

test('only tiles in or near the visible part hold a picture', withClock(assertOnlyNearPictures));

test('pictures reach nothing the panel sends', withClock(assertNothingSent));

test('the hover help of a row stays away from its open tiles', withClock(assertTilesKeepHelpAway));

test('the tile grid stands alone on entries of any kind', async () => {
    await assertGridStandsAlone();
});

test('the parity suite reads an open tile box as the list it replaced', withClock(assertParityReading));
