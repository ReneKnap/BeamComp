// The Vue race HUD where a parity scenario cannot speak for it (hud.parity.test.mjs covers everything else): the
// pure functions input by input against the Angular originals, the UI build marker, the hook guard, the listeners,
// the stylesheet moved verbatim, and what the source itself promises.

import test from 'node:test';
import { installDom } from '../lib/dom.mjs';
import {
    assertAfkResult,
    assertAppJsonUnchanged,
    assertFrameWarning,
    assertHookGuard,
    assertListenersReleased,
    assertMountLine,
    assertNoPerFrameReactivity,
    assertNoTitleAttribute,
    assertPureFunctionsMatch,
    assertStylesheetVerbatim,
} from './hud.checks.mjs';

await installDom();

test('hud: every pure function gives what the Angular original gave', async () => {
    await assertPureFunctionsMatch();
});

test('hud: a drag run that gained no ground reads AFK on its timeslip', async () => {
    await assertAfkResult();
});

test('hud: the mount line proves the Vue HUD, its build and the shared helpers', async () => {
    await assertMountLine();
});

test('hud: a push that throws stays inside the hook handler', async () => {
    await assertHookGuard();
});

test('hud: every hook listener goes with the app', async () => {
    await assertListenersReleased();
});

test('hud: the stylesheet is the Angular one, rule for rule, scoped', async () => {
    await assertStylesheetVerbatim();
});

test('hud: no watcher and no deep reactivity over the per-frame payload', async () => {
    await assertNoPerFrameReactivity();
});

test('hud: the invisible title= is not ported', async () => {
    await assertNoTitleAttribute();
});

test('hud: the frame warning heads the top component', async () => {
    await assertFrameWarning();
});

test('hud: app.json is unchanged, the frame stays "interactive": "no"', () => {
    assertAppJsonUnchanged();
});
