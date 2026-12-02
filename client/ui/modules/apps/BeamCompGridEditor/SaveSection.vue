<template>
    <div v-if="state.active" class="bc-section">
        <!-- Save (reveal-on-demand, ADR-0023 amendment 2026-07-30): collapsed, the section is its title plus one button.
             Save grid reveals the name row and the overwrite warning that belongs next to it; pressing it again
             cancels. Save grid is deliberately never disabled: it only reveals, and greying out the instant it is
             pressed would read as broken. The non-empty / no-whitespace guard sits on the confirm, with saveGrid's
             own check as the backstop that also makes Enter on an invalid name inert. v-show keeps the field (and its
             focus and cursor) across a cancel and a reveal. -->
        <div class="bc-section-title">Save</div>
        <div class="bc-row bc-grid-actions">
            <button class="bc-mini" v-bc-tip="() => editor.tip('saveGrid')" @click="isOpen = !isOpen">Save grid</button>
        </div>
        <div v-show="isOpen" class="bc-grid-save">
            <div class="bc-row">
                <span v-bc-tip="() => editor.tip('saveName')">Name</span>
                <ModelInput
                    v-model:model="form.saveName"
                    type="text"
                    placeholder="no spaces"
                    v-bc-tip="() => editor.tip('saveName')"
                    @keydown="onNameKey"
                />
                <button
                    type="button"
                    class="bc-grid-ok"
                    :disabled="!editor.canSave()"
                    v-bc-tip="() => editor.tip('saveConfirm')"
                    @click="save"
                >&#x2713;</button>
            </div>
            <div v-if="savedName && form.saveName === savedName" class="bc-hint">Overwrites '{{ savedName }}'.</div>
        </div>
    </div>
</template>

<script setup>
// The Save section. Revealing the name row does NOT touch the name: it is seeded where the save target is decided
// (New grid puts a suggestion in, a load the loaded grid's own name), and overwriting it on every reveal would
// destroy a name the admin typed and collapsed. Whether the row is revealed is this section's own state.
import { inject, ref } from 'vue';
import { vBcTip } from '../BeamCompShared/tips.js';
import { EDITOR_KEY } from './editor.js';
import ModelInput from './ModelInput.vue';

const editor = inject(EDITOR_KEY);
const { state, form, savedName } = editor;
const isOpen = ref(false);

// Write the grid, then collapse the row, KEEPING the name: it is the overwrite target from here on.
function save() {
    if (editor.saveGrid()) {
        isOpen.value = false;
    }
}

function onNameKey(event) {
    if (event.keyCode === 13) {
        save();
    }
}
</script>

<style scoped>
/* The confirm that carries the non-empty / no-whitespace guard (Save grid itself must stay enabled: it only
   reveals). */
.bc-grid-ok { flex: 0 0 auto; background: #2e7d32; color: #fff; border: none; border-radius: 3px;
  padding: 2px 10px; font-weight: 700; cursor: pointer; }
.bc-grid-ok[disabled] { background: #444; color: #999; cursor: default; }
</style>
