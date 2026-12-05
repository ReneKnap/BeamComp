<template>
    <div v-if="state.active" class="bc-section">
        <div class="bc-section-title">{{ state.mouse ? 'Place with the mouse' : 'Place from the car' }}</div>
        <!-- With the free camera on, the row is the mouse's: Set start and Set finish arm the next click in the world,
             Place at crosshair places right away. The three keys still place at the car. -->
        <div v-if="state.mouse" class="bc-row bc-place-row">
            <button class="bc-mini" :class="{ 'bc-armed': state.armed === 'start' }"
                v-bc-tip="() => track.tip('armStart')" @click="track.arm('start')">Set start</button>
            <button class="bc-mini" v-bc-tip="() => track.tip('placeCrosshair')"
                @click="track.placeCrosshair()">Place at crosshair</button>
            <button v-if="state.kind === 'sprint'" class="bc-mini" :class="{ 'bc-armed': state.armed === 'finish' }"
                :disabled="!state.hasStart" v-bc-tip="() => track.tip('armFinish')"
                @click="track.arm('finish')">Set finish</button>
        </div>
        <div v-else class="bc-row bc-place-row">
            <button class="bc-mini" v-bc-tip="() => track.tip('placeStart')" @click="track.place('start')">Set start</button>
            <button class="bc-mini" :disabled="!state.hasStart" v-bc-tip="() => track.tip('placeCheckpoint')"
                @click="track.place('checkpoint')">Checkpoint here</button>
            <button v-if="state.kind === 'sprint'" class="bc-mini" :disabled="!state.hasStart"
                v-bc-tip="() => track.tip('placeFinish')" @click="track.place('finish')">Set finish</button>
        </div>
        <template v-if="state.mouse">
            <div class="bc-row bc-keys-row" v-bc-tip="() => track.tip('mouseKeys')">
                <div class="bc-keys">{{ mouseKeysText() }}</div>
            </div>
            <div class="bc-hint bc-mouse-hint">{{ mouseHint() }}</div>
        </template>
        <div v-else class="bc-row bc-keys-row" v-bc-tip="() => track.tip('keys')">
            <div class="bc-keys">{{ keysText() }}</div>
            <button class="bc-mini" v-bc-tip="() => track.tip('bindKeys')" @click="track.openKeys()">Keys…</button>
        </div>
        <KnobRow label="Width" tip="width" :value="state.width" :coarse="WIDTH_STEPS.coarse" :fine="WIDTH_STEPS.fine"
            @step="delta => track.setWidth(state.width + delta)" @set="value => track.setWidth(value)" />
        <div class="bc-row" v-bc-tip="() => track.tip('recording')">
            <div class="bc-line-status">{{ lineText() }}</div>
            <button v-if="state.recording" class="bc-mini" v-bc-tip="() => track.tip('stopRecording')"
                @click="track.stopRecording()">Stop</button>
        </div>
    </div>
</template>

<script setup>
// Placing: from the car (the three buttons, the keys that do the same while driving), or, with the free camera on,
// with the mouse (ADR-0070: Set start and Set finish arm the next click, Place at crosshair, the mode's fixed keys).
// Both share the width of the next gates and the driven line being recorded.
import { inject } from 'vue';
import { vBcTip } from '../BeamCompShared/tips.js';
import { TRACK_KEY, WIDTH_STEPS } from './track.js';
import { mouseKeysLine, TRACK_ACTIONS } from './keys.js';
import KnobRow from './KnobRow.vue';

const track = inject(TRACK_KEY);
const { state, keyLabels } = track;

// "Keys: start K, checkpoint L", or what to do when none is bound. A circuit has no finish key to name. Without
// BeamMP's keybinds GE registered none, and there is nothing to bind.
function keysText() {
    if (!state.value.keys) {
        return 'The keys are not available. Use the buttons.';
    }
    const bound = TRACK_ACTIONS
        .filter(({ what }) => keyLabels.value[what] && (what !== 'finish' || state.value.kind === 'sprint'))
        .map(({ what }) => `${what} ${keyLabels.value[what]}`);
    return bound.length ? `Keys: ${bound.join(', ')}` : 'No keys bound yet.';
}

// The mode's fixed keys, or, when the engine never read them, the one way that still works.
function mouseKeysText() {
    return state.value.mouseKeys ? mouseKeysLine() : 'The click and the keys are not available. Use Place at crosshair.';
}

function mouseHint() {
    if (state.value.armed === 'start') {
        return 'Click where the start goes.';
    }
    if (state.value.armed === 'finish') {
        return 'Click where the finish goes.';
    }
    return 'Click the ground to add a gate, a gate to select it, the line between two gates to insert one. Hold and '
        + 'move the mouse to turn and widen.';
}

function lineText() {
    if (state.value.recording) {
        return `Recording the driven line: ${state.value.linePoints} points`;
    }
    return state.value.hasLine ? `Driven line: ${state.value.linePoints} points` : 'No driven line yet.';
}
</script>

<style scoped>
/* The two status lines are divs, not spans: the panel's `.bc-row > span` label rule would cap them at the label
   column's width. */
.bc-place-row button { flex: 1 1 auto; }
.bc-place-row button.bc-armed { background: #a36a1f; color: #fff; }
.bc-keys, .bc-line-status { flex: 1 1 auto; font-size: 12px; color: #c8d0d8; }
</style>
