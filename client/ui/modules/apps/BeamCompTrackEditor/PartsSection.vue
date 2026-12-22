<template>
    <div class="bc-section">
        <div class="bc-section-title">Place parts with the mouse</div>
        <div class="bc-row">
            <span>Place as</span>
            <div class="bc-seg bc-form-seg">
                <button :class="{ on: parts().form !== 'row' }" v-bc-tip="() => track.tip('partSingle')"
                    @click="track.setPartForm('single')">Single</button>
                <button :class="{ on: parts().form === 'row' }" v-bc-tip="() => track.tip('partRow')"
                    @click="track.setPartForm('row')">Row</button>
            </div>
        </div>
        <div class="bc-chosen">{{ chosenText() }}</div>
        <div class="bc-row bc-place-row">
            <button class="bc-mini" :disabled="!canPlaceAtCross()" v-bc-tip="() => track.tip('placePartCrosshair')"
                @click="track.placeCrosshair()">Place at crosshair</button>
        </div>
        <div class="bc-row" v-bc-tip="() => track.tip('mouseKeys')">
            <div class="bc-keys">{{ keysText() }}</div>
        </div>
        <div class="bc-hint bc-parts-hint">{{ hintText() }}</div>
        <div class="bc-hint bc-parts-count" :class="{ 'bc-nearly-full': parts().nearlyFull }">{{ countText() }}</div>
    </div>
    <div v-if="parts().selected" class="bc-section">
        <div class="bc-section-title">Selected part</div>
        <div class="bc-part-name">{{ selectedText() }}</div>
        <div class="bc-row" v-bc-tip="() => track.tip('partFollowSlope')">
            <span>Follow slope</span>
            <div class="bc-seg bc-form-seg">
                <button :class="{ on: !parts().selected.followSlope }" @click="track.setFollowSlope(false)">Off</button>
                <button :class="{ on: parts().selected.followSlope }" @click="track.setFollowSlope(true)">On</button>
            </div>
        </div>
        <KnobRow
            v-for="knob in partKnobs(parts().selected)"
            :key="knob.key"
            :label="knob.label"
            :tip="knob.tip"
            :value="parts().selected[knob.key]"
            :coarse="knob.coarse"
            :fine="knob.fine"
            @step="delta => track.stepPartKnob(knob.key, delta)"
            @set="value => track.setPartKnob(knob.key, value)"
        />
        <div class="bc-row bc-place-row">
            <button class="bc-mini bc-danger" v-bc-tip="() => track.tip('deletePart')"
                @click="track.deletePart()">Delete</button>
        </div>
    </div>
    <PartList />
</template>

<script setup>
// The parts of the track (ADR-0069 amendment 2026-12-22): how the next press places, the selected part's settings, and
// the list to choose from (PartList.vue). Shown instead of the gates while Edit says Parts; GE owns the parts and does
// the placing (race/parteditor.lua).
import { inject } from 'vue';
import { vBcTip } from '../BeamCompShared/tips.js';
import { formatNumber, partKnobs, TRACK_KEY } from './track.js';
import { mouseKeysLine } from './keys.js';
import KnobRow from './KnobRow.vue';
import PartList from './PartList.vue';

const track = inject(TRACK_KEY);
const { state } = track;

function parts() {
    return state.value.parts;
}

function chosenText() {
    return parts().file ? `Chosen: ${parts().name}` : 'Choose a part in the list below.';
}

// A row needs a start and an end, so the crosshair places single parts only.
function canPlaceAtCross() {
    return !!parts().file && parts().form !== 'row';
}

function keysText() {
    return state.value.mouseKeys ? mouseKeysLine(true) : 'The click and the keys are not available. Use Place at crosshair.';
}

function hintText() {
    if (parts().form === 'row') {
        return 'Press where the row starts, drag to its end and let go. Click a row to select it, then drag one of its '
            + 'ends. An end near the end of another row joins it.';
    }
    return 'Click the ground to place the chosen part, hold and move the mouse to turn it. Click a part to select it, '
        + 'drag it to move it.';
}

function countText() {
    const count = `${parts().pieces} of ${parts().maxPieces} pieces placed.`;
    return parts().nearlyFull ? `${count} The track is nearly full (${Math.floor(parts().fill * 100)} %).` : count;
}

function selectedText() {
    const selected = parts().selected;
    if (!selected.row) {
        return selected.name;
    }
    const pieces = selected.pieces === 1 ? '1 piece' : `${selected.pieces} pieces`;
    return `${selected.name}, ${formatNumber(selected.length)} m, ${pieces}`;
}
</script>

<style scoped>
.bc-place-row button { flex: 1 1 auto; }
.bc-keys { flex: 1 1 auto; font-size: 12px; color: #c8d0d8; }
.bc-chosen, .bc-part-name { font-weight: 700; margin: 4px 0; overflow-wrap: anywhere; }
.bc-nearly-full { color: #e8c07a; }
</style>
