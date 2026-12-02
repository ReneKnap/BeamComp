<template>
    <div>
        <!-- Staged sprint quali (ADR-0044): the rally-style staggered single-car ramp view. Left: the window clock (or
             the finish-your-run grace once it expires), a "waiting for driver to start" note while a launched driver
             clears the ramp, and the holding queue ordered by turn. Right: the local driver's own status line and best
             complete run time. The per-driver 8 s ramp count rides the shared centred countdown overlay. -->
        <div class="bc-tl">
            <div class="bc-quali-head">QUALIFYING</div>
            <div v-if="!isSet(hud.qualiGrace)" class="bc-quali-clock">{{ formatStaging(hud.qualiRemaining) }}</div>
            <div v-if="isSet(hud.qualiGrace)" class="bc-quali-grace">FINISH RUN <span class="bc-quali-grace-t">{{ formatStaging(hud.qualiGrace) }}</span><span v-if="isSet(hud.afkCutoff)" class="bc-afk-cutoff"> &middot; AFK in {{ formatAfk(hud.afkCutoff) }}</span></div>
            <div v-if="hud.qualiWaiting" class="bc-quali-grace">Waiting for driver to start</div>
            <div class="bc-panel bc-standings-panel">
                <div class="bc-scroll">
                    <table class="bc-standings">
                        <tbody>
                            <tr
                                v-for="(r, index) in hud.qualiQueueSorted"
                                :key="index"
                                :class="{ 'bc-local': hud.qualiMine && r.slot === hud.qualiMine.slot, 'bc-ai': r.ai }"
                            >
                                <td class="bc-pos"><span v-if="r.status === 'done'">&#10003;</span><span v-if="r.status !== 'done'">{{ isSet(r.position) ? `P${r.position}` : '--' }}</span></td>
                                <td class="bc-name">{{ r.name }}</td>
                                <td class="bc-int">{{ qualiRowTime(r) }}</td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
        <div class="bc-tr">
            <!-- Checkpoint progress CP x/y only during the local driver's own staged run, in the same wording and
                 style as the race's bc-lapcp-huge readout, from the same live detector fields (cpInLap/cpPerLap,
                 filled during a staged run, ADR-0041); hidden between runs. -->
            <div v-if="hud.qualiMine && hud.qualiMine.status === 'running' && hud.localEntry" class="bc-lapcp-huge">
                <span class="bc-cp-huge">CP {{ hud.localEntry.cpInLap }}/{{ hud.localEntry.cpPerLap }}</span>
            </div>
            <div class="bc-panel bc-timepanel">
                <table class="bc-timeblock">
                    <tbody>
                        <tr>
                            <td class="bc-tb-label">Queue</td>
                            <td class="bc-tb-value">{{ qualiStatusText(hud.qualiMine) }}</td>
                        </tr>
                        <!-- The run clock while the local driver is on his staged run: the point-to-point
                             counterpart of the circuit quali's Current lap clock. -->
                        <tr v-if="hud.qualiMine && hud.qualiMine.status === 'running' && hud.localEntry">
                            <td class="bc-tb-label">Run</td>
                            <td class="bc-tb-value">{{ formatTime(hud.localEntry.time) }}</td>
                        </tr>
                        <tr class="bc-tb-best">
                            <td class="bc-tb-label">Best</td>
                            <td class="bc-tb-value">{{ hud.qualiMine && isSet(hud.qualiMine.best) ? formatTime(hud.qualiMine.best) : '--' }}</td>
                        </tr>
                    </tbody>
                </table>
            </div>
        </div>
        <SectorReadout :sector="hud.sector" :sector-bar="hud.sectorBar" label="RUN" />
    </div>
</template>

<script setup>
import { formatAfk, formatStaging, formatTime, isSet } from './format.js';
import { qualiRowTime, qualiStatusText } from './standings.js';
import SectorReadout from './SectorReadout.vue';

defineProps({
    hud: { type: Object, required: true },
});
</script>
