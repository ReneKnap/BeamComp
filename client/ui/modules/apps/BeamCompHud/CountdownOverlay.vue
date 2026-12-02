<template>
    <div v-show="countdown.active" class="bc-countdown" :class="joinDefined('bc-cd-', countdown.kind)">
        <!-- Centred countdown overlay (ADR-0021): the staging wait, the start count, GO!, the F1 lights and the
             recover/repair assist count, pushed by race/countdown.lua. -->
        <div v-if="countdown.kind === 'start'">{{ countdown.value }}</div>
        <div v-else-if="countdown.kind === 'go'">GO!</div>
        <div v-else-if="countdown.kind === 'assist'">{{ countdown.label }} {{ countdown.value }}</div>
        <!-- Staging waits for the host (ADR-0021 amendment): no clock, because nothing counts down; only /go or the
             setup panel's Start Race moves the field on. -->
        <div v-else-if="countdown.kind === 'staging'">
            <div class="bc-cd-staging-title">Waiting for the host to start</div>
            <div v-if="countdown.hint" class="bc-cd-staging-hint">{{ countdown.hint }}</div>
        </div>
        <!-- F1 start lights (ADR-0043): 5 red lights fill (countdown.lit), hold, then all go out = GO (the racing
             transition swaps this overlay to GO!). The hint shows only during the build-up. -->
        <div v-else-if="countdown.kind === 'lights'">
            <!-- Always rendered (no v-if) so the hint reserves its line: removing it when it clears at the all-lit
                 hold would shift the light row upward (ADR-0043 handover fix). -->
            <div class="bc-cd-hint">{{ countdown.hint }}</div>
            <div class="bc-light-row">
                <div v-for="n in LIGHT_COUNT" :key="n" class="bc-light" :class="{ on: n <= countdown.lit }"></div>
            </div>
        </div>
    </div>
</template>

<script setup>
// The countdown's own hook. A ONE-SLOT channel on purpose (ADR-0057): every push replaces the whole payload, and
// during staging GE re-pushes it every second (countdown.STAGING_REPAINT_INTERVAL), which is exactly why race
// messages do not ride here but on BeamCompNotice (NoticeOverlay.vue). Keep it a replacement: a push that merged
// into the last one would keep a stale hint or value on screen.
import { onBeforeUnmount, shallowRef, triggerRef } from 'vue';
import { useHooks } from '../BeamCompShared/hooks.js';
import { joinDefined } from './format.js';
import { report } from './report.js';

const LIGHT_COUNT = 5;
// GO! self-hides: the racing phase sends no clear, so it fades after a short beat (ms).
const GO_SHOWN_MS = 1200;

const hooks = useHooks(report);
const countdown = shallowRef({ active: false });
let goHideTimer = null;

hooks.on('BeamCompCountdown', data => {
    countdown.value = data || { active: false };
    clearTimeout(goHideTimer);
    goHideTimer = null;
    if (countdown.value.active && countdown.value.kind === 'go') {
        goHideTimer = setTimeout(() => {
            goHideTimer = null;
            if (countdown.value && countdown.value.kind === 'go') {
                countdown.value.active = false;
                triggerRef(countdown);
            }
        }, GO_SHOWN_MS);
    }
});

onBeforeUnmount(() => clearTimeout(goHideTimer));
</script>
