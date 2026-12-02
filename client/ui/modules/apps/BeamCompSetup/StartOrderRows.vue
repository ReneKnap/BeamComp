<template>
    <!-- A drag race seeds its own bracket (ADR-0067): no start order. -->
    <div v-if="!panel.isDrag()" class="bc-row">
        <span v-bc-tip="() => panel.tip('orderMode')">Start order</span>
        <!-- While the Tournament section names a championship or a class-drop, that format sets the grid, so the picker
             is replaced and the request omits order=. The FORM's mode decides: it is what the next Confirm runs. -->
        <SetupDropdown
            v-if="form.tourMode === 'off'"
            v-bc-tip="() => panel.tip('orderMode')"
            name="orderMode"
            :label="panel.labelFor('orderMode')"
            :options="panel.opts.orderMode"
            :selected="form.orderMode"
            @pick="value => panel.pick('orderMode', value)"
        />
        <span v-if="form.tourMode === 'championship'" v-bc-tip="() => panel.tip('orderLockedChampionship')" class="bc-champ-status bc-order-locked">by championship ({{ form.champOrder }})</span>
        <span v-if="form.tourMode === 'classdrop'" v-bc-tip="() => panel.tip('orderLockedTournament')" class="bc-champ-status bc-order-locked">by tournament (class handicap)</span>
    </div>
    <!-- The qualifying's own start order (ADR-0044 amendment), only for order=quali. -->
    <div v-if="isQualiOrder" class="bc-row">
        <span v-bc-tip="() => panel.tip('qualiStart')">Qualifying start</span>
        <SetupDropdown
            name="qualiStart"
            :head-tip="() => panel.tip('qualiStart')"
            :label="panel.labelFor('qualiStart')"
            :options="panel.opts.qualiStart"
            :selected="form.qualiStart"
            @pick="value => panel.pick('qualiStart', value)"
        />
    </div>
    <!-- Qualifying length (ADR-0041): a free minute value plus preset quick-buttons. -->
    <div v-if="isQualiOrder" class="bc-row">
        <span v-bc-tip="() => panel.tip('qualiMinutes')">Qualifying length</span>
        <span class="bc-quali-len">
            <NumberField v-model="form.qualiMinutes" v-bc-tip="() => panel.tip('qualiMinutes')" min="1" max="30" /> min
            <button
                v-for="minutes in panel.opts.qualiPresets"
                :key="minutes"
                type="button"
                class="bc-preset"
                :class="{ sel: form.qualiMinutes === minutes }"
                @click="form.qualiMinutes = minutes"
            >{{ minutes }}</button>
        </span>
    </div>
    <label v-if="isOrderReversible" class="bc-row bc-check">
        <input v-model="form.orderRev" type="checkbox"><span v-bc-tip="() => panel.tip('orderRev')">Reverse order (handicap)</span>
    </label>
</template>

<script setup>
// The start-order rows of the Vehicles section: who starts where, and the qualifying that decides it.
import { computed } from 'vue';
import { vBcTip } from '../BeamCompShared/tips.js';
import { usePanel } from './panel.js';
import NumberField from './NumberField.vue';
import SetupDropdown from './SetupDropdown.vue';

const { panel, form } = usePanel();

const isOrderPicked = computed(() => !panel.isDrag() && form.value.tourMode === 'off');
const isQualiOrder = computed(() => isOrderPicked.value && form.value.orderMode === 'quali');
const isOrderReversible = computed(() => isOrderPicked.value
    && ['last', 'pwr', 'championship'].includes(form.value.orderMode));
</script>
