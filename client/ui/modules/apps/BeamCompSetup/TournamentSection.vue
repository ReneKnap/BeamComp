<template>
    <div class="bc-section">
        <div class="bc-section-title">Tournament</div>
        <div v-bc-tip="() => panel.tip('tourMode')" class="bc-row">
            <span>Mode</span>
            <SetupDropdown
                name="tourMode"
                :label="panel.labelFor('tourMode')"
                :options="panel.opts.tourMode"
                :selected="form.tourMode"
                @pick="value => panel.pick('tourMode', value)"
            />
        </div>
        <!-- The server refuses a drag race inside a class-drop tournament (ADR-0067); this says so before Confirm does. -->
        <div v-if="panel.isDrag() && form.tourMode === 'classdrop'" class="bc-stale-note">A class-drop tournament cannot run a drag race.</div>
        <ChampionshipRows v-if="form.tourMode === 'championship'" />
        <ClassDropRows v-if="form.tourMode === 'classdrop'" />
    </div>
</template>

<script setup>
// Tournament (ADR-0040, ADR-0042): one of two multi-race formats. Every setting here, the Mode included, waits in the
// form and applies with Confirm & Build Grid (ADR-0037 amendment 2026-11-11); the Status rows show what the server runs.
import { vBcTip } from '../BeamCompShared/tips.js';
import { usePanel } from './panel.js';
import ChampionshipRows from './ChampionshipRows.vue';
import ClassDropRows from './ClassDropRows.vue';
import SetupDropdown from './SetupDropdown.vue';

const { panel, form } = usePanel();
</script>
