// The refactor contract for the grid editor: every scenario produces the same panel, the same GE payloads, the
// same focus and the same hover help in the Angular original and in the Vue port (grid.scenarios.mjs). Until the
// port exists, the scenarios characterize the Angular original: it runs on both sides and must agree with itself.

import test from 'node:test';
import assert from 'node:assert/strict';
import { installDom } from '../lib/dom.mjs';
import { assertParity, enableClock, mountAngular, normaliseTranscript, SCENARIOS } from './grid.scenarios.mjs';

await installDom();

for (const name of Object.keys(SCENARIOS)) {
    test(`grid parity: ${name}`, async t => {
        enableClock(t);
        await assertParity(name, { timers: t.mock.timers, port: mountAngular });
    });
}

test('grid parity normalisation only drops the first-press proof lines', () => {
    const lines = [
        "beamcomp_init.note_grid_plan('first press 1 of 3, press via pointer: 3 moves (button reported held), 160 px from the press, ended by pointerup, the window moved -80,0 px')",
        "beamcomp_init.note_grid_plan('press via pointer: 1 move (button reported held), 40 px from the press, ended by pointercancel, the window moved -40,0 px')",
        "beamcomp_init.grid_set('rowGap', 7)",
    ];
    const [checkpoint] = normaliseTranscript([{ label: 'x', tree: [], focus: null, tip: null, lua: lines }]);
    assert.deepEqual(checkpoint.lua, lines.slice(1));
});
