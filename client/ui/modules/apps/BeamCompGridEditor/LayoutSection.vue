<template>
    <div v-if="state.active" class="bc-section">
        <div class="bc-section-title">Layout</div>
        <FlagRow v-for="knob in LAYOUT_FLAGS" :key="knob.key" :knob="knob" />
        <KnobRow v-for="knob in LAYOUT_KNOBS" :key="knob.key" :knob="knob" />
        <!-- The number is saved WITH the grid and has two jobs (ADR-0023 amendment 2026-08-02), so the label names
             both: it is the previewed field, and the size above which the race start warns the admin who started the
             race. It never feeds the layout. On the Drag variant it is the number of cars per heat, a number of its
             own (ADR-0067 amendment 2026-11-15), and the label says so. -->
        <div class="bc-row" v-bc-tip="() => editor.tip(isDrag ? 'previewCountDrag' : 'previewCount')">
            <span>{{ isDrag ? 'Cars per heat' : 'Preview / warn above' }}</span>
            <div class="bc-step">
                <button v-hold="hold(-1)">&#8722;</button>
                <ModelInput
                    v-model:model="edit.previewCount"
                    :min="PREVIEW_MIN"
                    :max="PREVIEW_MAX"
                    @changed="editor.previewTyped()"
                    @keydown="editor.typingKey('previewCount', $event)"
                    @blur="editor.commitTyped('previewCount', $event)"
                />
                <button v-hold="hold(1)">+</button>
            </div>
        </div>
    </div>
</template>

<script setup>
// The Layout section: the switches and knobs every admin uses, and the preview count.
import { computed, inject } from 'vue';
import { vBcTip } from '../BeamCompShared/tips.js';
import { EDITOR_KEY } from './editor.js';
import { vHold } from './hold.js';
import { boolKnobsOf, LAYOUT_KNOBS, PREVIEW_MAX, PREVIEW_MIN } from './knobs.js';
import FlagRow from './FlagRow.vue';
import KnobRow from './KnobRow.vue';
import ModelInput from './ModelInput.vue';

const LAYOUT_FLAGS = boolKnobsOf('layout');

const editor = inject(EDITOR_KEY);
const { state, edit } = editor;
const isDrag = computed(() => state.value.direction === 'drag');

function hold(delta) {
    return { step: () => editor.stepPreview(delta), end: editor.endHold };
}
</script>
