<template>
    <input ref="field" v-typing-guard type="number" :step="step" @change="commit" @keydown.enter="leave">
</template>

<script setup>
// A number field that applies on Enter and on leaving it. It shows the value GE pushed last and is rewritten after
// every push, but never while it has the focus: a push arriving while the admin types (the driven line is recorded
// twice a second) would otherwise throw the typed text away. Rewriting on every push, not only when the value moves,
// is what puts GE's answer back over a typed number GE clamped or refused. Every field carries the panel's typing
// guard (typing.js).
import { inject, onMounted, ref, watch } from 'vue';
import { formatNumber, TRACK_KEY } from './track.js';
import { TYPING_GUARD_KEY } from './typing.js';

const props = defineProps({
    value: { type: Number, default: undefined },
    step: { type: [Number, String], default: 'any' },
});
const emit = defineEmits(['commit']);
const vTypingGuard = inject(TYPING_GUARD_KEY);
const track = inject(TRACK_KEY);
const field = ref(null);

function render() {
    if (field.value && document.activeElement !== field.value) {
        field.value.value = formatNumber(props.value);
    }
}

// Enter applies by leaving the field: the change event that follows carries the value, once.
function leave(event) {
    event.target.blur();
}

function commit() {
    const text = field.value.value.trim();
    const number = Number(text);
    if (text === '' || !Number.isFinite(number)) {
        field.value.value = formatNumber(props.value);
        return;
    }
    emit('commit', number);
}

// The render half only: it writes the field after a push, never while the admin types, and sends nothing. Post flush,
// so the value it writes is the one this push brought.
watch([() => props.value, track.state], render, { flush: 'post' });
onMounted(render);
</script>
