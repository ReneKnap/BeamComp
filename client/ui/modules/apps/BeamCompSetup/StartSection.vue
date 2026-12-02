<template>
    <!-- A drag race starts on its tree instead (ADR-0067), so the section is not there for one. -->
    <div class="bc-section">
        <div class="bc-section-title">Start</div>
        <!-- The label carries the part that surprises people: under this mode the car is NOT frozen while the lights
             are lit (ADR-0043 decision 2). 26 characters, which keeps it on one line in the capped label column. -->
        <label v-bc-tip="() => panel.tip('f1Start')" class="bc-row bc-check"><input v-model="form.f1Start" type="checkbox"><span>F1 start (launch yourself)</span></label>
        <label v-if="form.f1Start" v-bc-tip="() => panel.tip('jumpPenalty')" class="bc-row">
            <span>Jump-start penalty (sec)</span>
            <NumberField v-model="form.jumpPenalty" min="0" :placeholder="panel.serverHint('jumpPenalty')" />
        </label>
    </div>
</template>

<script setup>
// The F1 light start (ADR-0043). The penalty's placeholder is the SERVER's default, unknown when not told (ADR-0059).
import { vBcTip } from '../BeamCompShared/tips.js';
import { usePanel } from './panel.js';
import NumberField from './NumberField.vue';

const { panel, form } = usePanel();
</script>
