<template>
    <!-- Qualifying results (ADR-0041): the classification that sets the race grid, shown during the pause before the
         race countdown. Pole = fastest; an unclassified driver shows his checkpoint progress. Minimized, a small
         bar restores the card, so the results are never fully lost. -->
    <button
        v-if="hud.quali && isMinimized && !hud.qualiSettleActive"
        type="button"
        class="bc-quali-restore"
        @click="isMinimized = false"
    >Qualifying Results &#9650;</button>
    <div v-if="hud.quali && !isMinimized && !hud.qualiSettleActive" class="bc-results-card">
        <div class="bc-results-title">Qualifying Results</div>
        <div v-if="isSet(hud.qualiResultsPreRemaining)" class="bc-provisional-badge">Race starts in {{ formatStaging(hud.qualiResultsPreRemaining) }}</div>
        <div class="bc-scroll">
            <table class="bc-standings bc-results">
                <tbody>
                    <tr class="bc-results-head">
                        <td class="bc-pos"></td>
                        <td class="bc-name">Driver</td>
                        <td class="bc-time">Best</td>
                    </tr>
                    <tr v-for="(r, index) in hud.quali.rows" :key="index" :class="{ 'bc-ai': r.ai }">
                        <td class="bc-pos">P{{ r.position }}</td>
                        <td class="bc-name">{{ r.name }}</td>
                        <td class="bc-time">{{ qualiResultCell(r, hud.qualiCpsPerLap) }}</td>
                    </tr>
                </tbody>
            </table>
        </div>
        <button type="button" class="bc-analysis-btn" @click="isMinimized = true">Minimize</button>
    </div>
</template>

<script setup>
// Mounted by RaceHud for the whole qualiResults phase, so the minimize is per event exactly as before: it starts
// unset and goes with the phase, and the next qualifying shows the card again. Client-local, nothing goes to GE.
import { ref } from 'vue';
import { formatStaging, isSet } from './format.js';
import { qualiResultCell } from './standings.js';

defineProps({
    hud: { type: Object, required: true },
});

const isMinimized = ref(false);
</script>
