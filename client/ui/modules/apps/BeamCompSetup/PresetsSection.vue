<template>
    <div class="bc-section">
        <div class="bc-section-title">Presets</div>
        <!-- A .bc-dd for two reasons: it is the positioned anchor the list opens under, exactly as wide, and a click
             inside it (a row's delete, Save) keeps the list open while a click elsewhere closes it. The name row sits
             inside, so the list anchors BELOW it and revealing one never collapses the other. -->
        <div class="bc-dd">
            <div class="bc-row bc-preset-actions">
                <button v-bc-tip="() => panel.tip('presetSave')" class="bc-refresh" @click="toggleSaveRow">Save</button>
                <!-- Nothing saved, nothing to open; but the button stays live while the list IS open, so it can always
                     close what it opened (deleting the last preset empties the list under an open dropdown). -->
                <button
                    v-bc-tip="() => panel.tip('presetLoad')"
                    class="bc-refresh"
                    :disabled="!names.length && panel.ui.open !== 'preset'"
                    @click="panel.toggle('preset')"
                >Load</button>
            </div>
            <div v-show="isSaveRowOpen" class="bc-row bc-preset-name">
                <span v-bc-tip="() => panel.tip('presetName')">Name</span>
                <input
                    v-model="presetName"
                    v-typing-guard
                    v-bc-tip="() => panel.tip('presetName')"
                    type="text"
                    placeholder="preset name"
                    @keydown="event => event.keyCode === 13 && savePreset()"
                >
                <button
                    v-bc-tip="() => panel.tip('presetConfirm')"
                    type="button"
                    class="bc-preset-ok"
                    :disabled="!presetName.trim()"
                    @click="savePreset"
                >&#x2713;</button>
            </div>
            <div v-if="panel.ui.open === 'preset'" class="bc-dd-list">
                <div
                    v-for="(name, index) in names"
                    :key="index"
                    class="bc-dd-opt bc-preset-opt"
                    :class="{ sel: name === selectedName }"
                    @click="loadPreset(name)"
                >
                    <!-- The fit sits on the NAME, never on the row, so the delete button never rides the marquee. -->
                    <span v-bc-tip="() => panel.tip('presetRow')" class="bc-preset-opt-name"><FitText>{{ name }}</FitText></span>
                    <button
                        v-bc-tip="() => panel.tip('presetDelete')"
                        type="button"
                        class="bc-preset-del"
                        :class="{ armed: armedName === name }"
                        @click.stop="deletePreset(name)"
                    >{{ armedName === name ? 'sure?' : '×' }}</button>
                </div>
                <div v-if="!names.length" class="bc-dd-opt"><FitText>no saved presets</FitText></div>
            </div>
        </div>
    </div>
</template>

<script setup>
// Presets (ADR-0037 amendments 2026-07-03 and 2026-07-30): the whole form but tourBase saved under a name on the
// server, per map. Collapsed to two buttons; Save reveals the name row, Load opens the list, and a row deletes itself
// on a second click. The server's list is the truth: every write echoes it to everybody (ADR-0023 amendment
// 2026-10-10), and its selection rules are what make an unasked list safe.
import { inject, ref, watch } from 'vue';
import { callInit } from '../BeamCompShared/ge.js';
import { asArray } from '../BeamCompShared/lists.js';
import { vBcTip } from '../BeamCompShared/tips.js';
import { PRESET_EXCLUDE_KEYS } from './form.js';
import { usePanel, useSetupHooks } from './panel.js';
import { TYPING_GUARD_KEY } from './typing.js';
import FitText from './FitText.vue';

const { panel } = usePanel();
const vTypingGuard = inject(TYPING_GUARD_KEY);
const names = ref([]);
const isSaveRowOpen = ref(false);
const presetName = ref('');
// The preset last loaded: marks its row and prefills the save name.
const selectedName = ref('');
// The row whose delete waits for its confirming click. A name, not a flag per row, so arming one disarms the others.
const armedName = ref('');

// The name is prefilled at reveal time only, not bound: updating the preset just loaded is one click on the confirm,
// and typing over it stays free.
function toggleSaveRow() {
    isSaveRowOpen.value = !isSaveRowOpen.value;
    if (isSaveRowOpen.value) {
        presetName.value = selectedName.value || '';
    }
}

// Optimistic, like every action of this panel: the server chats "saved preset '<name>'" and echoes the list.
function savePreset() {
    const name = (presetName.value || '').trim();
    if (!name) {
        return;
    }
    callInit('save_preset', JSON.stringify({ name, form: panel.formJson(PRESET_EXCLUDE_KEYS) }));
    isSaveRowOpen.value = false;
    presetName.value = '';
}

// A click on a row loads it: two clicks from collapsed. Pre-fill only: nothing starts (panel.js applyStoredForm).
function loadPreset(name) {
    if (!name) {
        return;
    }
    selectedName.value = name;
    panel.ui.open = null;
    callInit('load_preset', name);
}

// Two clicks: the first ARMS the row ("sure?"), the second deletes. A saved setup on the server has no undo, and it
// sits on a row that loads when clicked, which is why the click must not reach the row.
function deletePreset(name) {
    if (!name) {
        return;
    }
    if (armedName.value !== name) {
        armedName.value = name;
        return;
    }
    armedName.value = '';
    callInit('delete_preset', name);
}

// The server's list. A selection or an armed row that is gone goes too: a name deleted and saved again by another
// admin would otherwise come back already armed and delete on ONE click.
useSetupHooks().on('BeamCompSetupPresets', payload => {
    names.value = asArray(payload && payload.names);
    if (selectedName.value && !names.value.includes(selectedName.value)) {
        selectedName.value = '';
    }
    if (armedName.value && !names.value.includes(armedName.value)) {
        armedName.value = '';
    }
});

// Closing the list disarms every row; it is closed from three places, so this watches where they all end up.
watch(() => panel.ui.open, open => {
    if (open !== 'preset') {
        armedName.value = '';
    }
});
</script>
