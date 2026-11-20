<template>
    <div class="bc-ctl-row">
        <span class="bc-ctl-name">
            <span class="bc-ctl-label">{{ row.label }}</span>
            <span class="bc-ctl-does">{{ row.does }}</span>
        </span>
        <span class="bc-ctl-keys">
            <!-- One chip per device carrying this action. The click target is our chip, never the binding inside
                 it: that one renders nothing at all when it has nothing to show. -->
            <span
                v-for="(chip, index) in row.controls"
                :key="index"
                class="bc-ctl-chip"
                :class="{ 'bc-ctl-hot': isHot }"
                @click="emit('edit', chip)"
            >
                <component :is="binding" v-if="binding" :device="chip.device" :device-key="chip.key" />
                <span v-else><span class="bc-ctl-dev">{{ chip.device }}</span><span class="bc-ctl-key">{{ chip.label }}</span></span>
                <!-- Remove. .stop because the x sits INSIDE the chip, whose click would start a capture on the
                     binding it just deleted. -->
                <span v-if="canBind" class="bc-ctl-del" @click.stop="emit('remove', chip)">&#10005;</span>
            </span>
            <!-- Unassigned: with rebinding it starts a capture, without it it opens the settings. -->
            <span
                v-if="row.controls.length === 0"
                class="bc-ctl-chip bc-ctl-na"
                :class="{ 'bc-ctl-hot': isHot }"
                @click="emit('add')"
            >
                <component :is="binding" v-if="binding" show-unassigned />
                <span v-else>[N/A]</span>
            </span>
            <!-- Add another device's key to the same action. Only where a capture can actually run. -->
            <span v-if="canBind && row.controls.length > 0" class="bc-ctl-chip bc-ctl-add bc-ctl-hot" @click="emit('add')">+</span>
        </span>
    </div>
</template>

<script setup>
// One assist row of the controls window: its caption and its key chips. Presentational: everything a click
// means is decided by the window, which also decides whether `binding` is the game's BngBinding or null (the
// built-in fallback chip).
import { computed } from 'vue';

const props = defineProps({
    row: { type: Object, required: true },
    binding: { type: [Object, Function], default: null },
    canBind: Boolean,
    canEdit: Boolean,
});
const emit = defineEmits(['edit', 'add', 'remove']);

const isHot = computed(() => props.canEdit || props.canBind);
</script>

<style scoped>
.bc-ctl-row { display: flex; align-items: flex-start; gap: 8px; margin: 5px 0; }
/* Capped, not proportional, like the setup panel's label column: every pixel a wider window adds should land
   on the key chips, not on two captions that never needed it. */
.bc-ctl-name { flex: 0 0 min(40%, 132px); }
.bc-ctl-label { display: block; font-weight: 700; }
.bc-ctl-does { display: block; color: #9aa3ad; font-size: 11px; line-height: 1.25; }
.bc-ctl-keys { flex: 1 1 auto; min-width: 0; display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 4px; }
/* The chip box is OURS, not the engine's: the game's binding draws a glyph and a name and no box at all, so
   without this the two halves of the window would look like two features. */
.bc-ctl-chip { display: inline-flex; align-items: center; padding: 1px 6px; background: #2a2e35;
  border: 1px solid rgba(255,255,255,0.18); border-radius: 3px; white-space: nowrap; }
.bc-ctl-hot { cursor: pointer; }
.bc-ctl-hot:hover { background: #3a4049; border-color: rgba(143,211,255,0.55); }
/* The fallback chip is deliberately NOT a <kbd>: BeamNG styles kbd and its child spans globally (including
   text-transform: uppercase), which would render a device name as KEYBOARD0 and make our half of the window
   drift with the game's stylesheet. */
.bc-ctl-dev { color: #9aa3ad; font-size: 11px; margin-right: 4px; }
.bc-ctl-key { font-family: 'Noto Sans Mono', monospace; }
.bc-ctl-na { font-weight: 700; }
/* The remove x and the add +: same chip box, so a row reads as one set of controls. */
.bc-ctl-del { margin-left: 5px; color: #9aa3ad; font-size: 10px; line-height: 1; }
.bc-ctl-del:hover { color: #ff8a80; }
.bc-ctl-add { font-weight: 700; color: #8fd3ff; padding: 1px 8px; }
</style>
