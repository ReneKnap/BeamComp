<template>
    <!-- Personal finish banner: on the local player's own finish during racing (banners.js), held about 3 s, then
         the provisional card shows. -->
    <div v-show="finish.active" class="bc-finish-banner">
        <div class="bc-fb-title">FINISHED</div>
        <div class="bc-fb-pos">P{{ finish.position }}</div>
    </div>
    <!-- F1 jump-start banner (ADR-0043): once for the offending driver during racing, the moment the server's
         penalty lands on our standings row; held about 3.5 s. -->
    <div v-show="jump.active" class="bc-finish-banner bc-jump-banner">
        <div class="bc-fb-title">JUMP START</div>
        <div class="bc-fb-pos">+{{ jump.penalty }}s penalty</div>
    </div>
    <!-- Class-drop champion banner (ADR-0042): once in the finished phase of the deciding race, after the finish
         banner clears; held about 5 s, then the Final Standings come back. The winner sees a personal line,
         everyone else the winner's name. -->
    <div v-show="winner.active && phase === 'finished'" class="bc-finish-banner bc-winner-banner">
        <div class="bc-fb-title">{{ winner.local ? 'CHAMPION' : 'TOURNAMENT WINNER' }}</div>
        <div class="bc-fb-pos">{{ winner.local ? 'You won the class-drop tournament!' : winner.name }}</div>
    </div>
</template>

<script setup>
// The three one-shot banners. Their state and timers live in banners.js, driven by RaceHud's push handler.
defineProps({
    finish: { type: Object, required: true },
    jump: { type: Object, required: true },
    winner: { type: Object, required: true },
    phase: String,
});
</script>
