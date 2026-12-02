<template>
    <div class="bc-quali-settle">
        <!-- Quali-to-race settle window (ADR-0041): after the cars re-spawn on the earned grid, the big results card
             steps back for this small timer, so the start countdown does not begin abruptly. It reads the quali-results
             remaining seconds, which stand at about the settle lead at the re-grid and count down to 0. -->
        <div class="bc-qs-title">Get ready</div>
        <div class="bc-qs-time">Countdown starts in {{ formatStaging(remaining) }}</div>
    </div>
</template>

<script setup>
import { formatStaging } from './format.js';

defineProps({
    remaining: Number,
});
</script>
