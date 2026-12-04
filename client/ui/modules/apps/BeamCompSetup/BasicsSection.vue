<template>
    <div class="bc-section">
        <div class="bc-section-title">Basics</div>
        <div v-bc-tip="() => panel.tip('race')" class="bc-row">
            <span>Race</span>
            <SetupDropdown
                name="race"
                has-details
                :label="panel.labelFor('race')"
                :options="panel.opts.race"
                :selected="form.race"
                @pick="value => panel.pick('race', value)"
            />
        </div>
        <!-- The track editor's doors (ADR-0069): a new track, and the selected custom track. GE says whether it has
             the editor (trackEditor), so an older GE shows neither. -->
        <div v-if="panel.data.trackEditor" class="bc-row bc-track-actions">
            <button v-bc-tip="() => panel.tip('newTrack')" class="bc-refresh" @click="panel.openTrackEditor(false)">New track…</button>
            <button v-if="panel.customRace()" v-bc-tip="() => panel.tip('editTrack')" class="bc-refresh" @click="panel.openTrackEditor(true)">Edit track…</button>
        </div>
        <!-- Drag (ADR-0067) is a Mode beside Sprint and Circuit on every race; a strip recommends it. -->
        <div v-bc-tip="() => panel.tip('mode')" class="bc-row">
            <span>Mode</span>
            <SetupDropdown
                name="mode"
                :label="panel.labelFor('mode')"
                :options="panel.opts.mode"
                :selected="form.mode"
                @pick="value => panel.pick('mode', value)"
            />
        </div>
        <!-- A drag race runs forward, once, as a bracket of heats: Laps and Reverse do not apply, its seeding does. -->
        <div v-if="panel.isDrag()" v-bc-tip="() => panel.tip('seeding')" class="bc-row">
            <span>Seeding</span>
            <SetupDropdown
                name="seeding"
                :label="panel.labelFor('seeding')"
                :options="panel.opts.seeding"
                :selected="form.seeding"
                @pick="value => panel.pick('seeding', value)"
            />
        </div>
        <!-- A lap count only means something on a circuit (ADR-0013). The value is kept while the row hides, so
             switching the mode back and forth does not eat a typed number. -->
        <label v-if="!panel.isDrag() && form.mode === 'circuit'" v-bc-tip="() => panel.tip('laps')" class="bc-row">
            <span>Laps</span>
            <NumberField v-model="form.laps" min="1" :placeholder="panel.lapsHint()" />
        </label>
        <label v-if="!panel.isDrag()" v-bc-tip="() => panel.tip('reverse')" class="bc-row bc-check"><input v-model="form.reverse" type="checkbox"><span>Reverse</span></label>
    </div>
</template>

<script setup>
// Basics: the race, its mode, and what the mode brings (a drag race's seeding, a circuit's laps, the direction).
import { vBcTip } from '../BeamCompShared/tips.js';
import { usePanel } from './panel.js';
import NumberField from './NumberField.vue';
import SetupDropdown from './SetupDropdown.vue';

const { panel, form } = usePanel();
</script>
