<template>
    <!-- The whole row hides on an empty lineup: that state lasts a round trip at most, and a lone label reads broken.
         The display says "AI lineup" while the data keeps aiRoster: that name is in saved presets, the session blob
         and the overrides.ai.roster wire contract (ADR-0047). -->
    <div v-if="hasLineup" class="bc-row">
        <span v-bc-tip="() => panel.tip('rosterToggle')">AI lineup</span>
        <span class="bc-roster-actions">
            <button v-bc-tip="() => panel.tip('rosterToggle')" type="button" class="bc-refresh" @click="emit('toggle')">{{ isOpen ? 'Hide' : 'Edit…' }}</button>
        </span>
    </div>
    <!-- Said here, outside the editor, so a collapsed lineup cannot hide that the restrictions swap AI cars. -->
    <div v-if="hasLineup && limit.note()" class="bc-warn">{{ limit.note() }}</div>
    <div v-if="isOpen && hasLineup">
        <!-- Roll all: fresh names, cars and colors, and with the names the spawn and grid slots. -->
        <div class="bc-row">
            <span v-bc-tip="() => panel.tip('rollAll')">All AI</span>
            <span class="bc-roster-actions">
                <button v-bc-tip="() => panel.tip('rollAll')" type="button" class="bc-refresh" @click="panel.roster.rollAllRoster()">Roll all</button>
            </span>
        </div>
        <!-- In SLOT order (ADR-0047 amendment 2026-11-11), so "#1" is the top row and a renamed driver stays put. -->
        <AiLineupEntry v-for="(entry, index) in form.aiRoster" :key="index" :entry="entry" :limit="limit" />
    </div>
</template>

<script setup>
// The AI lineup row and, while it is open, the editor of every driver.
import { computed } from 'vue';
import { vBcTip } from '../BeamCompShared/tips.js';
import { usePanel } from './panel.js';
import AiLineupEntry from './AiLineupEntry.vue';

defineProps({
    isOpen: Boolean,
    limit: { type: Object, required: true },
});
const emit = defineEmits(['toggle']);

const { panel, form } = usePanel();
const hasLineup = computed(() => !!(form.value.aiRoster && form.value.aiRoster.length));
</script>
