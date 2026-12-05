<template>
    <div class="bc-row bc-knob" v-bc-tip="() => track.tip(tip)">
        <span>{{ label }}</span>
        <div class="bc-step">
            <button class="bc-coarse" @click="emit('step', -coarse)">&#8722;{{ coarse }}</button>
            <button @click="emit('step', -fine)">&#8722;</button>
            <NumberField :value="value" @commit="number => emit('set', number)" />
            <button @click="emit('step', fine)">+</button>
            <button class="bc-coarse" @click="emit('step', coarse)">+{{ coarse }}</button>
        </div>
    </div>
</template>

<script setup>
// One stepper row: a caption, a coarse and a fine step either way, and the typed number. The caption carries the name
// only, the unit is in the help (CLAUDE.md "Hover help"), and the column is capped like the grid editor's.
import { inject } from 'vue';
import { vBcTip } from '../BeamCompShared/tips.js';
import { TRACK_KEY } from './track.js';
import NumberField from './NumberField.vue';

defineProps({
    label: { type: String, required: true },
    tip: { type: String, required: true },
    value: { type: Number, default: undefined },
    coarse: { type: Number, required: true },
    fine: { type: Number, required: true },
});
const emit = defineEmits(['step', 'set']);
const track = inject(TRACK_KEY);
</script>
