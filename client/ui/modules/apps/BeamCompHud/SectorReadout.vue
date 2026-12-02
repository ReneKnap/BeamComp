<template>
    <!-- Sector readout (features quali-live-sector-delta and quali-sector-times-top-center): a centred overlay near
         the top. The cumulative delta to your best lap (circuit, LAP) or best complete run (staged, RUN), green
         ahead and red behind by sign, then the just-completed sector's split and its delta to your per-sector best,
         record-coloured (purple session best, green personal best, yellow slower, red off). Persists the last
         completed sector until the next crossing; hidden until the first crossing. -->
    <div v-if="sector" class="bc-quali-sector">
        <!-- Finish (last checkpoint): the absolute lap or run total in the neutral colour, with the delta to your
             previous best behind it when a reference exists (feature quali-finish-time-with-delta). Exclusive with
             the intermediate line below through the cumulativeTotal check, so exactly one bc-qd-cum renders. -->
        <div v-if="isSet(sector.cumulativeTotal)" class="bc-qd-cum"><span class="bc-qd-lbl">{{ label }}</span>{{ formatTime(sector.cumulativeTotal) }}<span v-if="isSet(sector.cumulative)" class="bc-qd-cum-delta" :class="deltaSign(sector.cumulative)">{{ formatDelta(sector.cumulative) }}</span></div>
        <!-- Intermediate sectors: the running cumulative delta only. -->
        <div v-if="!isSet(sector.cumulativeTotal) && isSet(sector.cumulative)" class="bc-qd-cum" :class="deltaSign(sector.cumulative)"><span class="bc-qd-lbl">{{ label }}</span>{{ formatDelta(sector.cumulative) }}</div>
        <div class="bc-qd-seg" :class="joinDefined('bc-rec-', sector.record)"><span class="bc-qd-name">S{{ sector.sector }}</span>{{ formatSeconds(sector.split) }}<span v-if="isSet(sector.splitDelta)" class="bc-qd-delta">{{ formatDelta(sector.splitDelta) }}</span></div>
    </div>
    <!-- Sector progress bar (feature quali-sector-progress-bar): the current lap or run, one segment per sector,
         record-coloured and re-evaluated live (a purple falls back once someone beats it). Grey = not driven yet,
         white = driven without a reference (round 2). -->
    <div v-if="sectorBar" class="bc-quali-bar">
        <div v-for="(c, index) in sectorBar.states" :key="index" class="bc-qbar-seg" :class="joinDefined('bc-rec-', c)"></div>
    </div>
</template>

<script setup>
// Shared by both qualifying views; `label` is LAP on a circuit and RUN in the staged sprint. GE derives every
// number and class (init.lua build_hud_snapshot), so this only draws.
import { formatDelta, formatSeconds, formatTime, isSet, joinDefined } from './format.js';

defineProps({
    sector: { type: Object, default: null },
    sectorBar: { type: Object, default: null },
    label: { type: String, required: true },
});

function deltaSign(delta) {
    return { 'bc-delta-neg': delta < 0, 'bc-delta-pos': delta > 0 };
}
</script>
