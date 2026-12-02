<template>
    <div>
        <!-- Qualifying (ADR-0041): the time-boxed session board, a clock counting the window down and the live
             classification ranked by best lap, fastest on pole. The right-hand time block shows the local driver's
             lap timer. The staged sprint variant (ADR-0044) is QualiStaged.vue. -->
        <div class="bc-tl">
            <div class="bc-quali-head">QUALIFYING</div>
            <div v-if="!isSet(hud.qualiGrace)" class="bc-quali-clock">{{ formatStaging(hud.qualiRemaining) }}</div>
            <!-- Clock expired: the finish-your-lap timeout (time left to be at the finish), or, once this driver
                 has completed the lap, that he is waiting for the others to finish (ADR-0041). -->
            <div v-if="isSet(hud.qualiGrace) && !hud.qualiDone" class="bc-quali-grace">FINISH LAP <span class="bc-quali-grace-t">{{ formatStaging(hud.qualiGrace) }}</span><span v-if="isSet(hud.afkCutoff)" class="bc-afk-cutoff"> &middot; AFK in {{ formatAfk(hud.afkCutoff) }}</span></div>
            <div v-if="hud.qualiDone" class="bc-quali-grace">Waiting <span class="bc-quali-grace-t">{{ formatStaging(hud.qualiGrace) }}</span><span v-if="isSet(hud.afkCutoff)" class="bc-afk-cutoff"> &middot; AFK in {{ formatAfk(hud.afkCutoff) }}</span></div>
            <div class="bc-panel bc-standings-panel">
                <div class="bc-scroll">
                    <table class="bc-standings">
                        <tbody>
                            <tr v-for="(e, index) in hud.qualiBoard" :key="index" :class="{ 'bc-local': e.isLocal, 'bc-ai': e.ai }">
                                <td class="bc-pos">P{{ index + 1 }}</td>
                                <td class="bc-name">{{ e.name }}</td>
                                <!-- The best lap once one is complete, until then checkpoint progress CP x/y of the
                                     current lap, like the staged board's timeless rows. -->
                                <td class="bc-int">{{ qualiLapCell(e, hud.qualiCpsPerLap) }}</td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
        <!-- Right: the qualifying lap timer where the race lap timer normally sits: Current (the running lap), Last
             (the last completed lap), Best. -->
        <div v-if="hud.localEntry" class="bc-tr">
            <div class="bc-panel bc-timepanel">
                <table class="bc-timeblock">
                    <tbody>
                        <tr>
                            <td class="bc-tb-label">Current</td>
                            <td class="bc-tb-value">{{ formatTime(hud.localEntry.lapTime) }}</td>
                        </tr>
                        <tr>
                            <td class="bc-tb-label">Last</td>
                            <td class="bc-tb-value">{{ formatTime(hud.localEntry.lastLap) }}</td>
                        </tr>
                        <tr class="bc-tb-best">
                            <td class="bc-tb-label">Best</td>
                            <td class="bc-tb-value">{{ formatTime(hud.localEntry.bestLap) }}</td>
                        </tr>
                    </tbody>
                </table>
            </div>
        </div>
        <SectorReadout :sector="hud.sector" :sector-bar="hud.sectorBar" label="LAP" />
    </div>
</template>

<script setup>
import { formatAfk, formatStaging, formatTime, isSet } from './format.js';
import { qualiLapCell } from './standings.js';
import SectorReadout from './SectorReadout.vue';

defineProps({
    hud: { type: Object, required: true },
});
</script>
