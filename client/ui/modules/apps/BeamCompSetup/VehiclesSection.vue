<template>
    <div class="bc-section">
        <div class="bc-section-title">Vehicles</div>
        <div v-bc-tip="() => panel.tip('carModel')" class="bc-row">
            <span>Car (all)</span>
            <PicturePicker
                name="carModel"
                :label="panel.labelFor('carModel')"
                :options="panel.opts.carModel"
                :selected="form.carModel"
                @pick="value => panel.pick('carModel', value)"
            />
        </div>
        <!-- Neither sentinel is a model, so neither has a config: 'random' is rolled at spawn, 'host' is the issuer's
             own car read at the pre-flight verdict. -->
        <div v-if="hasConfig" v-bc-tip="() => panel.tip('carConfig')" class="bc-row">
            <span>Config</span>
            <PicturePicker
                name="carConfig"
                :label="panel.labelFor('carConfig')"
                :options="panel.opts.carConfig"
                :selected="form.carConfig"
                @pick="value => panel.pick('carConfig', value)"
            />
        </div>
        <!-- The player's random-car axes, only meaningful for car=random. -->
        <div v-if="form.carModel === 'random'">
            <label v-bc-tip="() => panel.tip('carRandomTrim')" class="bc-row bc-check"><input v-model="form.carRandomTrim" type="checkbox"><span>Random trim variant</span></label>
            <label v-bc-tip="() => panel.tip('carNoBigCars')" class="bc-row bc-check"><input v-model="form.carNoBigCars" type="checkbox"><span>Exclude big vehicles</span></label>
        </div>
        <!-- The restrictions declutter the default view; a restored cap or car list reveals them (panel.js). Shown for
             "keep own" and car=random, not for a fixed car, whose caps are dropped. -->
        <label v-if="panel.showRestrictions()" v-bc-tip="() => panel.tip('restrictVehicles')" class="bc-row bc-check"><input v-model="form.restrictVehicles" type="checkbox"><span>Vehicle restrictions</span></label>
        <label v-if="areCapsShown" v-bc-tip="() => panel.tip('maxhp')" class="bc-row">
            <span>Max hp</span>
            <NumberField v-model="form.maxhp" min="0" placeholder="off" />
        </label>
        <label v-if="areCapsShown" v-bc-tip="() => panel.tip('maxpwr')" class="bc-row">
            <span>Max hp/kg</span>
            <NumberField v-model="form.maxpwr" min="0" step="0.001" placeholder="off" />
        </label>
        <label v-if="areCapsShown" v-bc-tip="() => panel.tip('minkg')" class="bc-row">
            <span>Min kg</span>
            <NumberField v-model="form.minkg" min="0" placeholder="off" />
        </label>
        <label v-if="areCapsShown" v-bc-tip="() => panel.tip('maxkg')" class="bc-row">
            <span>Max kg</span>
            <NumberField v-model="form.maxkg" min="0" placeholder="off" />
        </label>
        <!-- Car list (ADR-0066): a list from the server's car list file, picked by name. The panel asks the server for
             the lists when it mounts and every time this dropdown opens. -->
        <div v-if="areCapsShown" v-bc-tip="() => panel.tip('carList')" class="bc-row">
            <span>Car list</span>
            <SetupDropdown
                name="carList"
                :label="panel.labelFor('carList')"
                :options="panel.opts.carList"
                :selected="form.carList"
                @opened="panel.requestCarLists('the Car list dropdown')"
                @pick="value => panel.pick('carList', value)"
            />
        </div>
        <StartOrderRows />
        <GridRow />
    </div>
</template>

<script setup>
// Vehicles: the car everyone drives and the restrictions on it, then the start order and the grid, which sit in this
// section like they did in the Angular panel.
import { computed } from 'vue';
import { vBcTip } from '../BeamCompShared/tips.js';
import { usePanel } from './panel.js';
import GridRow from './GridRow.vue';
import NumberField from './NumberField.vue';
import PicturePicker from './PicturePicker.vue';
import SetupDropdown from './SetupDropdown.vue';
import StartOrderRows from './StartOrderRows.vue';

const { panel, form } = usePanel();

const hasConfig = computed(() => form.value.carModel && form.value.carModel !== 'random' && form.value.carModel !== 'host');
const areCapsShown = computed(() => panel.showRestrictions() && form.value.restrictVehicles);
</script>
