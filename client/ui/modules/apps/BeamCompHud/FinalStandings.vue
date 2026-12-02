<template>
    <!-- Finished: the centred results card (minimized by /results or its own button, ADR-0022; replaced by the
         analysis overlay while that is open, ADR-0028; collapsed while the champion banner is owed or up,
         ADR-0042). -->
    <div v-if="!hud.resultsMin && !isCollapsed && !hud.analysisOpen" class="bc-results-card">
        <div class="bc-results-title">Final Standings</div>
        <div class="bc-scroll">
            <table class="bc-standings bc-results">
                <tbody>
                    <tr v-if="!dragView" class="bc-results-head">
                        <td class="bc-pos"></td>
                        <td class="bc-name">Driver</td>
                        <td class="bc-time">Time</td>
                        <td v-if="hud.isCircuit" class="bc-bestlap">Best Lap</td>
                        <td class="bc-int">Gap</td>
                        <td v-if="hud.f1Start" class="bc-react">React</td>
                    </tr>
                    <!-- A drag race (ADR-0067) ranks by its bracket: the round each driver reached and his best 1/4
                         mile ET, which orders the drivers out in the same round. -->
                    <tr v-if="dragView" class="bc-results-head">
                        <td class="bc-pos"></td>
                        <td class="bc-name">Driver</td>
                        <td class="bc-int">Reached</td>
                        <td class="bc-time">Best ET</td>
                    </tr>
                    <tr
                        v-for="(e, index) in hud.entries"
                        :key="index"
                        :class="{
                            'bc-local': e.isLocal, 'bc-finished': e.finished, 'bc-dnf': e.dnf, 'bc-ai': e.ai,
                            'bc-p1': index === 0, 'bc-p2': index === 1, 'bc-p3': index === 2,
                        }"
                    >
                        <td class="bc-pos">P{{ e.position }}</td>
                        <td class="bc-name">{{ e.name }}<span v-if="e.jumpPenalty" class="bc-jump-tag">+{{ e.jumpPenalty }}s</span></td>
                        <td v-if="!dragView" class="bc-time">{{ e.dnf ? joinDefined('DNF (CP ', e.checkpoint, '/', e.count, ')') : formatTime(e.time) }}</td>
                        <td v-if="!dragView && hud.isCircuit" class="bc-bestlap">{{ isSet(e.bestLap) ? formatTime(e.bestLap) : '--' }}</td>
                        <td v-if="!dragView" class="bc-int">{{ formatDelta(e.interval) }}</td>
                        <td v-if="!dragView && hud.f1Start" class="bc-react">{{ formatReaction(e.reaction) }}</td>
                        <td v-if="dragView" class="bc-int">{{ e.dnf ? 'Left' : dragReached(e, dragView) }}</td>
                        <td v-if="dragView" class="bc-time">{{ isSet(e.dragBest) ? e.dragBest.toFixed(3) : '--' }}</td>
                    </tr>
                </tbody>
            </table>
        </div>
        <SeriesTables :championship="hud.championship" :tournament="hud.tournament" />
        <!-- Race setup (feature raceui-reopen-without-typing): opens the admin panel for the next race without typing
             /raceui again. Shown only to a player the SERVER has said may open it (hud.setupReopenAvailable mirrors
             its setupAccess message and nothing else), and only here, in the finished phase. It lives INSIDE
             .bc-results-card on purpose: the app frame is pointer-events: none ("interactive": "no" in app.json)
             and the card takes its own back, so a button placed outside it would be drawn and would silently
             accept no click. -->
        <div class="bc-results-actions">
            <button v-if="hud.analysisAvailable" type="button" class="bc-analysis-btn" @click="toggleAnalysis">&#9656; Analysis</button>
            <button v-if="hud.setupReopenAvailable" type="button" class="bc-analysis-btn" @click="openRaceSetup">&#9656; Race setup</button>
            <button type="button" class="bc-analysis-btn" @click="toggleResultsMin">Minimize</button>
        </div>
    </div>
    <!-- Minimized: a small bar that restores the final standings card, so the results are never fully lost (the
         quali results' minimize pattern, ADR-0041). -->
    <button
        v-if="(hud.resultsMin || isCollapsed) && !hud.analysisOpen"
        type="button"
        class="bc-quali-restore"
        @click="toggleResultsMin"
    >Final Standings &#9650;</button>
</template>

<script setup>
// The finished phase's results card. Every button asks GE, which owns each flag (ADR-0012): the minimize is shared
// with /results, the analysis with /analysis (ADR-0028, and only offered when the server has statistics on,
// ADR-0053), and Race setup only asks; the server's /raceui gate answers.
import { callInitIfLoaded } from '../BeamCompShared/ge.js';
import { formatDelta, formatReaction, formatTime, isSet, joinDefined } from './format.js';
import { dragReached } from './drag.js';
import SeriesTables from './SeriesTables.vue';

defineProps({
    hud: { type: Object, required: true },
    dragView: { type: Object, default: null },
    isCollapsed: Boolean,
});

function toggleAnalysis() {
    callInitIfLoaded('toggle_analysis');
}

function openRaceSetup() {
    callInitIfLoaded('open_race_setup');
}

function toggleResultsMin() {
    callInitIfLoaded('toggle_results_min');
}
</script>
