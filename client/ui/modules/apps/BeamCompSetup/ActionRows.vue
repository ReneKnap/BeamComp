<template>
    <!-- The staged grid was built from other settings than the ones above, so Start Race would start it without them
         (ADR-0037 amendment 2026-10-06). Its own flex child of .bc-setup, outside the action row, so the row cannot
         wrap from it and the scrolling body above gives up the room. -->
    <div v-if="!panel.locked && panel.gridStale()" class="bc-stale-note">Settings changed. Confirm to rebuild the grid.</div>
    <div v-show="!panel.locked" class="bc-actions">
        <!-- The label says "Confirm & Build Grid" while the handler keeps the `prepare` name: the GE seam
             start_race_from_ui and the server's "the host who prepared the race left" lines describe the ACTION.
             Keep labels in this row short: a label that does not fit WRAPS and makes the row two lines tall.
             Confirm greys out while this panel knows its request is the one the staged grid was built from (ADR-0037
             amendment 2026-11-11); its tip, which a disabled button still shows, says why. Start Race follows the
             server's phase, never a press of this panel. -->
        <button
            v-bc-tip="() => panel.tip('prepare')"
            class="bc-prepare"
            :class="{ 'bc-stale': panel.gridStale() }"
            :disabled="!form.race || panel.confirmIdle()"
            @click="panel.prepareRace()"
        >Confirm &amp; Build Grid</button>
        <button v-if="panel.phase === 'staging'" v-bc-tip="() => panel.tip('startRace')" class="bc-start" @click="panel.startRaceGo()">Start Race</button>
        <button v-bc-tip="() => panel.tip('close')" class="bc-close" @click="panel.close()">Close</button>
    </div>
    <!-- Race control (ADR-0038 amendment): one click, no confirm, phase-gated; the server admin-gates and guards too.
         End & score during racing and a drag race's heats (it scores the bracket as it stands, ADR-0067). -->
    <div v-show="!panel.locked" class="bc-actions bc-rc-actions">
        <button v-bc-tip="() => panel.tip('cancelRace')" class="bc-cancel" :disabled="!panel.canCancel()" @click="panel.cancelRace()">Cancel race</button>
        <button
            v-bc-tip="() => panel.tip('endRace')"
            class="bc-end"
            :disabled="panel.phase !== 'racing' && panel.phase !== 'drag'"
            @click="panel.endRace()"
        >End &amp; score</button>
    </div>
</template>

<script setup>
// The panel's footer: the stale-grid note and the two action rows.
import { vBcTip } from '../BeamCompShared/tips.js';
import { usePanel } from './panel.js';

const { panel, form } = usePanel();
</script>
