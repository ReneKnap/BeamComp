<template>
    <div class="bc-dd">
        <button v-if="headTip" v-bc-tip="headTip" type="button" class="bc-dd-head" @click="toggle"><FitText>{{ label }}</FitText></button>
        <button v-else type="button" class="bc-dd-head" @click="toggle"><FitText>{{ label }}</FitText></button>
        <div v-if="isOpen" class="bc-dd-list">
            <div
                v-for="(option, index) in options"
                :key="index"
                class="bc-dd-opt"
                :class="{ sel: option.v === selected, 'bc-dd-off': option.disabled === true }"
                @click="option.disabled === true || emit('pick', option.v)"
            >
                <template v-if="hasDetails">
                    <div><FitText>{{ option.label }}</FitText></div>
                    <div v-if="option.detail" class="bc-race-facts">{{ option.detail }}</div>
                </template>
                <FitText v-else>{{ option.label }}</FitText>
            </div>
        </div>
    </div>
</template>

<script setup>
// The panel's dropdown: a button and a list (native <select> does not open in BeamNG's CEF overlay). One list is open
// at a time, under the panel's open key; a click outside every .bc-dd of the panel closes it (panel.js).
//
// Not the game's BngDropdown (no per-option detail line, no marquee, UI sounds) nor BngDropdownContainer (its list is
// a popover teleported out of the panel, as wide as its content, with its own focus trap): ADR-0068 §7 and its
// amendment for the setup panel. `hasDetails` is the race list, whose options carry GE's gray facts line under the
// name; the fit sits on the name only, so the facts line never shrinks or scrolls with it. An option marked `disabled`
// is shown grey and cannot be picked (the AI route's driven line on a track without one, ADR-0069).
//
// A car or its configuration is picked with PicturePicker.vue instead, which opens as picture tiles.
import { computed } from 'vue';
import { vBcTip } from '../BeamCompShared/tips.js';
import { usePanel } from './panel.js';
import FitText from './FitText.vue';

const props = defineProps({
    name: { type: String, required: true },
    label: { type: [String, Number], default: '' },
    options: { type: Array, default: () => [] },
    selected: { type: null, default: undefined },
    hasDetails: Boolean,
    headTip: { type: Function, default: null },
});
const emit = defineEmits(['pick', 'opened']);

const { panel } = usePanel();
const isOpen = computed(() => panel.ui.open === props.name);

function toggle() {
    panel.toggle(props.name);
    if (isOpen.value) {
        emit('opened');
    }
}
</script>
