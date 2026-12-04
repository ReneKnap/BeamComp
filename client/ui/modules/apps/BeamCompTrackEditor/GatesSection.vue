<template>
    <div v-if="state.active" class="bc-section">
        <div class="bc-section-title">Gates</div>
        <div v-if="!state.course.length" class="bc-hint">No gate yet. Drive to the start line and set the start.</div>
        <div v-else class="bc-gate-list">
            <button
                v-for="(entry, index) in state.course"
                :key="index"
                type="button"
                class="bc-gate"
                :class="{ sel: state.selected === index + 1 }"
                v-bc-tip="() => track.tip('gate')"
                @click="track.selectGate(index + 1)"
            >{{ entry.label }}</button>
        </div>
        <template v-if="state.knobs">
            <div class="bc-row bc-gate-nav">
                <button class="bc-mini" v-bc-tip="() => track.tip('prevGate')" @click="track.stepGate(-1)">&#9664;</button>
                <div class="bc-gate-name">{{ selectedLabel() }}</div>
                <button class="bc-mini" v-bc-tip="() => track.tip('nextGate')" @click="track.stepGate(1)">&#9654;</button>
            </div>
            <KnobRow
                v-for="knob in KNOBS"
                :key="knob.key"
                :label="knob.label"
                :tip="knob.tip"
                :value="state.knobs[knob.key]"
                :coarse="knob.coarse"
                :fine="knob.fine"
                @step="delta => track.stepKnob(knob.key, delta)"
                @set="value => track.setKnob(knob.key, value)"
            />
            <div class="bc-row bc-gate-actions">
                <button class="bc-mini" v-bc-tip="() => track.tip('insertGate')" @click="track.insertGate()">Add after</button>
                <button class="bc-mini bc-danger" :disabled="selectedKind() === 'start'" v-bc-tip="() => track.tip('deleteGate')"
                    @click="track.deleteGate()">Delete</button>
            </div>
        </template>
        <div v-else-if="state.course.length" class="bc-hint">Click a gate to tune it.</div>
    </div>
</template>

<script setup>
// The gates in race order (start, CP 1 .. CP n, a sprint's finish): one selected at a time, tuned with five knobs,
// deleted, or followed by a new one. GE draws the selected gate highlighted in the world.
import { inject } from 'vue';
import { vBcTip } from '../BeamCompShared/tips.js';
import { KNOBS, TRACK_KEY } from './track.js';
import KnobRow from './KnobRow.vue';

const track = inject(TRACK_KEY);
const { state } = track;

function selectedEntry() {
    const position = state.value.selected;
    return Number.isInteger(position) ? state.value.course[position - 1] : null;
}

function selectedLabel() {
    const entry = selectedEntry();
    return entry ? entry.label : '';
}

function selectedKind() {
    const entry = selectedEntry();
    return entry ? entry.kind : '';
}
</script>

<style scoped>
.bc-gate-list { display: flex; flex-wrap: wrap; gap: 4px; margin: 4px 0 6px; }
.bc-gate { background: #2a2e35; color: #cdd; border: 1px solid rgba(255,255,255,0.18); border-radius: 3px;
  padding: 2px 8px; font-size: 12px; cursor: pointer; }
.bc-gate:hover { background: #2e7d32; color: #fff; }
.bc-gate.sel { background: #1565c0; color: #fff; border-color: #1565c0; }
.bc-gate-nav .bc-gate-name { flex: 1 1 auto; text-align: center; font-weight: 700; }
.bc-gate-actions button { flex: 1 1 auto; }
</style>
