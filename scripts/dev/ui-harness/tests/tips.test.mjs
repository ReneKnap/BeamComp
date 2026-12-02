// BeamCompShared/tips.js: the hover help of ADR-0049 as one Vue directive. Timing, cancelling, the preference,
// show-time text, one box at a time, and the placement maths (jsdom has no layout, so sizes are stubbed on the
// elements; whether the real panel clips is a Chrome question, memory chrome-ui-harness-four-traps).

import test from 'node:test';
import assert from 'node:assert/strict';
import { createVfs } from '../lib/vfs.mjs';
import { createWorld } from '../lib/world.mjs';
import { mountVueApp } from '../lib/vue.mjs';
import { installDom } from '../lib/dom.mjs';

await installDom();

const TOOLTIP_KEY = 'apps:beamComp.tooltips';

const TIPS_APP = `<template>
  <div class="panel" data-bc-tip-root>
    <button class="a" v-bc-tip="'Help for A.'">A</button>
    <button class="b" v-bc-tip="() => dynamicText()">B</button>
    <button v-if="showC" class="c" v-bc-tip="'Help for C.'">C</button>
    <button class="toggle" @click="showC = !showC">toggle</button>
    <span class="markup" v-bc-tip="'<b>bold</b>'">M</span>
    <span class="empty" v-bc-tip="''">E</span>
  </div>
  <button class="outside" v-bc-tip="'Outside any panel.'">O</button>
</template>
<script setup>
import { ref } from 'vue';
import { vBcTip } from '../BeamCompShared/tips.js';
const showC = ref(true);
const dynamicText = () => window.__tipText;
</script>`;

async function mountTips(t) {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    window.localStorage.removeItem(TOOLTIP_KEY);
    window.__tipText = 'first';
    const vfs = createVfs();
    vfs.overlay.set('/ui/modules/apps/HarnessFixture/app.vue', TIPS_APP);
    return mountVueApp('HarnessFixture', { world: createWorld(), vfs, timers: t.mock.timers });
}

function visibleTip(app) {
    const box = app.query('.panel > .bc-tip');
    return box && box.style.display === 'block' ? box.textContent : null;
}

async function hover(app, selector, ms = 1200) {
    await app.fire(selector, new MouseEvent('mouseenter'));
    await app.advance(ms);
}

test('help appears after 1200 ms of rest on the control, not before', async t => {
    const app = await mountTips(t);
    await hover(app, '.a', 1199);
    assert.equal(visibleTip(app), null);
    await app.advance(1);
    assert.equal(visibleTip(app), 'Help for A.');
    const box = app.query('.bc-tip');
    assert.equal(box.parentNode, app.query('.panel'), 'the box lives inside the marked root');
    assert.equal(box.style.pointerEvents, 'none');
    assert.equal(box.style.position, 'absolute');
    await app.unmount();
});

test('leaving, pressing or clicking cancels or hides the help', async t => {
    const app = await mountTips(t);
    await app.fire('.a', new MouseEvent('mouseenter'));
    await app.fire('.a', new MouseEvent('mouseleave'));
    await app.advance(2000);
    assert.equal(visibleTip(app), null, 'mouseleave before the delay cancels');
    for (const type of ['mousedown', 'click']) {
        await hover(app, '.a');
        assert.equal(visibleTip(app), 'Help for A.');
        await app.fire('.a', new MouseEvent(type, { bubbles: true }));
        assert.equal(visibleTip(app), null, `${type} hides`);
    }
    await app.unmount();
});

test('the preference is read at show time and absent means on', async t => {
    const app = await mountTips(t);
    window.localStorage.setItem(TOOLTIP_KEY, '0');
    await hover(app, '.a');
    assert.equal(visibleTip(app), null);
    window.localStorage.setItem(TOOLTIP_KEY, '1');
    await app.fire('.a', new MouseEvent('mouseleave'));
    await hover(app, '.a');
    assert.equal(visibleTip(app), 'Help for A.');
    await app.unmount();
});

