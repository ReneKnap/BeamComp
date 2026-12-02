<template>
    <input ref="field" v-typing-guard :type="type" :min="min" :max="max" @input="onInput" @change="onInput">
</template>

<script setup>
// A field bound to a model the way the Angular panel's ng-model bound it, because the typing rules (ADR-0023
// amendment 2026-10-15) depend on exactly that and v-model does none of it:
//   * a number field's model is null when empty and undefined when the browser or the field's min / max refuses the
//     text (40 in the preview count stays "40" on screen while the model says "nothing to apply"); a text field's
//     model is its text trimmed;
//   * `changed` (ng-change) fires only when the MODEL changed, so 5 -> 5.0 or a second refused number is no change;
//   * the field's text is never rewritten while the admin types. It is written only when the bound model becomes a
//     value other than the last one this field knows, i.e. when code wrote it (Angular's ngModelWatch and $render).
// Everything else (placeholder, keydown, blur, data attributes) falls through to the <input>. The field also carries
// the panel's typing guard (typing.js), which keeps the game keys quiet while it has the focus.
import { inject, onMounted, ref, watch } from 'vue';
import { formatModel, parseNumberModel } from './knobs.js';
import { TYPING_GUARD_KEY } from './typing.js';

const props = defineProps({
    model: { type: [Number, String], default: undefined },
    type: { type: String, default: 'number' },
    min: { type: Number, default: undefined },
    max: { type: Number, default: undefined },
});
const emit = defineEmits(['update:model', 'changed']);
const vTypingGuard = inject(TYPING_GUARD_KEY);

const field = ref(null);
let lastModel = props.model;
let lastText = formatModel(props.model);

function render(value) {
    lastModel = value;
    const text = formatModel(value);
    if (text === lastText) {
        return;
    }
    lastText = text;
    field.value.value = text;
}

function parse(text) {
    if (props.type !== 'number') {
        return text;
    }
    const validity = field.value.validity || {};
    return parseNumberModel(text, { isBadInput: Boolean(validity.badInput || validity.typeMismatch),
        min: props.min, max: props.max });
}

function onInput() {
    const text = field.value.value.trim();
    // An unchanged text is no change, except an empty number field: a browser that refuses the text ("-") reports it
    // as empty, so an empty field has to be read again.
    if (text === lastText && (text !== '' || props.type !== 'number')) {
        return;
    }
    lastText = text;
    const model = parse(text);
    if (model === lastModel) {
        return;
    }
    lastModel = model;
    emit('update:model', model);
    emit('changed');
}

// The render half only: it writes the field when code changed the model, and has no side effect beyond that.
watch(() => props.model, value => {
    if (value !== lastModel) {
        render(value);
    }
});

onMounted(() => {
    field.value.value = lastText;
});
</script>
