<template>
    <div ref="strip" class="bc-plan" v-bc-tip="() => editor.tip('plan')">
        <!-- The plan: the grid from above in part 1's frame, a window onto it that is dragged and zoomed with the mouse
             wheel (plan.js). Everything in it is GE's plan; dots carry their part's start slot and their own slot for
             the click, which selects the part and fills Breakpoint at P. -->
        <svg class="bc-plan-svg" :height="plan.height">
            <g :transform="`translate(${plan.tx},${plan.ty})`">
                <g class="bc-plan-start" :transform="`rotate(${plan.startAngle})`">
                    <rect
                        v-for="(square, index) in plan.start"
                        :key="index"
                        :x="square.x"
                        :y="square.y"
                        :width="square.size"
                        :height="square.size"
                        :fill="square.fill"
                    ></rect>
                </g>
                <line
                    v-for="(line, index) in plan.lines"
                    :key="index"
                    class="bc-plan-line"
                    :x1="line.x1"
                    :y1="line.y1"
                    :x2="line.x2"
                    :y2="line.y2"
                    :stroke="line.color"
                    stroke-width="3"
                    stroke-linecap="round"
                ></line>
                <line
                    v-if="plan.dashed"
                    class="bc-plan-dashed"
                    :x1="plan.dashed.x1"
                    :y1="plan.dashed.y1"
                    :x2="plan.dashed.x2"
                    :y2="plan.dashed.y2"
                    stroke="#ffffff"
                    stroke-width="2"
                    stroke-dasharray="6 4"
                ></line>
                <g
                    v-for="dot in plan.dots"
                    :key="dot.slot"
                    class="bc-plan-dot"
                    :data-start="dot.start"
                    :data-slot="dot.slot"
                    :transform="`translate(${dot.cx},${dot.cy})`"
                >
                    <line x1="0" y1="0" :x2="dot.nx" :y2="dot.ny" :stroke="dot.nose" stroke-width="3" stroke-linecap="round"></line>
                    <circle :r="dot.r" :fill="dot.fill" :stroke="dot.stroke" stroke-width="2" :stroke-dasharray="dot.dash"></circle>
                    <text text-anchor="middle" dy="3" :fill="dot.text">{{ dot.label }}</text>
                </g>
            </g>
        </svg>
    </div>
</template>

<script setup>
// The plan strip's markup and its gesture. The strip is a WINDOW onto GE's plan; what a press, a drag, a wheel turn
// or a click means is the plan view's (plan.js), the gesture itself is drag.js's.
import { inject, onBeforeUnmount, onMounted, ref } from 'vue';
import { vBcTip } from '../BeamCompShared/tips.js';
import { attachPlanGesture } from './drag.js';
import { EDITOR_KEY } from './editor.js';

const editor = inject(EDITOR_KEY);
const { plan } = editor;
const strip = ref(null);
let detach = null;

onMounted(() => {
    detach = attachPlanGesture(strip.value, {
        start: editor.planPress,
        drag: editor.planDrag,
        click: editor.planClick,
        ended: editor.planPressEnded,
        wheel: editor.planZoom,
        width: editor.planMeasure,
    });
});

// A press still open ends here and is reported like any other end.
onBeforeUnmount(() => {
    detach();
});
</script>

<style scoped>
/* The plan strip (ADR-0023 amendments 2026-10-16, 2026-10-23): the grid seen from above, dragged and zoomed with the
   wheel. Its height is PLAN_HEIGHT in plan.js (bound on the svg); the width is the section's. No text selection, no
   touch panning and a grab cursor, because a press here is a drag. The svg clips what lies outside the window. */
.bc-plan { margin: 4px 0 6px; background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.12);
  border-radius: 3px; cursor: grab; user-select: none; -webkit-user-select: none; touch-action: none; }
.bc-plan:active { cursor: grabbing; }
.bc-plan-svg { display: block; width: 100%; overflow: hidden; }
.bc-plan-svg text { font-size: 8.5px; font-weight: 700; pointer-events: none; }
.bc-plan-dot { cursor: pointer; }
</style>
