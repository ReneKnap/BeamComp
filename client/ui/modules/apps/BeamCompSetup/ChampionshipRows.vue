<template>
    <div>
        <div v-bc-tip="() => panel.tip('champStatus')" class="bc-row">
            <span>Status</span>
            <span v-if="championship.active" class="bc-champ-status">{{ championship.preset }} · {{ championship.order }} · {{ championship.raceCount }} races</span>
            <span v-if="!championship.active" class="bc-champ-status">none active</span>
        </div>
        <div v-bc-tip="() => panel.tip('champPreset')" class="bc-row">
            <span>Points</span>
            <SetupDropdown
                name="champPreset"
                :label="panel.labelFor('champPreset')"
                :options="panel.opts.champPreset"
                :selected="form.champPreset"
                @pick="value => panel.pick('champPreset', value)"
            />
        </div>
        <div v-bc-tip="() => panel.tip('champOrder')" class="bc-row">
            <span>Grid order</span>
            <SetupDropdown
                name="champOrder"
                :label="panel.labelFor('champOrder')"
                :options="panel.opts.champOrder"
                :selected="form.champOrder"
                @pick="value => panel.pick('champOrder', value)"
            />
        </div>
        <!-- Qualifying length for a championship whose grid is "quali" (ADR-0041). -->
        <div v-if="form.champOrder === 'quali'" class="bc-row">
            <span v-bc-tip="() => panel.tip('champQualiMinutes')">Qualifying length</span>
            <span class="bc-quali-len">
                <NumberField v-model="form.champQualiMinutes" v-bc-tip="() => panel.tip('champQualiMinutes')" min="1" max="30" /> min
                <button
                    v-for="minutes in panel.opts.qualiPresets"
                    :key="minutes"
                    type="button"
                    class="bc-preset"
                    :class="{ sel: form.champQualiMinutes === minutes }"
                    @click="form.champQualiMinutes = minutes"
                >{{ minutes }}</button>
            </span>
        </div>
        <!-- No Start or Apply of its own: the settings ride Confirm. The one immediate button restarts the standings of
             the championship that runs, with its own settings. -->
        <div v-if="championship.active" class="bc-row bc-champ-actions">
            <button v-bc-tip="() => panel.tip('champReset')" class="bc-refresh bc-champ-reset" @click="panel.formats.restartChampionship()">Reset points</button>
        </div>
    </div>
</template>

<script setup>
// The points championship (ADR-0040): points accrue across races, and the standings drive the next grid.
import { computed } from 'vue';
import { vBcTip } from '../BeamCompShared/tips.js';
import { usePanel } from './panel.js';
import NumberField from './NumberField.vue';
import SetupDropdown from './SetupDropdown.vue';

const { panel, form } = usePanel();
const championship = computed(() => panel.formats.championship);
</script>
