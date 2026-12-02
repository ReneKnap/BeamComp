<template>
    <div class="bc-row bc-knob" v-bc-tip="knob.tip">
        <!-- A typed number applies on Enter, on blur, and after a short pause in typing (ADR-0023 amendment
             2026-10-15): `changed` starts the pause, keydown carries Enter, blur settles. -->
        <span>{{ knob.label }}</span>
        <div class="bc-step">
            <button class="bc-coarse" v-hold="hold(-1)">&#8722;1</button>
            <button v-if="!knob.integer" v-hold="hold(-0.05)">&#8722;</button>
            <ModelInput
                v-model:model="edit[knob.key]"
                :placeholder="knob.auto ? 'auto' : editor.knobHint(knob)"
                @changed="editor.knobTyped(knob)"
                @keydown="editor.typingKey(knob.key, $event)"
                @blur="editor.commitTyped(knob.key, $event)"
            />
            <button v-if="!knob.integer" v-hold="hold(0.05)">+</button>
            <button class="bc-coarse" v-hold="hold(1)">+1</button>
        </div>
    </div>
</template>

<script setup>
// One numeric knob of the Layout or Height section: coarse ±1, fine ±0.05 (continuous knobs only), the typed field.
// Its label and help come off its entry in knobs.js.
import { inject } from 'vue';
import { vBcTip } from '../BeamCompShared/tips.js';
import { EDITOR_KEY } from './editor.js';
import { vHold } from './hold.js';
import ModelInput from './ModelInput.vue';

const props = defineProps({
    knob: { type: Object, required: true },
});

const editor = inject(EDITOR_KEY);
const { edit } = editor;

function hold(delta) {
    return { step: () => editor.stepKnob(props.knob, delta), end: editor.endHold };
}
</script>
