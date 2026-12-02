<template>
    <div class="bc-tr bc-series-idle">
        <!-- Idle series info (ADR-0042): a compact box shown while a championship or class-drop tournament is active
             between races (lobby/free-roam), during the staging prepare window, AND through the finished phase (the
             post-race wait for the admin to prepare the next race), so the running format and progress stay visible
             where the in-race time block sits. Shown whenever hud.idleInfo is set: the idle snapshot sets it for
             lobby/staging, and build_hud_snapshot sets it for finished (except the class-drop deciding race, where the
             champion banner owns the moment). Countdown, race and quali show the full HUD without the box instead. -->
        <div v-if="tournament && tournament.active" class="bc-panel bc-series-box">
            <div class="bc-series-title">Class-Drop Tournament</div>
            <div v-if="!tournament.ended" class="bc-series-line">{{ tournament.classCount }} classes &middot; race {{ tournament.raceCount }}</div>
            <div v-if="tournament.ended" class="bc-series-line">Winner: {{ tournament.winner }}</div>
        </div>
        <div v-if="championship && championship.active" class="bc-panel bc-series-box">
            <div class="bc-series-title">Championship</div>
            <div class="bc-series-line">{{ championship.preset }} &middot; race {{ championship.raceCount }}</div>
            <div v-if="championship.rows?.length" class="bc-series-line">Leader: {{ championship.rows[0].name }} ({{ championship.rows[0].points }} pts)</div>
        </div>
    </div>
</template>

<script setup>
// The championship and tournament tables ride through from GE opaquely: nothing here normalises them, and a read
// below the top level is optional-chained where the Angular expression would have forgiven a missing field.
defineProps({
    championship: { type: Object, default: null },
    tournament: { type: Object, default: null },
});
</script>
