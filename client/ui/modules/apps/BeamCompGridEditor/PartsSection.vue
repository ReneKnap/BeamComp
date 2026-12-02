<template>
    <div v-if="state.active" class="bc-section">
        <!-- Parts / breakpoint. The admin reads segments as PARTS (ADR-0023 amendment 2026-10-16); the code and the ADR
             keep "segment". Every slot number here is written the way the admin reads it on the preview pillars:
             1-based, P-prefixed, front slot = P1 (amendment 2026-08-01). The numbers underneath (activeStartSlot,
             startSlot, everything GE stores) stay 0-based; knobs.js's slotToDisplay / displayToSlot pair is the only
             place the two spaces meet, and slotLabel the only formatter for a slot. "Part N of M" is not part of
             that: activeSegment has always been 1-based. -->
        <div class="bc-section-title">Parts</div>
        <!-- Names no Layout label on purpose, so it never has to be kept in step with LAYOUT_KNOBS. Its numbers are
             GE's ranges. -->
        <div class="bc-hint">{{ editor.partHint() }}</div>
        <PlanStrip />
        <div class="bc-row" v-bc-tip="() => editor.tip('breakpoint')">
            <span>Breakpoint at P</span>
            <div class="bc-step">
                <button v-hold="hold(-1)">&#8722;</button>
                <!-- Enter is Add breakpoint; there is deliberately no pause commit here. A changed number and the blur
                     only draw the plan's dashed line: they send nothing. -->
                <ModelInput
                    v-model:model="edit.breakpointDisplay"
                    :min="SLOT_DISPLAY_MIN"
                    data-bc-breakpoint
                    @keydown="onBreakpointKey"
                    @changed="editor.breakpointTyped()"
                    @blur="editor.breakpointBlurred()"
                />
                <button v-hold="hold(1)">+</button>
            </div>
        </div>
        <div class="bc-row">
            <span></span>
            <!-- The typed field is in display space, so it has its own handler that converts once; the chips below
                 hold real GE slots and go straight to selectSegment. Do not merge the two. -->
            <button class="bc-mini" v-bc-tip="() => editor.tip('addBreakpoint')" @click="editor.selectTypedSegment()">Add breakpoint</button>
            <button
                class="bc-mini bc-danger"
                :disabled="state.activeSegment <= 1"
                v-bc-tip="() => editor.tip('removeSegment')"
                @click="editor.removeSegment()"
            >Remove</button>
        </div>
        <div v-if="state.segments.length > 1" class="bc-row">
            <span v-bc-tip="() => editor.tip('segmentChips')">Parts</span>
            <div class="bc-seg" v-bc-tip="() => editor.tip('segmentChips')">
                <button
                    v-for="(segment, index) in state.segments"
                    :key="index"
                    :class="{ on: index + 1 === state.activeSegment }"
                    @click="editor.selectSegment(segment.startSlot)"
                ><span class="bc-part-swatch" :style="{ backgroundColor: partSwatch(state.plan, index) }"></span>{{ slotLabel(segment.startSlot) }}</button>
            </div>
        </div>
    </div>
</template>

<script setup>
// The Parts section: which part of the grid the settings below edit, the plan of the whole field, and the
// breakpoints that split it (ADR-0023 amendments 2026-08-01, 2026-10-16, 2026-10-23).
import { inject } from 'vue';
import { vBcTip } from '../BeamCompShared/tips.js';
import { EDITOR_KEY } from './editor.js';
import { vHold } from './hold.js';
import { SLOT_DISPLAY_MIN, slotLabel } from './knobs.js';
import { partSwatch } from './plan.js';
import ModelInput from './ModelInput.vue';
import PlanStrip from './PlanStrip.vue';

const editor = inject(EDITOR_KEY);
const { state, edit } = editor;

function hold(delta) {
    return { step: () => editor.stepBreakpoint(delta), end: editor.endHold };
}

function onBreakpointKey(event) {
    if (event.keyCode === 13) {
        editor.selectTypedSegment();
    }
}
</script>

<style scoped>
/* A part's color on its chip. */
.bc-part-swatch { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 4px;
  vertical-align: middle; }
</style>