test('a function value is called when the help is shown, not when it was rendered', async t => {
    const app = await mountTips(t);
    window.__tipText = 'changed after the render';
    await hover(app, '.b');
    assert.equal(visibleTip(app), 'changed after the render');
    await app.unmount();
});

test('one box, one tip at a time; an empty text shows nothing', async t => {
    const app = await mountTips(t);
    await hover(app, '.a');
    await hover(app, '.b');
    assert.equal(app.queryAll('.bc-tip').length, 1);
    assert.equal(visibleTip(app), 'first');
    await app.fire('.b', new MouseEvent('mouseleave'));
    await hover(app, '.empty');
    assert.equal(visibleTip(app), null);
    await app.unmount();
});

test('any scroll hides the help (capture phase)', async t => {
    const app = await mountTips(t);
    await hover(app, '.a');
    await app.fire('.panel', new Event('scroll'));
    assert.equal(visibleTip(app), null);
    await app.unmount();
});

test('a control that disappears takes only its own help with it', async t => {
    const app = await mountTips(t);
    await hover(app, '.c');
    assert.equal(visibleTip(app), 'Help for C.');
    await app.click('.toggle');
    assert.equal(visibleTip(app), null, 'its own tip goes with it');
    await app.click('.toggle');
    await hover(app, '.a');
    await app.click('.toggle');
    assert.equal(visibleTip(app), 'Help for A.', 'an unrelated control leaving does not dismiss it');
    await app.unmount();
});

test('the text is set as text, never as markup; no marked root, no help', async t => {
    const app = await mountTips(t);
    await hover(app, '.markup');
    assert.equal(visibleTip(app), '<b>bold</b>');
    assert.equal(app.query('.bc-tip b'), null);
    await app.fire('.markup', new MouseEvent('mouseleave'));
    await hover(app, '.outside');
    assert.equal(visibleTip(app), null);
    assert.equal(document.querySelectorAll('.bc-tip').length, 1, 'no box was created outside the panel');
    await app.unmount();
});

// Panel 360x250 at (100, 50); a box of 200x40. Sizes are stubbed on the very elements the directive measures.
function stubGeometry(app, anchorRect) {
    const root = app.query('.panel');
    root.getBoundingClientRect = () => ({ left: 100, top: 50, right: 460, bottom: 300, width: 360, height: 250 });
    Object.defineProperty(root, 'clientWidth', { value: 360, configurable: true });
    Object.defineProperty(root, 'clientHeight', { value: 250, configurable: true });
    const box = document.createElement('div');
    Object.defineProperty(box, 'offsetWidth', { value: 200, configurable: true });
    Object.defineProperty(box, 'offsetHeight', { value: 40, configurable: true });
    root.appendChild(box);
    root.bcTipBox = box;
    app.query('.a').getBoundingClientRect = () => ({ ...anchorRect, right: anchorRect.left + 30, bottom: anchorRect.top + 20 });
    return box;
}

test('placement: below-left, shifted left at the right edge, flipped above at the bottom, clamped', async t => {
    const app = await mountTips(t);
    const cases = [
        { anchor: { left: 120, top: 70 }, left: '20px', top: '46px', what: 'below the control, left edges aligned' },
        { anchor: { left: 400, top: 70 }, left: '152px', top: '46px', what: 'shifted left to stay inside' },
        { anchor: { left: 104, top: 70 }, left: '8px', top: '46px', what: 'clamped off the left edge' },
        { anchor: { left: 120, top: 260 }, left: '20px', top: '164px', what: 'flipped above at the bottom' },
    ];
    for (const { anchor, left, top, what } of cases) {
        const box = stubGeometry(app, anchor);
        await hover(app, '.a');
        assert.deepEqual([box.style.left, box.style.top], [left, top], what);
        await app.fire('.a', new MouseEvent('mouseleave'));
        box.remove();
    }
    await app.unmount();
});
