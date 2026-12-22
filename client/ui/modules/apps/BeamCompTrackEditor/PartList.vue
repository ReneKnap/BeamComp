<template>
    <div class="bc-section">
        <div class="bc-section-title">All parts</div>
        <div v-if="!isListHere()" class="bc-hint">Reading the parts of this map.</div>
        <template v-else>
            <label class="bc-row" v-bc-tip="() => track.tip('partSearch')">
                <span>Search</span>
                <input v-model="partForm.search" v-typing-guard type="text" placeholder="barrier">
            </label>
            <div class="bc-part-list">
                <template v-if="isSearching()">
                    <div v-if="!found.length" class="bc-hint">No part has this in its name or folder.</div>
                    <PartRows :files="found" />
                </template>
                <template v-for="category in partList.categories" v-else :key="category.name">
                    <button type="button" class="bc-part-category" :class="{ open: category.name === partForm.category }"
                        v-bc-tip="() => track.tip('partCategory')" @click="track.openPartCategory(category.name)">
                        <span>{{ category.name }}</span><span>{{ category.files.length }}</span>
                    </button>
                    <PartRows v-if="category.name === partForm.category" :files="category.files" />
                </template>
            </div>
        </template>
    </div>
</template>

<script setup>
// Every shape GE offers on this map: by category, one open at a time, or by search over all of them.
import { computed, inject } from 'vue';
import { vBcTip } from '../BeamCompShared/tips.js';
import { searchFiles } from './parts.js';
import { TRACK_KEY } from './track.js';
import { TYPING_GUARD_KEY } from './typing.js';
import PartRows from './PartRows.vue';

const track = inject(TRACK_KEY);
const vTypingGuard = inject(TYPING_GUARD_KEY);
const { state, partList, partForm } = track;

const found = computed(() => (isSearching() ? searchFiles(partList.value.categories, partForm.search) : []));

function isSearching() {
    return partForm.search.trim() !== '';
}

function isListHere() {
    return partList.value.map !== null && partList.value.map === state.value.parts.map;
}
</script>

<style scoped>
.bc-part-list { max-height: 280px; overflow-y: auto; background: #1a1d22; border-radius: 3px; padding: 2px; }
.bc-part-category { display: flex; justify-content: space-between; gap: 8px; width: 100%; box-sizing: border-box;
  margin: 1px 0; padding: 4px 6px; border: none; border-radius: 3px; background: #2a2e35; color: #cdd;
  font-weight: 700; text-align: left; cursor: pointer; }
.bc-part-category:hover { background: #355; }
.bc-part-category.open { color: #8fd3ff; }
</style>
