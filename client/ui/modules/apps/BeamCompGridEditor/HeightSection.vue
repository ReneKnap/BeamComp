<template>
    <div v-if="state.active" class="bc-section">
        <!-- Height (reveal-on-demand, ADR-0023 amendment 2026-09-01): collapsed, the section is its title plus one
             button. The four controls only matter where the ground is awkward, so they stay out of the way of the
             layout knobs every admin uses. v-show, not v-if: the fields keep their focus and cursor across a collapse. -->
        <div class="bc-section-title">Height</div>
        <div class="bc-row bc-grid-actions">
            <button class="bc-mini" v-bc-tip="() => editor.tip('heightOptions')" @click="isOpen = !isOpen">
                {{ isOpen ? 'Hide height options' : 'Height options' }}</button>
        </div>
        <div v-show="isOpen">
            <div class="bc-hint">Every car is dropped onto the ground starting from the height the car in
                front of it landed on. These four settings change that drop, for this part only.</div>
            <KnobRow v-for="knob in HEIGHT_KNOBS" :key="knob.key" :knob="knob" />
            <FlagRow v-for="knob in HEIGHT_FLAGS" :key="knob.key" :knob="knob" />
        </div>
    </div>
</template>

<script setup>
// The Height section. Whether it is revealed is this section's own state: never sent to GE, never in a saved grid
// (the grid file describes the grid, not the editor), and it outlives a session that ends and starts again, because
// this component stays mounted and only its content goes with the session.
import { inject, ref } from 'vue';
import { vBcTip } from '../BeamCompShared/tips.js';
import { EDITOR_KEY } from './editor.js';
import { boolKnobsOf, HEIGHT_KNOBS } from './knobs.js';
import FlagRow from './FlagRow.vue';
import KnobRow from './KnobRow.vue';

const HEIGHT_FLAGS = boolKnobsOf('height');

const editor = inject(EDITOR_KEY);
const { state } = editor;
const isOpen = ref(false);
</script>
