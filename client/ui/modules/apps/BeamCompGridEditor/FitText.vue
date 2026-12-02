<template>
    <span ref="clip" class="bc-fit-clip"><span ref="label" class="bc-fit-text">{{ text }}</span></span>
</template>

<script setup>
// A long dropdown label (bcGridFit of the Angular panel): shrink to fit, then a calm marquee. The clip is a block
// that fills the cell's content box (so it stops before the head's chevron padding) and hides overflow; the
// inline-block text is measured, and when it is wider than its cell the font first shrinks toward a floor so "only a
// little too long" names fit whole, and only if it STILL overflows a slow left/right marquee runs. Measured after
// the first paint and again whenever the text changes, so an idle dropdown costs nothing.
//
// Put it on the NAME, never on a row: anything else inside the clip would shrink and scroll along with the name.
import { onBeforeUnmount, onMounted, onUpdated, ref } from 'vue';

defineProps({
    text: { type: String, default: '' },
});

const FLOOR_PX = 10.5;   // shrink floor (from the 13px base, ~19% smaller); past this we scroll instead
const SPEED = 32;        // marquee pace, px/s, calm; the duration scales with the hidden distance
const MIN_DUR = 3;       // s, keep a short overflow from scrolling twitchy-fast
const END_GAP = 6;       // px of trailing room so the last glyph is not flush at the scrolled end

const clip = ref(null);
const label = ref(null);
let pending = null;

function measure() {
    const name = label.value;
    const cell = clip.value;
    if (!name || !cell) {
        return;
    }
    // Reset to the natural size so every re-measure starts from a clean slate.
    name.classList.remove('bc-fit-scroll');
    name.style.fontSize = '';
    name.style.letterSpacing = '';
    name.style.removeProperty('--bc-fit-shift');
    name.style.removeProperty('--bc-fit-dur');
    const avail = cell.clientWidth;
    if (!avail) {
        return;   // not laid out yet
    }
    let full = name.scrollWidth;
    if (full <= avail + 1) {
        return;   // fits as-is
    }
    // Shrink stage: scale the font toward fitting, clamped to the floor, with a hair of tracking.
    const base = parseFloat(window.getComputedStyle(name).fontSize) || 13;
    const target = Math.max(FLOOR_PX, base * avail / full);
    if (target < base - 0.1) {
        name.style.fontSize = `${target.toFixed(2)}px`;
        name.style.letterSpacing = '-0.2px';
        full = name.scrollWidth;
    }
    // Marquee stage: still wider than the cell after the floor, so scroll it.
    if (full > avail + 1) {
        const shift = Math.round(full - avail + END_GAP);
        name.style.setProperty('--bc-fit-shift', `-${shift}px`);
        name.style.setProperty('--bc-fit-dur', `${Math.max(MIN_DUR, shift / SPEED).toFixed(2)}s`);
        name.classList.add('bc-fit-scroll');
    }
}

// One measurement per frame at most: a burst of changes measures once.
function schedule() {
    if (pending !== null) {
        return;
    }
    pending = window.requestAnimationFrame(() => {
        pending = null;
        measure();
    });
}

onMounted(schedule);
onUpdated(schedule);
onBeforeUnmount(() => {
    if (pending !== null) {
        window.cancelAnimationFrame(pending);
    }
});
</script>

<style scoped>
/* The marquee animates `left`, a paint property on a relatively positioned box, and deliberately NOT `transform`.
   A never-ending transform animation, or a will-change transform hint, hands the label its own compositing layer;
   that layer is rastered once, loses subpixel antialiasing and is from then on only re-composited, so the text
   renders blurry even in the 0-12% / 88-100% hold phases where it stands still. `left` keeps the marquee on the main
   thread, so every frame and every standstill is re-rastered crisply. Do not reintroduce transform or will-change. */
.bc-fit-clip { display: block; width: 100%; overflow: hidden; }
.bc-fit-text { position: relative; display: inline-block; white-space: nowrap;
  vertical-align: bottom; }
.bc-fit-text.bc-fit-scroll {
  animation: bc-fit-marquee var(--bc-fit-dur, 6s) ease-in-out infinite alternate; }
@keyframes bc-fit-marquee {
  0%, 12% { left: 0; }
  88%, 100% { left: var(--bc-fit-shift, 0px); }
}
</style>
