<template>
    <div class="bc-roster-entry">
        <div class="bc-row">
            <span v-bc-tip="() => panel.tip('rosterName')">#{{ slot + 1 }} Name</span>
            <!-- The name is PICKED from the pool (no free typing) or rolled; names are identity keys. -->
            <SetupDropdown
                :name="`rosterName${slot}`"
                :head-tip="() => panel.tip('rosterName')"
                :label="entry.name || 'pick name…'"
                :options="nameOptions"
                :selected="entry.name"
                @pick="name => roster.pickRosterName(entry, name)"
            />
            <button v-bc-tip="() => panel.tip('rosterNameRoll')" type="button" class="bc-preset" @click="roster.rerollRosterName(entry)">Roll</button>
        </div>
        <!-- The summary, in two lines so it never overflows. Both name the car the driver RACES: the replacement while
             the restrictions do not allow his own, and a third line then names his own. -->
        <div v-if="!entry._open" class="bc-row">
            <span v-bc-tip="() => panel.tip('rosterCarShown')">Car</span>
            <span v-bc-tip="() => panel.tip('rosterCarShown')" class="bc-roster-carshown"><TilePicture class="bc-pic" :src="limit.raceCarPicture(entry)" />{{ limit.raceCarLabel(entry) }} <span class="bc-swatch bc-swatch-inline" :style="roster.rosterSwatchStyle(entry.color)"></span></span>
            <button v-bc-tip="() => panel.tip('rosterChange')" type="button" class="bc-preset" @click="roster.toggleRosterEntry(entry)">Change…</button>
        </div>
        <div v-if="!entry._open && hasConfigs" class="bc-row">
            <span v-bc-tip="() => panel.tip('rosterTypeShown')">Type</span>
            <span v-bc-tip="() => panel.tip('rosterTypeShown')" class="bc-roster-carshown">{{ limit.raceTypeLabel(entry) }}</span>
        </div>
        <div v-if="!entry._open && limit.limitSwapped(entry)" class="bc-row">
            <span v-bc-tip="() => panel.tip('rosterOwnCar')">Own car</span>
            <span v-bc-tip="() => panel.tip('rosterOwnCar')" class="bc-roster-carshown">{{ limit.ownCarText(entry) }}</span>
        </div>
        <div v-if="limit.limitOf(entry)?.unmet" class="bc-row">
            <span v-bc-tip="() => panel.tip('rosterNoFit')">Limit</span>
            <span v-bc-tip="() => panel.tip('rosterNoFit')" class="bc-roster-carshown">{{ limit.noFitText(entry) }}</span>
        </div>
        <!-- The editor: car, type and color, each with its own roll. The car and type pick the driver's OWN car; for
             this race session only (ADR-0048: nothing is written back to the driver file). -->
        <div v-if="entry._open">
            <div class="bc-row">
                <span v-bc-tip="() => panel.tip('rosterCar')">Car</span>
                <PicturePicker
                    v-bc-tip="() => panel.tip('rosterCar')"
                    :name="`rosterCar${slot}`"
                    :label="roster.rosterCarLabel(entry)"
                    :options="panel.opts.rosterCar"
                    :selected="roster.rosterModelOf(entry)"
                    @pick="model => roster.pickRosterCar(entry, model)"
                />
                <button v-bc-tip="() => panel.tip('rosterCarRoll')" type="button" class="bc-preset" @click="roster.rerollRosterCar(entry)">Roll</button>
            </div>
            <div v-if="hasConfigs" class="bc-row">
                <span v-bc-tip="() => panel.tip('rosterConfig')">Type</span>
                <PicturePicker
                    v-bc-tip="() => panel.tip('rosterConfig')"
                    :name="`rosterCfg${slot}`"
                    :label="roster.rosterConfigLabel(entry)"
                    :options="roster.rosterConfigOpts(entry)"
                    :selected="roster.rosterConfigOf(entry)"
                    @pick="config => roster.pickRosterConfig(entry, config)"
                />
                <button v-bc-tip="() => panel.tip('rosterConfigRoll')" type="button" class="bc-preset" @click="roster.rerollRosterConfig(entry)">Roll</button>
            </div>
            <div v-if="limit.limitSwapped(entry)" class="bc-row">
                <span v-bc-tip="() => panel.tip('rosterRacesIn')">Races in</span>
                <span v-bc-tip="() => panel.tip('rosterRacesIn')" class="bc-roster-carshown">{{ limit.raceCarText(entry) }}</span>
            </div>
            <div class="bc-row">
                <span v-bc-tip="() => panel.tip('rosterColor')">Colour</span>
                <span v-bc-tip="() => panel.tip('rosterColor')" class="bc-swatches">
                    <button
                        v-for="(hex, index) in panel.data.aiPalette"
                        :key="index"
                        type="button"
                        class="bc-swatch"
                        :class="{ sel: hex === entry.color }"
                        :style="roster.rosterSwatchStyle(hex)"
                        @click="roster.pickRosterColor(entry, hex)"
                    ></button>
                </span>
                <button v-bc-tip="() => panel.tip('rosterColorRoll')" type="button" class="bc-preset" @click="roster.rerollRosterColor(entry)">Roll</button>
            </div>
            <div class="bc-row">
                <span></span>
                <span class="bc-roster-actions">
                    <button v-bc-tip="() => panel.tip('rosterDone')" type="button" class="bc-preset" @click="roster.doneRosterEntry(entry)">Done</button>
                </span>
            </div>
        </div>
    </div>
</template>

<script setup>
// One driver of the AI lineup: his name, the car he races, and (opened with Change…) his own car, its type and his
// color. Every slot number and GE call asks rosterIndexOf, so the slot never depends on how the list is drawn.
import { computed } from 'vue';
import TilePicture from '../BeamCompShared/TilePicture.vue';
import { vBcTip } from '../BeamCompShared/tips.js';
import { usePanel } from './panel.js';
import PicturePicker from './PicturePicker.vue';
import SetupDropdown from './SetupDropdown.vue';

const props = defineProps({
    entry: { type: Object, required: true },
    limit: { type: Object, required: true },
});

const { panel } = usePanel();
const { roster } = panel;
const slot = computed(() => roster.rosterIndexOf(props.entry));
const nameOptions = computed(() => roster.rosterNameOpts(props.entry).map(name => ({ v: name, label: name })));
const hasConfigs = computed(() => {
    const model = roster.rosterModelOf(props.entry);
    return !!model && model !== 'host';
});
</script>
