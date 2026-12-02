<template>
    <div>
        <div class="bc-tl">
            <div v-if="hud.localEntry" class="bc-pos-huge">P{{ hud.localEntry.position }}<span class="bc-pos-of">/{{ hud.entries.length }}</span></div>
            <div v-show="isSet(hud.grace)" class="bc-grace">{{ hud.graceCanFinish ? 'Finish in' : 'Race ends in' }} {{ formatTime(hud.grace) }}</div>
            <div class="bc-panel bc-standings-panel">
                <div class="bc-relmode" @click="cycleIntervalMode">&#8635; REL {{ intervalLabel(hud.intervalMode) }}</div>
                <div class="bc-scroll">
                    <table class="bc-standings">
                        <tbody>
                            <tr
                                v-for="(e, index) in hud.liveEntries"
                                :key="index"
                                :class="{ 'bc-local': e.isLocal, 'bc-finished': e.finished, 'bc-dnf': e.dnf, 'bc-ai': e.ai, 'bc-flash': e.flash }"
                            >
                                <td class="bc-pos">P{{ e.position }}</td>
                                <td class="bc-name"><span v-if="e.finished" class="bc-fin-mark">&#10003; </span>{{ e.name }}<span v-if="isSet(e.reaction)" class="bc-react-tag">{{ formatReaction(e.reaction) }}</span><span v-if="e.jumpPenalty" class="bc-jump-tag">+{{ e.jumpPenalty }}s</span></td>
                                <td class="bc-int">{{ formatInterval(e) }}</td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </div>
            <button v-if="hud.provisionalAvailable && !hud.provisionalOpen" type="button" class="bc-analysis-btn" @click="toggleProvisional">&#9656; Results</button>
            <!-- Give up (= /dnf): the same slot as Results, which only exists once the player is out, so the two
                 never show together. GE decides the reach (hud.giveUpAvailable), the server decides the give-up. -->
            <button
                v-if="hud.giveUpAvailable && !isGiveUpSent"
                type="button"
                class="bc-analysis-btn bc-giveup-btn"
                :class="{ 'bc-armed': isGiveUpArmed }"
                @click="emit('give-up')"
            >{{ isGiveUpArmed ? 'Sure? Click again' : 'Give up' }}</button>
        </div>
        <div v-if="hud.localEntry" class="bc-tr">
            <div class="bc-lapcp-huge">
                <!-- The trailing space is an interpolation of its own: Vue's whitespace condensing drops a lone space
                     at the end of an element, and it is what separates the lap from the CP count. -->
                <span v-if="hud.isCircuit">LAP {{ hud.localEntry.currentLap }}/{{ hud.localEntry.lapCount }}{{ ' ' }}</span>
                <span class="bc-cp-huge">CP {{ hud.localEntry.cpInLap }}/{{ hud.localEntry.cpPerLap }}</span>
            </div>
            <div class="bc-panel bc-timepanel">
                <table class="bc-timeblock">
                    <tbody>
                        <tr>
                            <td class="bc-tb-label">Time</td>
                            <td class="bc-tb-value">{{ formatTime(hud.localEntry.time) }}</td>
                        </tr>
                        <tr v-if="hud.isCircuit">
                            <td class="bc-tb-label">Lap</td>
                            <td class="bc-tb-value">{{ formatTime(hud.localEntry.lapTime) }}</td>
                        </tr>
                        <tr v-if="hud.isCircuit" class="bc-tb-best">
                            <td class="bc-tb-label">Best</td>
                            <td class="bc-tb-value">{{ formatTime(hud.localEntry.bestLap) }}</td>
                        </tr>
                    </tbody>
                </table>
            </div>
        </div>
    </div>
</template>

<script setup>
// The live race: top left the big position, the finish-grace line and the standings (windowed to MAX_LIVE_ROWS
// around the local player, standings.js) with the REL toggle and the Results / Give up button; top right the big
// lap and checkpoint count and the time block. Presentational: the snapshot and the give-up state come from
// RaceHud. The REL toggle and Results go straight to GE, which owns both flags (ADR-0012), so the chat commands
// and these buttons share one state.
import { callInitIfLoaded } from '../BeamCompShared/ge.js';
import { formatInterval, formatReaction, formatTime, intervalLabel, isSet } from './format.js';

defineProps({
    hud: { type: Object, required: true },
    isGiveUpArmed: Boolean,
    isGiveUpSent: Boolean,
});
const emit = defineEmits(['give-up']);

// Cycle the interval reference (self, ahead, leader).
function cycleIntervalMode() {
    callInitIfLoaded('cycle_interval_mode');
}

// Show the provisional results card; the card's Close and /results reach the same flag.
function toggleProvisional() {
    callInitIfLoaded('toggle_provisional_results');
}
</script>
