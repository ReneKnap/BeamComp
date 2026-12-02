// The refactor contract for the setup panel: every scenario produces the same GE payloads, the same visible text and
// the same visible elements with the same state in the Angular original and in the Vue port (setup.scenarios.mjs).

import test from 'node:test';
import { installDom } from '../lib/dom.mjs';
import { assertParity, SCENARIOS } from './setup.scenarios.mjs';

await installDom();

for (const name of Object.keys(SCENARIOS)) {
    test(`parity: ${name}`, async t => {
        t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
        await assertParity(name, { timers: t.mock.timers });
    });
}
