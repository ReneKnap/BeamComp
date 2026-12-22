<template>
    <div class="bc-track" data-bc-tip-root>
        <div class="bc-toolbar">
            <span class="bc-title">Track Editor</span>
            <button class="bc-mini bc-undo" :disabled="!state.canUndo" v-bc-tip="() => track.tip('undo')"
                @click="track.undo()">Undo</button>
        </div>
        <!-- How gates are placed, both ways always in view; GE says which stands (ADR-0070 amendment 2026-12-05). -->
        <div class="bc-modebar">
            <span>Place with</span>
            <div class="bc-seg">
                <button :class="{ on: state.mouse }" v-bc-tip="() => track.tip('placeWithMouse')"
                    @click="track.placeWith('mouse')">Mouse</button>
                <button :class="{ on: !state.mouse }" v-bc-tip="() => track.tip('placeWithCar')"
                    @click="track.placeWith('car')">Car</button>
            </div>
        </div>
        <!-- What the mouse edits, gates or parts and never both (ADR-0070 amendment 2026-12-22). -->
        <div v-if="state.active && state.mouse" class="bc-editbar">
            <span>Edit</span>
            <div class="bc-seg">
                <button :class="{ on: !track.editsParts() }" v-bc-tip="() => track.tip('editGates')"
                    @click="track.editWhat('gates')">Gates</button>
                <button :class="{ on: track.editsParts() }" v-bc-tip="() => track.tip('editParts')"
                    @click="track.editWhat('parts')">Parts</button>
            </div>
        </div>
        <div class="bc-scroll">
            <TrackSection />
            <!-- The sections below show themselves only while a track is being edited (state.active). -->
            <PartsSection v-if="track.editsParts()" />
            <template v-else>
                <PlaceSection />
                <GatesSection />
            </template>
            <SaveSection />
            <SavedSection />
        </div>
        <div class="bc-actions">
            <button class="bc-close" :class="{ 'bc-armed': armedClose }" v-bc-tip="() => track.tip('close')"
                @click="track.close()">{{ armedClose ? 'Unsaved changes. Close anyway?' : 'Close' }}</button>
        </div>
    </div>
</template>

<script setup>
// The track editor (ADR-0069): an on-demand, admin-only panel to build a race on the current map by driving it. Opened
// by the server-gated /trackui relay or the race-setup panel's New track… / Edit track…. GE owns the session and pushes
// it here whole; this component creates the panel state (track.js), listens to GE's four hooks and the engine's key
// bindings, and hands the state to the sections.
import { onMounted, provide } from 'vue';
import { consoleReporter } from '../BeamCompShared/errors.js';
import { useHooks } from '../BeamCompShared/hooks.js';
import { vBcTip } from '../BeamCompShared/tips.js';
import { createTrackEditor, TRACK_KEY } from './track.js';
import { chooseTypingGuard, TYPING_GUARD_KEY } from './typing.js';
import GatesSection from './GatesSection.vue';
import PartsSection from './PartsSection.vue';
import PlaceSection from './PlaceSection.vue';
import SaveSection from './SaveSection.vue';
import SavedSection from './SavedSection.vue';
import TrackSection from './TrackSection.vue';

const report = consoleReporter('track editor');
const track = createTrackEditor();
const { state, armedClose } = track;
provide(TRACK_KEY, track);
// Every field of the panel stops the game keys while it has the focus (typing.js), probed once per mount.
const typingGuard = chooseTypingGuard();
provide(TYPING_GUARD_KEY, typingGuard.directive);

const hooks = useHooks(report);
hooks.on('BeamCompTrackState', track.onState);
hooks.on('BeamCompTrackList', track.onList);
// GE's verdict on the name in the Save field (init.lua M.track_check_name).
hooks.on('BeamCompTrackName', track.onNameVerdict);
hooks.on('BeamCompTrackParts', track.onParts);
// The key of the placement action, for the line under the car's button.
hooks.on('InputBindingsChanged', track.onBindings);

onMounted(() => {
    report(typingGuard.line);
    // A freshly added app misses the open-time push, so it asks GE for its state and the engine for the bindings.
    track.requestData();
});
</script>

<style scoped>
/* position: relative makes this box the containing block the hover tooltip is positioned and clamped against
   (v-bc-tip, ADR-0049). This app IS interactive (app.json carries no "interactive": "no"): every row is a control.
   user-select: none as on the other panels. */
.bc-track { display: flex; flex-direction: column; height: 100%; box-sizing: border-box;
  position: relative; user-select: none;
  font-family: 'Roboto', sans-serif; font-size: 13px; color: #f0f0f0;
  background: rgba(20, 22, 26, 0.92); border-radius: 4px; overflow: hidden; }
