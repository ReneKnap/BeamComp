// Checks of BeamCompShared that the mutation suite also runs against changed copies. Each mounts a small fixture
// app (served from the overlay of `vfs`) that uses the shared file under test.

import assert from 'node:assert/strict';
import { createVfs } from '../lib/vfs.mjs';
import { createWorld } from '../lib/world.mjs';
import { mountVueApp } from '../lib/vue.mjs';

const FIXTURE_DIR = '/ui/modules/apps/HarnessFixture';

const BOUNDARY_SHELL = `<template><Child /></template>
<script setup>
import { useAppBoundary } from '../BeamCompShared/errors.js';
import Child from './Child.vue';
useAppBoundary({ build: 'test-build', report: line => window.__fixtureReports.push(line) });
</script>`;

const BOUNDARY_CHILD = `<template>
  <div class="fx"><span>still here</span><button class="boom" @click="boom">boom</button></div>
</template>
<script setup>
let clicks = 0;
if (window.__fixtureMode === 'setup') { throw new Error('setup failed'); }
function boom() {
    clicks++;
    throw new Error(window.__fixtureMode === 'varied' ? 'click failed ' + clicks : 'click failed');
}
</script>`;

export async function mountBoundaryFixture(mode, { vfs = createVfs() } = {}) {
    window.__fixtureReports = [];
    window.__fixtureMode = mode;
    vfs.overlay.set(`${FIXTURE_DIR}/app.vue`, BOUNDARY_SHELL);
    vfs.overlay.set(`${FIXTURE_DIR}/Child.vue`, BOUNDARY_CHILD);
    return mountVueApp('HarnessFixture', { world: createWorld(), vfs });
}

export async function assertErrorContainedAfterMount({ vfs } = {}) {
    const app = await mountBoundaryFixture('none', { vfs });
    await app.click('.boom');
    assert.equal(app.hostErrors.length, 0, 'nothing reached the game error box');
    assert.deepEqual(app.texts(), ['still here', 'boom']);
    await app.click('.boom');
    assert.deepEqual(window.__fixtureReports.slice(1), ['error in native event handler: Error: click failed']);
    await app.unmount();
}

const TIP_APP = `<template>
  <div class="panel" data-bc-tip-root><button class="a" v-bc-tip="'Help for A.'">A</button></div>
</template>
<script setup>
import { vBcTip } from '../BeamCompShared/tips.js';
</script>`;

export async function assertTipDelay({ timers, vfs = createVfs() }) {
    window.localStorage.removeItem('apps:beamComp.tooltips');
    vfs.overlay.set(`${FIXTURE_DIR}/app.vue`, TIP_APP);
    const app = await mountVueApp('HarnessFixture', { world: createWorld(), vfs, timers });
    const shown = () => {
        const box = app.query('.panel > .bc-tip');
        return box !== null && box.style.display === 'block';
    };
    await app.fire('.a', new MouseEvent('mouseenter'));
    await app.advance(1199);
    assert.equal(shown(), false, 'nothing before 1200 ms');
    await app.advance(1);
    assert.equal(shown(), true, 'help at 1200 ms');
    await app.unmount();
}
