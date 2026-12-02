<template>
    <div v-if="state.active" class="bc-section">
        <div class="bc-section-title">Default grid</div>
        <div class="bc-hint">A grid belongs to the race it was saved for. The first grid you save for a
            race becomes the one it starts on; use this to switch it to another one.</div>
        <div class="bc-row">
            <span></span>
            <button class="bc-mini" :disabled="!savedName" v-bc-tip="() => editor.tip('makeDefault')" @click="editor.makeDefault()">
                Make {{ savedName ? `'${savedName}'` : 'this grid' }} the default of this race</button>
        </div>
        <div v-if="!savedName" class="bc-hint">Save (or load) a grid first.</div>
    </div>
</template>

<script setup>
// The Default grid section: point the session's race at the grid being edited (ADR-0023 amendment 2026-07-27).
import { inject } from 'vue';
import { vBcTip } from '../BeamCompShared/tips.js';
import { EDITOR_KEY } from './editor.js';

const editor = inject(EDITOR_KEY);
const { state, savedName } = editor;
</script>
