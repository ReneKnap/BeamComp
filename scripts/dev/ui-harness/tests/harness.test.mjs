// The harness itself: does it really run the game's pipeline, and does it fail loudly where it should?

import test from 'node:test';
import assert from 'node:assert/strict';
import { createVfs } from '../lib/vfs.mjs';
import { createWorld } from '../lib/world.mjs';
import { installDom } from '../lib/dom.mjs';
import { loadAppModule, mountVueApp } from '../lib/vue.mjs';
import { mountAngularApp } from '../lib/angular.mjs';
import { declaredProps } from '../lib/touchpoints.mjs';

const FIXTURE = '/ui/modules/apps/HarnessFixture/app.vue';

function fixtureVfs(files) {
    const vfs = createVfs();
    for (const [loaderPath, source] of Object.entries(files)) {
        vfs.overlay.set(loaderPath, source);
    }
    return vfs;
}

test('the game runtime compiles and mounts an SFC, scoped styles under the game prefix', async () => {
    const vfs = fixtureVfs({
        [FIXTURE]: `<template><div class="fx">{{ text }}</div></template>
<script setup>
import { ref } from 'vue';
const text = ref('mounted');
</script>
<style scoped>.fx { color: red; }</style>`,
    });
    const app = await mountVueApp('HarnessFixture', { world: createWorld(), vfs });
    assert.deepEqual(app.texts(), ['mounted']);
    const root = app.query('.fx');
    assert.ok([...root.attributes].some(attr => attr.name.startsWith('data-v-bng-')), 'scope id uses the game prefix');
    const css = [...document.head.querySelectorAll('style')].map(style => style.textContent).join('\n');
    assert.match(css, /\.fx\[data-v-bng-[a-z0-9]+\]/);
    await app.unmount();
});

test('a relative import out of the app folder resolves through the game resolver', async () => {
    const vfs = fixtureVfs({
        [FIXTURE]: `<template><div class="fx">{{ where }}</div></template>
<script setup>
import { whereAmI } from '../HarnessFixtureShared/where.js';
const where = whereAmI();
</script>`,
        '/ui/modules/apps/HarnessFixtureShared/where.js':
            "export function whereAmI() { return typeof __dirname === 'string' ? __dirname : 'unknown'; }",
    });
    const app = await mountVueApp('HarnessFixture', { world: createWorld(), vfs });
    assert.deepEqual(app.texts(), ['/ui/modules/apps/HarnessFixtureShared']);
    await app.unmount();
});

test('an import the harness cannot serve is reported by name', async () => {
    const vfs = fixtureVfs({
        [FIXTURE]: `<template><div /></template>
<script setup>
import { nothing } from '@/services/notThere';
</script>`,
    });
    await assert.rejects(loadAppModule('HarnessFixture', { world: createWorld(), vfs }), /\/ui\/ui-vue\/src\/services\/notThere/);
});

test('SCSS is refused, plain CSS is the pattern', async () => {
    const vfs = fixtureVfs({
        [FIXTURE]: `<template><div /></template>
<style lang="scss" scoped>.a { .b { color: red; } }</style>`,
    });
    await assert.rejects(loadAppModule('HarnessFixture', { world: createWorld(), vfs }), /ADR-0068/);
});

test("the game's real useEvents runs and lets go of its hooks on unmount", async () => {
    const vfs = fixtureVfs({
        [FIXTURE]: `<template><div class="fx">{{ seen }}</div></template>
<script setup>
import { ref } from 'vue';
import { useEvents } from '@/services/events';
const seen = ref('none');
useEvents().on('HarnessHook', data => { seen.value = data.value; });
</script>`,
    });
    const world = createWorld();
    const app = await mountVueApp('HarnessFixture', { world, vfs });
    await app.emit('HarnessHook', { value: 'heard' });
    assert.deepEqual(app.texts(), ['heard']);
    assert.equal(world.bus.listenerCount('HarnessHook'), 1);
    await app.unmount();
    assert.equal(world.bus.listenerCount('HarnessHook'), 0);
});

test('the fake bus is no kinder than the game bus: a listener throw escapes emit', () => {
    const world = createWorld();
    world.bus.on('Boom', () => {
        throw new Error('boom');
    });
    assert.throws(() => world.bus.emit('Boom'), /boom/);
});

test('the BngBinding stub declares exactly the props of the game component', async () => {
    const real = await declaredProps('/ui/ui-vue/src/common/components/base/bngBinding.vue');
    const world = createWorld();
    const vfs = fixtureVfs({
        [FIXTURE]: `<template><div /></template>
<script>
import { BngBinding } from '@/common/components/base';
export const stubProps = Object.keys(BngBinding.props);
export default {};
</script>`,
    });
    const namespace = await loadAppModule('HarnessFixture', { world, vfs });
    assert.deepEqual([...namespace.stubProps].sort(), [...real].sort());
});

test("browser globals exist in Node's realm, where the compiled modules run", async () => {
    await installDom();
    for (const name of ['MutationObserver', 'requestAnimationFrame', 'getComputedStyle', 'SVGElement']) {
        assert.equal(typeof globalThis[name], 'function', name);
    }
});

test("the Angular original mounts with the game's AngularJS and records its GE calls", async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const world = createWorld();
    const app = await mountAngularApp('BeamCompControls', { world, timers: t.mock.timers });
    assert.ok(app.texts().includes('BeamComp assist keys'));
    assert.ok(world.lua.includes('extensions.core_input_bindings.notifyUI("beamcomp controls window")'));
    await app.unmount();
});
