<template>
    <div ref="root" class="bc-dd bc-pick">
        <button type="button" class="bc-dd-head" @click="toggle">
            <TilePicture class="bc-pic" :src="chosenPicture" />
            <FitText>{{ label }}</FitText>
        </button>
        <TileGrid
            v-if="isOpen"
            ref="grid"
            class="bc-pick-box"
            :style="{ maxHeight }"
            :entries="options"
            :selected="selected"
            :typing-guard="typingGuard"
            @pick="value => emit('pick', value)"
        />
    </div>
</template>

<script setup>
// The panel's picker for a car or its configuration: SetupDropdown's open key and closed row, with the small picture of
// the choice in front of its name, opening as picture tiles (TileGrid.vue). The box is as wide as the row it hangs
// under, not as the head: the head has only the right part of a row, less in the AI lineup.
import { computed, inject, nextTick, ref } from 'vue';
import TileGrid from '../BeamCompShared/TileGrid.vue';
import TilePicture from '../BeamCompShared/TilePicture.vue';
import { usePanel } from './panel.js';
import { TYPING_GUARD_KEY } from './typing.js';
import FitText from './FitText.vue';

const MAX_HEIGHT = 560;
const ROOM_AROUND = 8;  // the gap to the row above the box and a rest below it

const props = defineProps({
    name: { type: String, required: true },
    label: { type: String, default: '' },
    options: { type: Array, required: true },
    selected: { type: String, default: '' },
});
const emit = defineEmits(['pick']);

const { panel } = usePanel();
const typingGuard = inject(TYPING_GUARD_KEY);
const root = ref(null);
const grid = ref(null);
const maxHeight = ref('');
const isOpen = computed(() => panel.ui.open === props.name);
const chosenPicture = computed(() => {
    const chosen = props.options.find(option => option.v === props.selected);
    return chosen && chosen.picture;
});

// The box gets the height the scrolled part of the panel has under this row, and that part is scrolled until the whole
// box shows. By hand, because scrollIntoView would also move the clipped boxes of the game's UI around the panel.
async function toggle() {
    const area = root.value.closest('.bc-setup-scroll');
    const room = area.clientHeight - root.value.parentNode.offsetHeight - ROOM_AROUND;
    maxHeight.value = room > 0 ? `${Math.min(room, MAX_HEIGHT)}px` : '';
    panel.toggle(props.name);
    if (!isOpen.value) {
        return;
    }
    await nextTick();
    const hidden = grid.value.$el.getBoundingClientRect().bottom - area.getBoundingClientRect().bottom;
    if (hidden > 0) {
        area.scrollTop += hidden + ROOM_AROUND / 2;
    }
}
</script>
