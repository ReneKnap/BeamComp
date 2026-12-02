<template>
    <div class="bc-results-card">
        <!-- Provisional standings (ADR-0022): a finished or DNF'd player views the live classification while the race
             still runs. Same layout as the final card, but gap to the leader and no podium tints, so it reads as not
             yet final; the live corner regions are hidden while it is up.
             Rows come from `provisionalRows`, not `entries`: this is a RESULT view, so it ranks (and shows time and gap)
             with the F1 jump-start penalty applied, exactly as the final card will (ADR-0043). The live corner board
             keeps the on-track order with the penalty still pending.
             A driver who is still out and being counted out carries `afk` ("AFK in 7" / "AFK", composed by GE) in his
             otherwise empty Time cell. This card is the only one that reads it (ADR-0060 amendment 2026-11-06). -->
        <div class="bc-results-title">Provisional Standings</div>
        <div class="bc-provisional-badge">{{ isSet(hud.grace) ? `Race ends in ${formatTime(hud.grace)}` : 'Race in progress' }}<span v-if="isSet(hud.afkCutoff)" class="bc-afk-cutoff"> &middot; AFK in {{ formatAfk(hud.afkCutoff) }}</span></div>
        <div class="bc-scroll">
            <table class="bc-standings bc-results">
                <tbody>
                    <tr class="bc-results-head">
                        <td class="bc-pos"></td>
                        <td class="bc-name">Driver</td>
                        <td class="bc-time">Time</td>
                        <td v-if="hud.isCircuit" class="bc-bestlap">Best Lap</td>
                        <td class="bc-int">Gap</td>
                        <td v-if="hud.f1Start" class="bc-react">React</td>
                    </tr>
                    <tr
                        v-for="(e, index) in hud.provisionalRows"
                        :key="index"
                        :class="{ 'bc-local': e.isLocal, 'bc-finished': e.finished, 'bc-dnf': e.dnf, 'bc-ai': e.ai }"
                    >
                        <td class="bc-pos">P{{ e.position }}</td>
                        <td class="bc-name"><span v-if="e.finished" class="bc-fin-mark">&#10003; </span>{{ e.name }}<span v-if="e.jumpPenalty" class="bc-jump-tag">+{{ e.jumpPenalty }}s</span></td>
                        <td class="bc-time">{{ e.dnf ? joinDefined('DNF (CP ', e.checkpoint, '/', e.count, ')') : (e.finished ? formatTime(e.time) : '') }}<span v-if="e.afk" class="bc-afk-cutoff">{{ e.afk }}</span></td>
                        <td v-if="hud.isCircuit" class="bc-bestlap">{{ isSet(e.bestLap) ? formatTime(e.bestLap) : '--' }}</td>
                        <td class="bc-int">{{ formatLeaderGap(e) }}</td>
                        <td v-if="hud.f1Start" class="bc-react">{{ formatReaction(e.reaction) }}</td>
                    </tr>
                </tbody>
            </table>
        </div>
        <button type="button" class="bc-analysis-btn" @click="toggleProvisional">Close</button>
    </div>
</template>

<script setup>
import { callInitIfLoaded } from '../BeamCompShared/ge.js';
import { formatAfk, formatLeaderGap, formatReaction, formatTime, isSet, joinDefined } from './format.js';

defineProps({
    hud: { type: Object, required: true },
});

// GE owns the card's flag; the live board's Results button and /results reach the same one.
function toggleProvisional() {
    callInitIfLoaded('toggle_provisional_results');
}
</script>
