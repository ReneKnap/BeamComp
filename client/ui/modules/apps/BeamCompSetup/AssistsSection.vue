<template>
    <!-- A drag run has no assists (ADR-0067). -->
    <div class="bc-section">
        <div class="bc-section-title">Assists</div>
        <label v-bc-tip="() => panel.tip('recover')" class="bc-row bc-check"><input v-model="form.recover" type="checkbox"><span>Recover</span></label>
        <label v-if="form.recover" v-bc-tip="() => panel.tip('recoverSecs')" class="bc-row">
            <span>Recover hold (sec)</span>
            <NumberField v-model="form.recoverSecs" min="0" :placeholder="panel.holdHint()" />
        </label>
        <label v-bc-tip="() => panel.tip('repair')" class="bc-row bc-check"><input v-model="form.repair" type="checkbox"><span>Repair</span></label>
        <label v-if="form.repair" v-bc-tip="() => panel.tip('repairSecs')" class="bc-row">
            <span>Repair hold (sec)</span>
            <NumberField v-model="form.repairSecs" min="0" :placeholder="panel.holdHint()" />
        </label>
    </div>
</template>

<script setup>
// The two in-race assists (ADR-0017) and how long their key is held; the placeholder names GE's default hold.
import { vBcTip } from '../BeamCompShared/tips.js';
import { usePanel } from './panel.js';
import NumberField from './NumberField.vue';

const { panel, form } = usePanel();
</script>
