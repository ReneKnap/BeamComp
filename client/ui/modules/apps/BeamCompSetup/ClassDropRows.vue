<template>
    <div>
        <div v-bc-tip="() => panel.tip('tourStatus')" class="bc-row">
            <span>Status</span>
            <span v-if="tournament.active && !tournament.ended" class="bc-champ-status">{{ tournament.classCount }} classes · race {{ tournament.raceCount }}</span>
            <span v-if="tournament.active && tournament.ended" class="bc-champ-status">won by {{ tournament.winner }}</span>
            <span v-if="!tournament.active" class="bc-champ-status">none active</span>
        </div>
        <div v-for="(cls, index) in form.tourClasses" :key="index" class="bc-tour-class">
            <div class="bc-row bc-tour-class-head">
                <span v-bc-tip="() => panel.tip('classHead')">Class {{ index + 1 }}<span v-if="index === 0" class="bc-champ-meta"> (fastest)</span><span v-if="index === form.tourClasses.length - 1 && form.tourClasses.length > 1" class="bc-champ-meta"> (slowest)</span></span>
                <span>
                    <button v-bc-tip="() => panel.tip('classKindCar')" type="button" class="bc-preset" :class="{ sel: cls.kind === 'car' }" @click="cls.kind = 'car'">Car</button>
                    <button v-bc-tip="() => panel.tip('classKindCap')" type="button" class="bc-preset" :class="{ sel: cls.kind === 'cap' }" @click="cls.kind = 'cap'">Cap</button>
                    <button v-if="form.tourClasses.length > 2" v-bc-tip="() => panel.tip('classRemove')" type="button" class="bc-preset bc-champ-reset" @click="removeClass(index)">×</button>
                </span>
            </div>
            <div v-if="cls.kind === 'car'" v-bc-tip="() => panel.tip('classCar')" class="bc-row">
                <span>Car</span>
                <!-- opts.classCar: the car list without "same as host" (a class exists to separate drivers). -->
                <SetupDropdown
                    :name="`tourCar${index}`"
                    :label="cls.car ? panel.modelLabel(cls.car) : 'select car…'"
                    :options="panel.opts.classCar"
                    :selected="cls.car"
                    @pick="model => pickClassCar(cls, model)"
                />
            </div>
            <div v-if="cls.kind === 'car'" v-bc-tip="() => panel.tip('classConfig')" class="bc-row">
                <span>Config</span>
                <SetupDropdown
                    :name="`tourCfg${index}`"
                    :label="classConfigLabel(cls)"
                    :options="classConfigOpts(cls)"
                    :selected="cls.config"
                    @pick="config => pickClassConfig(cls, config)"
                />
            </div>
            <label v-if="cls.kind === 'cap'" v-bc-tip="() => panel.tip('classMaxhp')" class="bc-row">
                <span>Max hp</span>
                <NumberField v-model="cls.maxhp" min="0" placeholder="off" />
            </label>
            <label v-if="cls.kind === 'cap'" v-bc-tip="() => panel.tip('classMaxpwr')" class="bc-row">
                <span>Max hp/kg</span>
                <NumberField v-model="cls.maxpwr" min="0" step="0.001" placeholder="off" />
            </label>
        </div>
        <div class="bc-row">
            <button v-if="form.tourClasses?.length < 6" v-bc-tip="() => panel.tip('addClass')" class="bc-refresh" @click="addClass">Add class</button>
        </div>
        <div v-bc-tip="() => panel.tip('tourOrder')" class="bc-row">
            <span>Grid order</span>
            <SetupDropdown
                name="tourOrder"
                :label="panel.labelFor('tourOrder')"
                :options="panel.opts.tourOrder"
                :selected="form.tourOrder"
                @pick="value => panel.pick('tourOrder', value)"
            />
        </div>
        <!-- No Start or Apply of its own: the classes and the order ride Confirm, which refuses a class-drop with fewer
             than two valid classes. The one immediate button restarts the tournament that runs, with its own classes. -->
        <div v-if="tournament.active" class="bc-row bc-champ-actions">
            <button v-bc-tip="() => panel.tip('tourReset')" class="bc-refresh bc-champ-reset" @click="panel.formats.restartTournament()">Reset progress</button>
        </div>
    </div>
</template>

<script setup>
// The class-drop tournament (ADR-0042): an ordered fast->slow list of classes, each a fixed car or a power cap. The
// winner of each race drops one class; the tournament ends when someone wins the slowest. 2 to 6 classes, as the
// server allows (it re-validates and ignores the rest).
import { computed } from 'vue';
import { callInit } from '../BeamCompShared/ge.js';
import { vBcTip } from '../BeamCompShared/tips.js';
import { defaultClass } from './form.js';
import { usePanel } from './panel.js';
import NumberField from './NumberField.vue';
import SetupDropdown from './SetupDropdown.vue';

const { panel, form } = usePanel();
const tournament = computed(() => panel.formats.tournament);

function addClass() {
    if (!form.value.tourClasses) {
        form.value.tourClasses = [];
    }
    if (form.value.tourClasses.length < 6) {
        form.value.tourClasses.push(defaultClass());
    }
}

function removeClass(index) {
    if (form.value.tourClasses.length > 2) {
        form.value.tourClasses.splice(index, 1);
    }
}

// A new model invalidates the old config; its configs are fetched for the class's Config list.
function pickClassCar(cls, model) {
    cls.car = model;
    cls.config = '';
    panel.ui.open = null;
    if (model) {
        callInit('request_car_configs', model);
    }
}

function pickClassConfig(cls, config) {
    cls.config = config;
    panel.ui.open = null;
}

function classConfigOpts(cls) {
    const configs = (cls.car && panel.configsByModel[cls.car]) || [];
    return [{ v: '', label: 'stock' }, ...configs.map(config => ({ v: config.config, label: config.name }))];
}

// The selected config's display name from the same options the list shows: 'stock' for the default, the key as fallback.
function classConfigLabel(cls) {
    const value = cls.config || '';
    const option = classConfigOpts(cls).find(candidate => candidate.v === value);
    return option ? option.label : cls.config || 'stock';
}
</script>
