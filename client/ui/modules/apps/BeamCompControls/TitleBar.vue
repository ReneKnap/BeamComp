<template>
    <div class="bc-ctl-bar">
        <span class="bc-ctl-title">BeamComp assist keys</span>
        <!-- The gear, like the setup panel's, with Reset UI layout as its only entry: the way a player without
             admin access reaches the reset. Hidden while a capture runs: a left click on it would be recorded as
             the new key. -->
        <div v-if="!capturing" ref="gear" class="bc-ctl-gear">
            <button class="bc-ctl-gear-head" @click="menuOpen = !menuOpen">&#x2699;</button>
            <div v-if="menuOpen" class="bc-ctl-menu">
                <button class="bc-ctl-menu-act" @click="resetUiLayout">Reset UI layout</button>
            </div>
        </div>
        <button class="bc-ctl-x" @click="emit('close')">&#10005;</button>
    </div>
</template>

<script setup>
// The controls window's title bar: its gear menu and its X.
//
// A capture hides the gear, and an open menu does not come back with it: every capture starts with a click on a
// chip, which is a click outside the gear, so closeMenuOnOutsideClick has closed the menu before the gear goes.
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { callInitIfLoaded } from '../BeamCompShared/ge.js';

defineProps({
    capturing: Boolean,
});
const emit = defineEmits(['close']);

const menuOpen = ref(false);
const gear = ref(null);

// The same GE function the setup panel's gear menu calls, with no parameter that could make one door reset more
// than the other. The menu closes first: the reset moves this very window, and a menu left hanging over its old
// spot looks like the reset missed.
function resetUiLayout() {
    menuOpen.value = false;
    callInitIfLoaded('reset_ui_layout');
}

// A click anywhere but the gear closes the menu: the setup panel's closeOnOutsideClick, narrowed to this menu.
function closeMenuOnOutsideClick(event) {
    if (!menuOpen.value) {
        return;
    }
    if (gear.value && gear.value.contains(event.target)) {
        return;
    }
    menuOpen.value = false;
}

onMounted(() => document.addEventListener('click', closeMenuOnOutsideClick, false));
onBeforeUnmount(() => document.removeEventListener('click', closeMenuOnOutsideClick, false));
</script>

<style scoped>
.bc-ctl-bar { flex: 0 0 auto; display: flex; align-items: center; gap: 8px; padding: 5px 8px;
  border-bottom: 1px solid rgba(255,255,255,0.12); }
/* The title takes the free space, so the gear and the X sit at the right edge together, and the X stays there
   alone while a capture hides the gear. */
.bc-ctl-title { margin-right: auto; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em;
  font-size: 11px; color: #8fd3ff; }
.bc-ctl-x, .bc-ctl-gear-head { background: #2a2e35; color: #f0f0f0;
  border: 1px solid rgba(255,255,255,0.18); border-radius: 3px; padding: 0 7px;
  font-size: 12px; line-height: 18px; cursor: pointer; }
.bc-ctl-x:hover, .bc-ctl-gear-head:hover { background: #3a4049; }
/* The gear menu: the setup panel's settings popover, anchored to the right edge under the gear and sized to
   its one entry. */
.bc-ctl-gear { position: relative; }
.bc-ctl-menu { position: absolute; right: 0; top: 100%; z-index: 50; margin-top: 2px; padding: 4px;
  background: #20242b; border: 1px solid rgba(255,255,255,0.22); border-radius: 3px;
  box-shadow: 0 4px 10px rgba(0,0,0,0.5); }
.bc-ctl-menu-act { display: block; width: 100%; padding: 4px 7px; text-align: left; white-space: nowrap;
  color: inherit; font-family: inherit; font-size: 12px; background: none; border: none; cursor: pointer; }
.bc-ctl-menu-act:hover { background: #2e7d32; }
</style>
