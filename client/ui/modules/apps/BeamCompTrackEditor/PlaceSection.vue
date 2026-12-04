<template>
    <div v-if="state.active" class="bc-section">
        <div class="bc-section-title">Place from the car</div>
        <div class="bc-row bc-place-row">
            <button class="bc-mini" v-bc-tip="() => track.tip('placeStart')" @click="track.place('start')">Set start</button>
            <button class="bc-mini" :disabled="!state.hasStart" v-bc-tip="() => track.tip('placeCheckpoint')"
                @click="track.place('checkpoint')">Checkpoint here</button>
            <button v-if="state.kind === 'sprint'" class="bc-mini" :disabled="!state.hasStart"
                v-bc-tip="() => track.tip('placeFinish')" @click="track.place('finish')">Set finish</button>
        </div>
        <div class="bc-row bc-keys-row" v-bc-tip="() => track.tip('keys')">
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
// Placing from the car: the three buttons, the keys that do the same while driving, the width of the next gates and
// the driven line being recorded.
import { inject } from 'vue';
import { vBcTip } from '../BeamCompShared/tips.js';
import { TRACK_KEY, WIDTH_STEPS } from './track.js';
import { TRACK_ACTIONS } from './keys.js';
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
