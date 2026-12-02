<template>
    <div v-if="state.active" class="bc-section">
        <!-- Variant: Forward, Reverse and Drag (ADR-0067 amendment 2026-11-15), each a layout of its own, on every
             race, a drag strip included (amendment 2026-11-16, round 4). -->
        <div class="bc-section-title">Variant</div>
        <div class="bc-seg" v-bc-tip="() => editor.tip('direction')">
            <button :class="{ on: state.direction === 'forward' }" @click="editor.setDirection('forward')">Forward</button>
            <button :class="{ on: state.direction === 'reverse' }" @click="editor.setDirection('reverse')">Reverse</button>
            <button :class="{ on: state.direction === 'drag' }" @click="editor.setDirection('drag')">Drag</button>
        </div>
        <!-- Stands while this session's variant is not the one the race setup's Edit… carried for this race
             (editor.directionNote; GE sends nothing to compare otherwise). Not a toast: it stays until the two agree
             again. -->
        <div v-if="editor.directionNote()" class="bc-dir-note">{{ editor.directionNote() }}</div>
        <!-- A switch alone seeds a reverse layout that Save then writes, and no race refuses Reverse here: one without
             its own reverse route anchors where a forced reverse race lines up (race/grideditor.lua set_direction). -->
        <div class="bc-hint">Races run in reverse start on the Reverse layout, drag races on the Drag layout.</div>
        <!-- Next to the variants because both are about where on the map the grid is. GE refuses (and says so) during
             a race. -->
        <div class="bc-row bc-grid-actions">
            <button class="bc-mini" v-bc-tip="() => editor.tip('cameraToGrid')" @click="editor.cameraToGrid()">Camera to grid</button>
        </div>
    </div>
</template>

<script setup>
import { inject } from 'vue';
import { vBcTip } from '../BeamCompShared/tips.js';
import { EDITOR_KEY } from './editor.js';

const editor = inject(EDITOR_KEY);
const { state } = editor;
</script>

<style scoped>
/* The race setup runs this race the other way round (ADR-0037 amendment 2026-10-11). Amber like the setup panel's
   stale-grid note: nothing is broken and nothing is refused, the admin is just not editing the layout that race will
   start on. */
.bc-dir-note { font-size: 12px; color: #e8c07a; margin: 4px 0 2px; }
</style>
