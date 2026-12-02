<template>
    <div class="bc-row">
        <span v-bc-tip="() => panel.tip('grid')">Grid</span>
        <SetupDropdown
            v-bc-tip="() => panel.tip('grid')"
            name="grid"
            :label="panel.labelFor('grid')"
            :options="panel.opts.grid"
            :selected="form.grid"
            @pick="value => panel.pick('grid', value)"
        />
        <button v-bc-tip="() => panel.tip('editGrid')" class="bc-refresh" :disabled="!form.race" @click="panel.editGrid()">Edit…</button>
    </div>
    <!-- No custom grid for the variant the race runs (ADR-0067 amendment 2026-11-16): a warning, the race starts on a
         default grid. -->
    <div v-if="panel.gridWarning()" class="bc-stale-note">{{ panel.gridWarning() }}</div>
</template>

<script setup>
// The grid this race lines up on, and the door into the grid editor for it (ADR-0023, ADR-0037).
import { vBcTip } from '../BeamCompShared/tips.js';
import { usePanel } from './panel.js';
import SetupDropdown from './SetupDropdown.vue';

const { panel, form } = usePanel();
</script>
