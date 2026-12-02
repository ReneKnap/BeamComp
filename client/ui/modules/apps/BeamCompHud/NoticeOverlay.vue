<template>
    <!-- The three centred surfaces of the BeamCompNotice hook (ADR-0057, extended by standings-afk-cutoff-counter):
         the checkpoint readout above the countdown block, and below it the race-message line plus the standing
         driver's AFK count. The message and the count share one anchored block so they stack instead of
         overlapping. -->
    <div v-if="notice.readout" class="bc-cp-readout"><span class="bc-cpr-label">{{ notice.readout.label }}</span>{{ formatTime(notice.readout.time) }}</div>
    <div v-if="notice.line || notice.afk" class="bc-notice">
        <div v-if="notice.line" :class="joinDefined('bc-notice-', notice.line.kind)">{{ notice.line.text }}</div>
        <div v-if="notice.afk" class="bc-notice-afk">AFK in {{ notice.afk.seconds }}<div class="bc-afk-hint">{{ notice.afk.hint }}</div></div>
    </div>
</template>

<script setup>
// Race messages (notice.say) and the checkpoint readout, on their own hook and NOT as another kind on the
// countdown's one-slot channel (CountdownOverlay.vue). Every push carries the complete state of all three surfaces
// ({line, readout, afk}, any absent), and GE owns their lifetimes and re-pushes while any of them stands
// (init.lua `notice`). So this is a plain assignment: no timer, and no way for one surface to lose another.
import { shallowRef } from 'vue';
import { useHooks } from '../BeamCompShared/hooks.js';
import { formatTime, joinDefined } from './format.js';
import { report } from './report.js';

const hooks = useHooks(report);
const notice = shallowRef({});

hooks.on('BeamCompNotice', data => {
    notice.value = data || {};
});
</script>
