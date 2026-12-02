<template>
    <div class="bc-row bc-knob" v-bc-tip="knob.tip">
        <span>{{ knob.label }}</span>
        <div class="bc-seg">
            <button :class="{ on: !isOn }" @click="editor.setFlag(knob, false)">Off</button>
            <button :class="{ on: isOn }" @click="editor.setFlag(knob, true)">On</button>
        </div>
    </div>
</template>

<script setup>
// One switch of the Layout or Height section, Off / On. The highlight is GE's echo, never local state.
import { computed, inject } from 'vue';
import { vBcTip } from '../BeamCompShared/tips.js';
import { EDITOR_KEY } from './editor.js';

const props = defineProps({
    knob: { type: Object, required: true },
});

const editor = inject(EDITOR_KEY);
const isOn = computed(() => Boolean((editor.state.value.knobs || {})[props.knob.key]));
</script>
