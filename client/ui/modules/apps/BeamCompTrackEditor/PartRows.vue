<template>
    <button v-for="file in shown" :key="file" type="button" class="bc-part"
        :class="{ sel: file === state.parts.file }" v-bc-tip="() => track.tip('part')"
        @click="track.choosePart(file)">{{ shapeName(file) }}</button>
    <button v-if="files.length > shown.length" type="button" class="bc-part bc-more" v-bc-tip="() => track.tip('moreParts')"
        @click="limit += PAGE_SIZE">Show more ({{ files.length - shown.length }} left)</button>
</template>

<script setup>
// The rows of one category or one search, PAGE_SIZE at first and as many more with each press.
import { computed, inject, ref, watch } from 'vue';
import { vBcTip } from '../BeamCompShared/tips.js';
import { PAGE_SIZE, shapeName } from './parts.js';
import { TRACK_KEY } from './track.js';

const props = defineProps({
    files: { type: Array, required: true },
});
const track = inject(TRACK_KEY);
const { state } = track;
const limit = ref(PAGE_SIZE);
const shown = computed(() => props.files.slice(0, limit.value));

// Another search starts at the top again.
watch(() => props.files, () => {
    limit.value = PAGE_SIZE;
});
</script>

<style scoped>
.bc-part { display: block; width: 100%; box-sizing: border-box; padding: 2px 6px 2px 14px; border: none;
  border-radius: 3px; background: none; color: #cdd; font-size: 12px; text-align: left; cursor: pointer;
  overflow-wrap: anywhere; }
.bc-part:hover { background: #2e7d32; color: #fff; }
.bc-part.sel { background: #1565c0; color: #fff; }
.bc-more { color: #8fd3ff; }
</style>
