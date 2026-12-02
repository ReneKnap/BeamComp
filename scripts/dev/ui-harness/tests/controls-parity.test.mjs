// The refactor contract for the controls window: every scenario produces the same GE payloads, the same
// controls-store calls and the same visible text in the Angular original and in the Vue port
// (controls.scenarios.mjs). The BngBinding drawing path, which the original can no longer reach on 0.40, is
// covered in controls.test.mjs.

import test from 'node:test';
import assert from 'node:assert/strict';
import { installDom } from '../lib/dom.mjs';
import { assertParity, normaliseTranscript, SCENARIOS } from './controls.scenarios.mjs';

await installDom();

for (const name of Object.keys(SCENARIOS)) {
    test(`parity: ${name}`, async t => {
        t.mock.timers.enable({ apis: ['setTimeout'] });
        await assertParity(name, { timers: t.mock.timers });
    });
}

test('parity normalisation only touches the two lines it names', () => {
    const probe = "if beamcomp_init then beamcomp_init.note_controls('bindings drawn by the built-in fallback (angular has no \\'binding\\' directive); rebinding in the window; settings open nothing') end";
    const mounted = "if beamcomp_init then beamcomp_init.note_controls('vue app mounted (ui x, shared y from z)') end";
    const [checkpoint] = normaliseTranscript([{ label: 'x', texts: [], store: [], lua: [mounted, probe, 'other()'] }]);
    assert.deepEqual(checkpoint.lua, [
        "if beamcomp_init then beamcomp_init.note_controls('bindings drawn by the built-in fallback (<reason>); rebinding in the window; settings open nothing') end",
        'other()',
    ]);
});
