// The refactor contract for the race HUD: every scenario produces the same visible DOM and the same GE payloads in
// the Angular original and in the Vue port (hud.scenarios.mjs). One mock clock drives the timers of both, the
// heartbeat's interval included.

import test from 'node:test';
import { installDom } from '../lib/dom.mjs';
import { assertParity, SCENARIOS } from './hud.scenarios.mjs';

await installDom();

for (const name of Object.keys(SCENARIOS)) {
    test(`hud parity: ${name}`, async t => {
        t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
        await assertParity(name, { timers: t.mock.timers });
    });
}
