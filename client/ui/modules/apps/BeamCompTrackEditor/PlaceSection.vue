<template>
    <div v-if="state.active" class="bc-section">
        <div class="bc-section-title">{{ state.mouse ? 'Place with the mouse' : 'Place from the car' }}</div>
        <!-- Every new gate goes after the last: the first is the start, and on a sprint the newest is the finish
             (ADR-0069 amendment 2026-12-05). With the free camera on the row is the mouse's, else the car's. -->
        <template v-if="state.mouse">
            <div class="bc-row bc-place-row">
                <button class="bc-mini" v-bc-tip="() => track.tip('placeCrosshair')"
                    @click="track.placeCrosshair()">Place at crosshair</button>
            </div>
            <div class="bc-row bc-keys-row" v-bc-tip="() => track.tip('mouseKeys')">
                <div class="bc-keys">{{ mouseKeysText() }}</div>
            </div>
            <div class="bc-hint bc-mouse-hint">Click the ground to add a gate, a gate to select it, the line between two
                gates to insert one. Hold and move the mouse to turn and widen.</div>
        </template>
        <template v-else>
            <div class="bc-row bc-place-row">
                <button class="bc-mini" v-bc-tip="() => track.tip('placeGate')"
                    @click="track.place()">Place gate</button>
            </div>
            <div class="bc-row bc-keys-row" v-bc-tip="() => track.tip('placeKey')">
                <div class="bc-keys">{{ keyText() }}</div>
                <button class="bc-mini" v-bc-tip="() => track.tip('bindKeys')" @click="track.openKeys()">Keys…</button>
            </div>
        </template>
        <div class="bc-hint bc-order-hint">{{ orderText() }}</div>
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
// Placing: from the car (Place gate, and the key that does the same while driving), or, with the free camera on, with
// the mouse (ADR-0070: a click, Place at crosshair, the mode's fixed keys). Both put the next gate after the last, and
// share the width of the next gates and the driven line being recorded.
import { inject } from 'vue';
import { vBcTip } from '../BeamCompShared/tips.js';
import { TRACK_KEY, WIDTH_STEPS } from './track.js';
import { mouseKeysLine } from './keys.js';
import KnobRow from './KnobRow.vue';

const track = inject(TRACK_KEY);
const { state, keyLabels } = track;

// "Key: K", or what to do when it is not bound. Without BeamMP's keybinds GE registered none, and there is nothing to
// bind.
function keyText() {
    if (!state.value.keys) {
        return 'The key is not available. Use the button.';
    }
    const key = keyLabels.value.place;
    return key ? `Key: ${key}` : 'No key bound yet.';
}

// The mode's fixed keys, or, when the engine never read them, the one way that still works.
function mouseKeysText() {
    return state.value.mouseKeys ? mouseKeysLine() : 'The click and the keys are not available. Use Place at crosshair.';
}

// What the order makes of the gates, for the kind the track has now.
function orderText() {
    return state.value.kind === 'sprint' ? 'The first gate is the start, the last one the finish.'
        : 'The first gate is the start, and the laps finish on it.';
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
.bc-keys, .bc-line-status { flex: 1 1 auto; font-size: 12px; color: #c8d0d8; }
</style>
