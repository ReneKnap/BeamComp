<template>
    <input ref="input" v-typing-guard type="number" :min="min" :max="max" @input="readView" @change="readView">
</template>

<script setup>
// A number field with the model semantics the Angular panel had (AngularJS 1.5.8 input[type=number] with ng-model and
// ng-change, read from the game's ui/lib/ext/angular/angular.js). The values it writes reach the session blob, the
// presets and the race request, and the AI count's live rules are written against them (ADR-0047), so they are kept
// exactly:
//   * a cleared field writes null; an unreadable or out-of-range number (min/max) writes undefined, which drops the key
//     from a saved form; a readable one writes the number;
//   * `change` (Angular's ng-change) fires only when the user's input really changed the model, never on a model
//     write from outside, so a restore cannot set off a live field;
//   * the box is rendered only when the model changes from outside, never while the user is typing, so an invalid
//     number stays on screen instead of being wiped.
// The field also carries the panel's typing guard (typing.js), which keeps the game keys quiet while it has the focus.
import { inject, onMounted, ref, watch } from 'vue';
import { TYPING_GUARD_KEY } from './typing.js';

const vTypingGuard = inject(TYPING_GUARD_KEY);

const props = defineProps({
    modelValue: { type: null, default: undefined },
    min: { type: String, default: undefined },
    max: { type: String, default: undefined },
});
const emit = defineEmits(['update:modelValue', 'change']);

// Angular's NUMBER_REGEXP.
const NUMBER_PATTERN = /^\s*(\-|\+)?(\d+|(\d*(\.\d*)))([eE][+-]?\d+)?\s*$/;

const input = ref(null);
// The ngModelController's $viewValue, $$lastCommittedViewValue and $modelValue. NaN means "not initialised yet".
let viewValue = NaN;
let committedView;
let modelValue = NaN;

function isEmpty(value) {
    return value === undefined || value === '' || value === null || value !== value;
}

// A bound from the min/max attribute, or undefined when there is none or it is not a number.
function boundOf(attribute) {
    const bound = attribute === undefined ? undefined : parseFloat(attribute);
    return typeof bound === 'number' && !isNaN(bound) ? bound : undefined;
}

// The parser chain: the browser's own verdict (a half-typed "1e" reads as '' with badInput), then the number parser.
// undefined means unreadable.
function parse(view) {
    const validity = input.value && input.value.validity;
    if (validity && (validity.badInput || validity.typeMismatch)) {
        return undefined;
    }
    if (isEmpty(view)) {
        return null;
    }
    return NUMBER_PATTERN.test(view) ? parseFloat(view) : undefined;
}

function isInBounds(value) {
    const min = boundOf(props.min);
    const max = boundOf(props.max);
    return isEmpty(value) || ((min === undefined || value >= min) && (max === undefined || value <= max));
}

// $commitViewValue + $$parseAndValidate: a cleared field is re-committed every time (it has native validators, so a
// bad input that also reads as '' is re-checked), anything else only when it differs from the last commit.
function commit() {
    const view = viewValue;
    if (committedView === view && view !== '') {
        return;
    }
    committedView = view;
    const parsed = parse(view);
    const next = parsed !== undefined && isInBounds(parsed) ? parsed : undefined;
    if (next === modelValue) {
        return;
    }
    modelValue = next;
    emit('update:modelValue', next);
    emit('change');
}

// The input listener: the trimmed text, committed when it differs from the view value (or is empty).
function readView() {
    const value = input.value.value.trim();
    if (viewValue !== value || value === '') {
        viewValue = value;
        commit();
    }
}

// ngModelWatch: a model change from outside is formatted and rendered; the model's own echo is not. A value Angular
// could not format (a non-number from a hand-edited blob) is taken over but not rendered, as Angular left the box.
function renderModel(value) {
    if (value === modelValue || (modelValue !== modelValue && value !== value)) {
        return;
    }
    modelValue = value;
    if (!isEmpty(value) && typeof value !== 'number') {
        return;
    }
    const view = isEmpty(value) ? value : value.toString();
    if (viewValue !== view) {
        viewValue = view;
        committedView = view;
        input.value.value = isEmpty(view) ? '' : view;
    }
}

onMounted(() => renderModel(props.modelValue));
watch(() => props.modelValue, renderModel);
</script>
