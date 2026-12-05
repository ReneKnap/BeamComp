<template>
    <div v-if="state.active" class="bc-section">
        <div class="bc-section-title">Save</div>
        <!-- What still stands between the course and a save, in GE's words. Save stays disabled while there is one. -->
        <div v-for="(problem, index) in state.problems" :key="index" class="bc-problem">{{ problem }}</div>
        <label class="bc-row" v-bc-tip="() => track.tip('saveName')">
            <span>Name</span>
            <input v-model="form.saveName" v-typing-guard type="text" placeholder="no spaces" @input="track.checkName()"
                @keydown.enter="track.save()">
        </label>
        <!-- GE's rule for the name in the field, under it, once GE has judged exactly this text. -->
        <div v-if="track.nameProblem()" class="bc-problem bc-name-problem">{{ track.nameProblem() }}</div>
        <div class="bc-row bc-save-actions">
            <button class="bc-mini" :class="{ 'bc-armed': armedSave }" :disabled="!track.canSave()"
                v-bc-tip="() => track.tip('save')" @click="track.save()">{{ track.saveLabel() }}</button>
            <button class="bc-mini" :disabled="!track.canGoToGrid()" v-bc-tip="() => track.tip('toGrid')"
                @click="track.toGrid()">Build grid…</button>
        </div>
        <div v-if="resultText()" class="bc-result" :class="{ bad: !state.result.ok }">{{ resultText() }}</div>
        <div v-else-if="state.dirty && state.savedName" class="bc-hint">Changes since the last save.</div>
    </div>
</template>

<script setup>
// Saving: the name, the save (asking twice over a stored name), the jump into the grid editor on the saved track, and
// the server's answer to the last save.
import { inject } from 'vue';
import { vBcTip } from '../BeamCompShared/tips.js';
import { TRACK_KEY } from './track.js';
import { TYPING_GUARD_KEY } from './typing.js';

const track = inject(TRACK_KEY);
const vTypingGuard = inject(TYPING_GUARD_KEY);
const { state, form, armedSave } = track;

// The answer to the last save while it still describes the session: a refusal stays, a success until the next edit.
function resultText() {
    const result = state.value.result;
    if (!result || result.op !== 'save') {
        return '';
    }
    if (!result.ok) {
        return `Not saved: ${result.reason || 'the server refused it'}.`;
    }
    return state.value.dirty ? '' : `Saved as '${result.name}'.`;
}
</script>

<style scoped>
.bc-save-actions button { flex: 1 1 auto; }
.bc-armed { background: #a36a1f; color: #fff; }
.bc-problem { font-size: 12px; color: #e8c07a; margin: 2px 0; }
.bc-result { font-size: 12px; color: #8fd38f; margin: 4px 0 2px; }
.bc-result.bad { color: #e0a0a0; }
</style>
