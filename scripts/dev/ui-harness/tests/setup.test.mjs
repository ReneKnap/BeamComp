// The Vue setup panel where it has no Angular counterpart to be compared with (setup.parity.test.mjs covers everything
// else): the mount and probe lines, the build marker mirror, the typing guard on every field, the copy table against
// the markup, the stylesheet against the original's, the hook guard.

import test from 'node:test';
import assert from 'node:assert/strict';
import { installDom } from '../lib/dom.mjs';
import {
    assertBuildMarkerMirrored,
    assertEveryFieldGuarded,
    assertHookGuard,
    assertMountLines,
    assertStylesheetVerbatim,
    assertTipKeysBothWays,
    assertTypingFallback,
} from './setup.checks.mjs';
import { HEARTBEAT, splitHeartbeats } from './setup.scenarios.mjs';

await installDom();

test('the console names the typing guard and the UI build, shared helpers included', async () => {
    await assertMountLines();
});

test('the UI build string is GE\'s BUILD_MARKER', () => {
    assertBuildMarkerMirrored();
});

test('every text, number and password field pauses the game keys, and lets go on unmount', async () => {
    await assertEveryFieldGuarded();
});

test('without the game\'s directive the fields fall back to the Angular directive\'s two calls', async () => {
    await assertTypingFallback();
});

test('every help key the markup uses exists, and every help text is used', async () => {
    await assertTipKeysBothWays();
});

test('the stylesheet is the original\'s, rule by rule', async () => {
    await assertStylesheetVerbatim();
});

test('a payload that throws stays inside its hook', async () => {
    await assertHookGuard();
});

test('the parity transcripts count the heartbeat and keep every other call in order', () => {
    const calls = ['a()', HEARTBEAT, 'b()', HEARTBEAT];
    assert.deepEqual(splitHeartbeats(calls), { lua: ['a()', 'b()'], heartbeats: 2 });
});
