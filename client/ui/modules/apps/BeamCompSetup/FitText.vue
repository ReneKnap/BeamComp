<template>
    <span ref="clip" class="bc-fit-clip"><span ref="text" class="bc-fit-text"><slot /></span></span>
</template>

<script setup>
// A long dropdown label: first shrunk toward a floor so a name that is only a little too long fits whole, then, only if
// it still overflows, a calm left and right marquee (the Angular panel's bcSetupFit). The wrapper is rendered here
// rather than moved around the label afterwards: the label is a text node Vue owns and patches.
//
// .bc-fit-clip fills the cell's content box (so it stops before a head's chevron padding) and hides the overflow; the
// inline-block .bc-fit-text is what is measured, shrunk and moved. Measures after paint and again whenever the label
// changes, so an idle dropdown costs nothing. Without layout (jsdom, a cell not laid out yet) it does nothing.
import { onBeforeUnmount, onMounted, ref } from 'vue';

const FLOOR_PX = 10.5;  // shrink floor (from the 13px base); past this the label scrolls instead
const SPEED = 32;       // marquee pace, px/s; the duration scales with the hidden distance
const MIN_DUR = 3;      // s, so a short overflow does not scroll twitchy-fast
const END_GAP = 6;      // px of trailing room so the last glyph is not flush at the scrolled end

const clip = ref(null);
const text = ref(null);
let pending = null;
let observer = null;

function measure() {
    const label = text.value;
    if (!label) {
        return;
    }
    label.classList.remove('bc-fit-scroll');
    label.style.fontSize = '';
    label.style.letterSpacing = '';
    label.style.removeProperty('--bc-fit-shift');
    label.style.removeProperty('--bc-fit-dur');
    const available = clip.value.clientWidth;
    if (!available) {
        return;
    }
    let full = label.scrollWidth;
    if (full <= available + 1) {
        return;
    }
    const base = parseFloat(window.getComputedStyle(label).fontSize) || 13;
    const target = Math.max(FLOOR_PX, base * available / full);
    if (target < base - 0.1) {
        label.style.fontSize = `${target.toFixed(2)}px`;
        label.style.letterSpacing = '-0.2px';
        full = label.scrollWidth;
    }
    if (full > available + 1) {
        const shift = Math.round(full - available + END_GAP);
        label.style.setProperty('--bc-fit-shift', `-${shift}px`);
        label.style.setProperty('--bc-fit-dur', `${Math.max(MIN_DUR, shift / SPEED).toFixed(2)}s`);
        label.classList.add('bc-fit-scroll');
    }
}

// One measure per frame, however many label changes arrive in it.
function schedule() {
    if (pending !== null) {
        return;
    }
    pending = window.requestAnimationFrame(() => {
        pending = null;
        measure();
    });
}

onMounted(() => {
    observer = new window.MutationObserver(schedule);
    observer.observe(text.value, { childList: true, characterData: true, subtree: true });
    schedule();
});

onBeforeUnmount(() => {
    observer.disconnect();
    if (pending !== null) {
        window.cancelAnimationFrame(pending);
    }
});
</script>