.bc-toolbar { flex: 0 0 auto; display: flex; gap: 10px; align-items: center; padding: 6px 10px;
  border-bottom: 1px solid rgba(255,255,255,0.12); }
.bc-toolbar .bc-title { font-weight: 700; letter-spacing: 0.04em; color: #8fd3ff; flex: 1 1 auto; }
.bc-scroll { flex: 1 1 auto; overflow-y: auto; padding: 8px 10px; }
.bc-actions { flex: 0 0 auto; display: flex; gap: 8px; padding: 8px 10px;
  border-top: 1px solid rgba(255,255,255,0.12); }
.bc-actions button { flex: 1 1 auto; padding: 6px 0; border: none; border-radius: 3px;
  font-weight: 700; cursor: pointer; }
.bc-close { background: #444; color: #ddd; }
.bc-close.bc-armed { background: #a33; color: #fff; }
/* The Place with and Edit switches: bars of their own under the toolbar, their buttons the panel's segmented ones. */
.bc-modebar, .bc-editbar { flex: 0 0 auto; display: flex; align-items: center; gap: 8px; padding: 6px 10px;
  border-bottom: 1px solid rgba(255,255,255,0.12); }
.bc-modebar > span, .bc-editbar > span { flex: 0 0 70px; color: #cdd; }

/* The building blocks every section shares, in ONE block under the panel root (:deep reaches the sections), with the
   grid editor's look. */
.bc-track :deep(.bc-section) { margin-bottom: 10px; }
.bc-track :deep(.bc-section-title) { font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em;
  font-size: 11px; color: #8fd3ff; border-bottom: 1px solid rgba(255,255,255,0.12);
  padding-bottom: 2px; margin-bottom: 6px; }
.bc-track :deep(.bc-row) { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 4px 0; }
.bc-track :deep(.bc-row > span) { flex: 0 0 min(30%, 126px); }
.bc-track :deep(.bc-row input[type=number]), .bc-track :deep(.bc-row input[type=text]) { flex: 1 1 auto;
  min-width: 0; background: #2a2e35; color: #f0f0f0; border: 1px solid rgba(255,255,255,0.18); border-radius: 3px;
  padding: 2px 4px; }
.bc-track :deep(.bc-hint) { font-size: 11px; color: #9aa3ad; margin: 2px 0 4px; }
/* Stepper: [-coarse] [-] number [+] [+coarse]. */
.bc-track :deep(.bc-step) { display: flex; flex: 1 1 auto; min-width: 0; align-items: center; gap: 3px; }
.bc-track :deep(.bc-step input) { flex: 1 1 auto; min-width: 0; text-align: center; }
.bc-track :deep(.bc-step button) { flex: 0 0 22px; height: 22px; background: #355; color: #cde; border: none;
  border-radius: 3px; font-weight: 700; cursor: pointer; line-height: 1; padding: 0; }
.bc-track :deep(.bc-step button:hover) { background: #2e7d32; }
.bc-track :deep(.bc-step button.bc-coarse) { flex: 0 0 30px; font-size: 11px; background: #2b4a4a; }
.bc-track :deep(.bc-step button.bc-coarse:hover) { background: #2e7d32; }
/* The knob label column is capped, about 21 characters at 13px: a longer caption wraps EVERY knob row. */
.bc-track :deep(.bc-row.bc-knob > span) { flex: 0 0 min(30%, 126px); }
.bc-track :deep(.bc-seg) { display: flex; flex: 1 1 auto; min-width: 0; gap: 6px; }
.bc-track :deep(.bc-seg button) { flex: 1 1 auto; padding: 4px 0; border: 1px solid rgba(255,255,255,0.18);
  border-radius: 3px; background: #2a2e35; color: #cdd; cursor: pointer; font-weight: 700; }
.bc-track :deep(.bc-seg button.on) { background: #1565c0; color: #fff; border-color: #1565c0; }
.bc-track :deep(.bc-seg button[disabled]) { color: #777; cursor: default; }
.bc-track :deep(.bc-mini) { background: #355; color: #cde; border: none; border-radius: 3px; padding: 3px 10px;
  font-weight: 700; cursor: pointer; flex: 0 0 auto; }
.bc-track :deep(.bc-mini[disabled]) { background: #3a3a3a; color: #888; cursor: default; }
.bc-track :deep(.bc-danger) { background: #7a2e2e; color: #f0d6d6; }
.bc-track :deep(.bc-danger[disabled]) { background: #3a3a3a; color: #888; }
.bc-track :deep(.bc-actions-row button) { flex: 1 1 auto; }
</style>
