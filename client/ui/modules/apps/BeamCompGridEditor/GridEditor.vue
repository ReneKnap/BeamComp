<template>
    <div ref="root" class="bc-grid" data-bc-tip-root>
        <div class="bc-toolbar">
            <span class="bc-title">Grid Editor</span>
        </div>
        <div class="bc-scroll">
            <AnchorSection />
            <!-- Every section below is always mounted and shows itself only while a session runs (state.active): its
                 own state (the height and save reveals) then outlives a session that ends and starts again. -->
            <VariantSection />
            <PartsSection />
            <LayoutSection />
            <HeightSection />
            <SaveSection />
            <DefaultSection />
        </div>
        <div class="bc-actions">
            <button class="bc-close" v-bc-tip="() => editor.tip('close')" @click="editor.close()">Close</button>
        </div>
    </div>
</template>

<script setup>
// The grid editor (ADR-0037 amendment, fronting ADR-0023): an on-demand, admin-only panel that tunes, previews and
// saves parametric start grids. Opened by the server-gated /gridui relay or the race-setup panel's Edit…: GE pushes
// the race list and the map's saved grids here and makes the app visible. This component creates the app-wide state
// (editor.js), listens to GE's three hooks, and hands the state to the sections.
import { onBeforeUnmount, onMounted, provide } from 'vue';
import { consoleReporter } from '../BeamCompShared/errors.js';
import { useHooks } from '../BeamCompShared/hooks.js';
import { vBcTip } from '../BeamCompShared/tips.js';
import { createGridEditor, EDITOR_KEY } from './editor.js';
import { chooseTypingGuard, TYPING_GUARD_KEY } from './typing.js';
import AnchorSection from './AnchorSection.vue';
import DefaultSection from './DefaultSection.vue';
import HeightSection from './HeightSection.vue';
import LayoutSection from './LayoutSection.vue';
import PartsSection from './PartsSection.vue';
import SaveSection from './SaveSection.vue';
import VariantSection from './VariantSection.vue';

const report = consoleReporter('grid editor');
const editor = createGridEditor();
const { root } = editor;
provide(EDITOR_KEY, editor);
// Every field of the panel stops the game keys while it has the focus (typing.js), once probed per mount.
const typingGuard = chooseTypingGuard();
provide(TYPING_GUARD_KEY, typingGuard.directive);

const hooks = useHooks(report);
hooks.on('BeamCompGridData', editor.onGridData);
// The map's saved grids as {name, race, isDefault} (ADR-0023 amendment).
hooks.on('BeamCompGridList', editor.onGridList);
hooks.on('BeamCompGridState', editor.onGridState);

onMounted(() => {
    report(typingGuard.line);
    document.addEventListener('click', editor.closeOnOutsideClick, false);
    // A freshly added app misses the open-time push, so it asks GE for the lists itself.
    editor.requestData();
});

// A number still being typed goes unsent with the panel. The held steppers and a press on the plan end with their
// own elements (hold.js, drag.js), after this.
onBeforeUnmount(() => {
    editor.dropTyping();
    document.removeEventListener('click', editor.closeOnOutsideClick, false);
});
</script>

<style scoped>
/* position: relative makes this box the containing block the hover tooltip is positioned and clamped against
   (v-bc-tip, ADR-0049). This app IS interactive (app.json carries no "interactive": "no"): every row is a control.
   user-select: none is what the game's Angular slot gave the panel, which the Vue host does not. */
