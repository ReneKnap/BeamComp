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
        <!-- The three switches are bound by hand: the form holds each only while it differs from its default
             (panel.setAiSwitch), and a v-model would write the default into it. -->
        <label v-bc-tip="() => panel.tip('aiAvoid')" class="bc-row bc-check"><input type="checkbox" :checked="panel.aiSwitch('aiAvoidCars')" @change="event => panel.setAiSwitch('aiAvoidCars', event.target.checked)"><span>Avoid cars</span></label>
        <label v-bc-tip="() => panel.tip('aiRacing')" class="bc-row bc-check"><input type="checkbox" :checked="panel.aiSwitch('aiRacing')" @change="event => panel.setAiSwitch('aiRacing', event.target.checked)"><span>Racing mode</span></label>
        <label v-bc-tip="() => panel.tip('aiOffroad')" class="bc-row bc-check"><input type="checkbox" :checked="panel.aiSwitch('aiOffroad')" @change="event => panel.setAiSwitch('aiOffroad', event.target.checked)"><span>Off-road style</span></label>
    </div>
</template>

<script setup>
// The driving values behind the AI difficulty (race/ai.lua resolve_params): the route, three numbers, empty meaning
// the preset's value, and three switches.
import { vBcTip } from '../BeamCompShared/tips.js';
import { usePanel } from './panel.js';
import NumberField from './NumberField.vue';
import SetupDropdown from './SetupDropdown.vue';

const { panel, form } = usePanel();
</script>
