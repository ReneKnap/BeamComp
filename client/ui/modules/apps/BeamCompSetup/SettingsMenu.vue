<template>
    <div class="bc-dd bc-settings">
        <button
            v-bc-tip="() => panel.tip('settings')"
            type="button"
            class="bc-dd-head bc-settings-head"
            @click="panel.toggle('settings')"
        >&#x2699;</button>
        <div v-if="panel.ui.open === 'settings'" class="bc-dd-list bc-settings-list">
            <label v-bc-tip="() => panel.tip('includeDeprecated')" class="bc-tog bc-settings-item"><input v-model="form.includeDeprecated" type="checkbox" @change="panel.refresh()"><span>incl. deprecated</span></label>
            <label v-bc-tip="() => panel.tip('force')" class="bc-tog bc-settings-item"><input v-model="form.force" type="checkbox"><span>Force (ignore mismatch)</span></label>
            <label v-bc-tip="() => panel.tip('tooltips')" class="bc-tog bc-settings-item"><input v-model="areTooltipsShown" type="checkbox" @change="setTooltipsEnabled(areTooltipsShown)"><span>Show tooltips</span></label>
            <label v-bc-tip="() => panel.tip('showDriverNames')" class="bc-tog bc-settings-item"><input v-model="panel.server.showDriverNames" type="checkbox" @change="panel.setDriverNames()"><span>Show driver names</span></label>
            <div class="bc-settings-sep"></div>
            <button
                v-bc-tip="() => panel.tip('resetUiLayout')"
                type="button"
                class="bc-settings-item bc-settings-act"
                @click="panel.resetUiLayout()"
            >Reset UI layout</button>
        </div>
    </div>
</template>

<script setup>
// The gear on the right of the toolbar (setup-settings-menu). It is a .bc-dd, which is what keeps it open while its
// own checkboxes are clicked, and closes it on any click elsewhere.
//
// Three kinds of entry, kept apart on purpose: two race options of the form (incl. deprecated, Force), one preference
// of this player (Show tooltips, in localStorage, shared with the grid editor through the same key), and one SERVER
// setting (Show driver names, ADR-0062), whose checkbox is not the truth: the server answers every flip with a
// broadcast that sets it, so a refused attempt puts it straight back. Reset UI layout is the one action: the same GE
// function the controls window's gear calls.
import { ref } from 'vue';
import { setTooltipsEnabled, tooltipsEnabled, vBcTip } from '../BeamCompShared/tips.js';
import { usePanel } from './panel.js';

const { panel, form } = usePanel();
// Read once, when the panel mounts, like the Angular panel did; the switch writes straight through, so an already open
// grid editor reads the new value at its next hover.
const areTooltipsShown = ref(tooltipsEnabled());
</script>