.bc-grid { display: flex; flex-direction: column; height: 100%; box-sizing: border-box;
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

/* The building blocks every section shares, in ONE block under the panel root (:deep reaches the sections). They
   compete with each other by specificity, and one uniform prefix keeps that competition exactly as it was: the
   rules a single component owns live in that component. */
.bc-grid :deep(.bc-section) { margin-bottom: 10px; }
.bc-grid :deep(.bc-section-title) { font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em;
  font-size: 11px; color: #8fd3ff; border-bottom: 1px solid rgba(255,255,255,0.12);
  padding-bottom: 2px; margin-bottom: 6px; }
.bc-grid :deep(.bc-row) { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 4px 0; }
/* The label column is CAPPED, not proportional. 44% of the old 420px content box was ~185px, so the min() is a no-op
   at the old width and only stops the labels growing with the window: every pixel the wider panel adds lands on the
   field beside them instead of on text that never needed it. */
.bc-grid :deep(.bc-row > span) { flex: 0 0 min(44%, 185px); }
.bc-grid :deep(.bc-row input[type=number]), .bc-grid :deep(.bc-row input[type=text]) { flex: 1 1 auto;
  min-width: 0; background: #2a2e35; color: #f0f0f0; border: 1px solid rgba(255,255,255,0.18); border-radius: 3px;
  padding: 2px 4px; }
.bc-grid :deep(.bc-hint) { font-size: 11px; color: #9aa3ad; margin: 2px 0 4px; }
/* Stepper: [-1] [-] number [+] [+1] (coarse +-1.0, fine +-0.05). Every one of these buttons repeats while it is held
   down (v-hold, hold.js); a tap is still exactly one step. */
.bc-grid :deep(.bc-step) { display: flex; flex: 1 1 auto; min-width: 0; align-items: center; gap: 3px; }
.bc-grid :deep(.bc-step input) { flex: 1 1 auto; min-width: 0; text-align: center; }
.bc-grid :deep(.bc-step button) { flex: 0 0 22px; height: 22px; background: #355; color: #cde; border: none;
  border-radius: 3px; font-weight: 700; cursor: pointer; line-height: 1; padding: 0; }
.bc-grid :deep(.bc-step button:hover) { background: #2e7d32; }
.bc-grid :deep(.bc-step button.bc-coarse) { flex: 0 0 26px; font-size: 11px; background: #2b4a4a; }
.bc-grid :deep(.bc-step button.bc-coarse:hover) { background: #2e7d32; }
/* Knob rows keep their own narrower label column, capped the same way (30% of the old 420px = 126px, about 21
   characters at 13px) so the whole gain goes to the stepper's number field. The captions live in knobs.js: a longer
   one wraps EVERY knob row. It beats .bc-row > span on specificity. */
.bc-grid :deep(.bc-row.bc-knob > span) { flex: 0 0 min(30%, 126px); }
/* Reveal-on-demand for the Load and Save areas (ADR-0023 amendment 2026-07-30): both buttons of a row share it
   equally, which beats .bc-mini's flex: 0 0 auto on specificity. */
.bc-grid :deep(.bc-grid-actions button) { flex: 1 1 auto; }
/* flex: 1 1 auto lets the segmented control fill a flex .bc-row (the Off / On switches); it is inert in the Variant
   section, where .bc-seg is a block-level child of a non-flex .bc-section. */
.bc-grid :deep(.bc-seg) { display: flex; flex: 1 1 auto; min-width: 0; gap: 6px; }
.bc-grid :deep(.bc-seg button) { flex: 1 1 auto; padding: 4px 0; border: 1px solid rgba(255,255,255,0.18);
  border-radius: 3px; background: #2a2e35; color: #cdd; cursor: pointer; font-weight: 700; }
.bc-grid :deep(.bc-seg button.on) { background: #1565c0; color: #fff; border-color: #1565c0; }
.bc-grid :deep(.bc-seg button[disabled]) { color: #777; cursor: default; }
.bc-grid :deep(.bc-mini) { background: #355; color: #cde; border: none; border-radius: 3px; padding: 3px 10px;
  font-weight: 700; cursor: pointer; flex: 0 0 auto; }
.bc-grid :deep(.bc-mini[disabled]) { background: #3a3a3a; color: #888; cursor: default; }
.bc-grid :deep(.bc-danger) { background: #7a2e2e; color: #f0d6d6; }
.bc-grid :deep(.bc-danger[disabled]) { background: #3a3a3a; color: #888; }
</style>
