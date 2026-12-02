<template>
    <div>
        <!-- Drag race (ADR-0067). Left: the heat on the strip with a tree column per car (shown always, so the lights
             are readable from any seat; the strip's own tree lights up too), then the timeslip of the last decided
             heat. Right: the bracket (and the qualifying times while seeding by qualifying). The panels keep
             pointer-events: auto from .bc-panel, so a long bracket scrolls and the slip's buttons take their clicks. -->
        <div class="bc-tl">
            <div v-if="phase === 'drag'" class="bc-drag-title">{{ view.heat ? view.heat.label : view.title }}</div>
            <div v-if="phase === 'drag' && view.heat" class="bc-panel bc-drag-panel">
                <div class="bc-drag-tree">
                    <div v-for="(c, index) in view.heat.columns" :key="index" class="bc-drag-col" :class="{ 'bc-local': c.mine }">
                        <div class="bc-drag-lamp bc-amber" :class="{ on: c.amber }"></div>
                        <div class="bc-drag-lamp bc-amber" :class="{ on: c.amber }"></div>
                        <div class="bc-drag-lamp bc-amber" :class="{ on: c.amber }"></div>
                        <div class="bc-drag-lamp bc-green" :class="{ on: c.green }"></div>
                        <div class="bc-drag-lamp bc-red" :class="{ on: c.red }"></div>
                        <div class="bc-drag-name">{{ c.name }}</div>
                        <div class="bc-drag-lane">{{ c.lane }}</div>
                    </div>
                </div>
                <div v-if="view.holdHint" class="bc-drag-hint">Hold the brake until green</div>
            </div>
            <!-- The timeslip (ADR-0067 amendment 2026-11-15): the latest decided heat until the driver closes it or
                 his own heat goes onto the strip; the arrows page through his own last slips. Stays in the finished
                 phase, beside the results card. -->
            <div v-if="view.slip" class="bc-panel bc-drag-slip">
                <div class="bc-drag-slip-head">
                    <span class="bc-drag-sub">{{ view.page >= 0 ? `Your run ${view.page + 1} of ${view.ownCount}: ` : '' }}{{ view.slip.label }}</span>
                    <button v-if="view.ownCount" type="button" class="bc-drag-btn" :disabled="!view.canOlder" @click="emit('page-slip', 1)">&lsaquo;</button>
                    <button v-if="view.ownCount" type="button" class="bc-drag-btn" :disabled="!view.canNewer" @click="emit('page-slip', -1)">&rsaquo;</button>
                    <button type="button" class="bc-drag-btn" @click="emit('close-slip')">&times;</button>
                </div>
                <table class="bc-standings bc-drag-table">
                    <tbody>
                        <tr class="bc-results-head">
                            <td class="bc-tb-label"></td>
                            <td v-for="(name, index) in view.slip.names" :key="index">{{ name }}</td>
                        </tr>
                        <tr v-for="(row, index) in view.slip.rows" :key="index">
                            <td class="bc-tb-label">{{ row.label }}</td>
                            <td v-for="(cell, cellIndex) in row.cells" :key="cellIndex">{{ cell }}</td>
                        </tr>
                        <tr>
                            <td class="bc-tb-label"></td>
                            <td v-for="(r, index) in view.slip.results" :key="index" :class="joinDefined('bc-drag-', r.kind)">{{ r.text }}</td>
                        </tr>
                    </tbody>
                </table>
            </div>
            <button v-if="view.slipClosed && !view.ownRunning" type="button" class="bc-analysis-btn" @click="emit('open-slip')">&#9656; Timeslips</button>
        </div>
        <div v-if="phase === 'drag'" class="bc-tr">
            <div v-if="view.rounds.length || view.qual.length" class="bc-panel bc-drag-bracket">
                <div class="bc-scroll">
                    <div v-if="view.qual.length">
                        <div class="bc-drag-round">Qualifying</div>
                        <div v-for="(q, index) in view.qual" :key="index" class="bc-drag-heat">{{ q.name }}<span v-if="q.time"> &middot; {{ q.time }}</span></div>
                    </div>
                    <div v-for="(round, index) in view.rounds" :key="index">
                        <div class="bc-drag-round">{{ round.label }}</div>
                        <div v-for="(h, heatIndex) in round.heats" :key="heatIndex" class="bc-drag-heat" :class="{ 'bc-current': h.current, 'bc-done': h.done }">{{ h.text }}<span v-if="h.winner" class="bc-drag-win"> &middot; {{ h.winner }}</span>
                            <div v-for="(o, outIndex) in h.out" :key="outIndex" class="bc-drag-out">{{ o }} out</div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    </div>
</template>

<script setup>
// The drag race panel (ADR-0067), drawn from the view drag.js builds once per push. The timeslip's paging and close
// are local to this HUD and kept by RaceHud, which rebuilds the view on each of these events.
import { joinDefined } from './format.js';

defineProps({
    phase: String,
    view: { type: Object, required: true },
});
const emit = defineEmits(['page-slip', 'close-slip', 'open-slip']);
</script>
