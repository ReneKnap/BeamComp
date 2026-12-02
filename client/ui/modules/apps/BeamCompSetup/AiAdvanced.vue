<template>
    <div>
        <div v-bc-tip="() => panel.tip('aiRoute')" class="bc-row">
            <span>Route</span>
            <SetupDropdown
                name="aiRoute"
                :label="panel.labelFor('aiRoute')"
                :options="panel.opts.aiRoute"
                :selected="form.aiRoute"
                @pick="value => panel.pick('aiRoute', value)"
            />
        </div>
        <!-- The placeholders name the value the SELECTED preset applies, so they follow the Preset dropdown. -->
        <label v-bc-tip="() => panel.tip('aiAggr')" class="bc-row"><span>Aggression</span><NumberField v-model="form.aiAggr" min="0" max="1" step="0.05" :placeholder="panel.aiParamHint('aggr')" /></label>
        <label v-bc-tip="() => panel.tip('aiSkill')" class="bc-row"><span>Skill</span><NumberField v-model="form.aiSkill" min="0" max="1" step="0.05" :placeholder="panel.aiParamHint('skill')" /></label>
        <label v-bc-tip="() => panel.tip('aiRubber')" class="bc-row"><span>Rubberband</span><NumberField v-model="form.aiRubber" min="0" max="1" step="0.05" :placeholder="panel.aiParamHint('rubber')" /></label>
        <label v-bc-tip="() => panel.tip('aiAvoid')" class="bc-row bc-check"><input v-model="form.aiAvoid" type="checkbox"><span>Avoid cars</span></label>
    </div>
</template>

<script setup>
// The driving values behind the AI difficulty (race/ai.lua resolve_params): the route and three numbers, empty meaning
// the preset's value.
import { vBcTip } from '../BeamCompShared/tips.js';
import { usePanel } from './panel.js';
import NumberField from './NumberField.vue';
import SetupDropdown from './SetupDropdown.vue';

const { panel, form } = usePanel();
</script>
