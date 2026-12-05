<template>
    <div class="bc-section">
        <div class="bc-section-title">Track</div>
        <!-- No session: the way in, a new track (its name and kind) or one from the saved list below. -->
        <template v-if="!state.active">
            <label class="bc-row" v-bc-tip="() => track.tip('newName')">
                <span>Name</span>
                <input v-model="form.newName" v-typing-guard type="text" placeholder="no spaces">
            </label>
            <div class="bc-row" v-bc-tip="() => track.tip('newKind')">
                <span>Kind</span>
                <div class="bc-seg">
                    <button :class="{ on: form.newKind === 'circuit' }" @click="form.newKind = 'circuit'">Circuit</button>
                    <button :class="{ on: form.newKind === 'sprint' }" @click="form.newKind = 'sprint'">Sprint</button>
                </div>
            </div>
            <div class="bc-row bc-actions-row">
                <button class="bc-mini" v-bc-tip="() => track.tip('newTrack')" @click="track.newTrack()">New track</button>
            </div>
            <div class="bc-hint">Name the track and pick its kind, then place its gates: the first is the start, and on
                a sprint the last is the finish.</div>
        </template>
        <!-- A session: the track's own settings, each applied as it is changed. Its name is the Save section's. -->
        <template v-else>
            <div class="bc-row" v-bc-tip="() => track.tip('kind')">
                <span>Kind</span>
                <div class="bc-seg">
                    <button :class="{ on: state.kind === 'circuit' }" @click="track.setMeta('kind', 'circuit')">Circuit</button>
                    <button :class="{ on: state.kind === 'sprint' }" @click="track.setMeta('kind', 'sprint')">Sprint</button>
                </div>
            </div>
            <label v-if="state.kind === 'circuit'" class="bc-row" v-bc-tip="() => track.tip('laps')">
                <span>Laps</span>
                <NumberField :value="state.laps" step="1" @commit="value => track.setMeta('laps', value)" />
            </label>
            <div class="bc-row" v-bc-tip="() => track.tip('aiRoute')">
                <span>AI route</span>
                <div class="bc-seg">
                    <button :class="{ on: state.aiRoute === 'road' }" @click="track.setMeta('aiRoute', 'road')">Road network</button>
                    <button :class="{ on: state.aiRoute === 'line' }" :disabled="!state.hasLine && state.aiRoute !== 'line'"
                        @click="track.setMeta('aiRoute', 'line')">Driven line</button>
                </div>
            </div>
            <!-- GE's verdict on the AI route as the course stands (ADR-0069 amendment 2026-12-05): which stretches the
                 AI drive straight because no road reaches there. -->
            <div v-if="state.aiVerdict" class="bc-hint bc-ai-verdict">{{ state.aiVerdict }}</div>
            <div class="bc-row bc-actions-row">
                <button class="bc-mini" :class="{ 'bc-danger': armedNew }" v-bc-tip="() => track.tip('startOver')"
                    @click="track.startOver()">{{ armedNew ? 'Unsaved changes. New track anyway?' : 'New track' }}</button>
            </div>
        </template>
    </div>
</template>

<script setup>
// The track: a new one's name and kind, or the open one's settings (kind, default laps, default AI route) and the way
// to a new one. "Driven line" is offered as the default only once a line is recorded.
import { inject } from 'vue';
import { vBcTip } from '../BeamCompShared/tips.js';
import { TRACK_KEY } from './track.js';
import { TYPING_GUARD_KEY } from './typing.js';
import NumberField from './NumberField.vue';

const track = inject(TRACK_KEY);
const vTypingGuard = inject(TYPING_GUARD_KEY);
const { state, form, armedNew } = track;
</script>
