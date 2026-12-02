<template>
    <div class="bc-section">
        <div class="bc-section-title">Players</div>
        <!-- Keyed by id: two guests can carry the same BeamMP name. isYou is stamped by GE, never matched on a name:
             this list is one broadcast for everybody, so only the receiving side can tell which row is its own. -->
        <div v-bc-tip="() => panel.tip('players')" class="bc-players-list">
            <div v-for="player in players" :key="player.id" class="bc-player-row" :class="{ 'bc-player-you': player.isYou }">
                <span class="bc-player-name">{{ player.name }}<span v-if="player.isYou"> (you)</span></span>
                <span v-if="player.temporary" class="bc-player-temp">guest name</span>
            </div>
            <div v-if="!players.length" class="bc-players-empty">nobody connected</div>
        </div>
        <!-- Remind hangs on the MARKED players: the list is never empty while anyone is on the server, but Remind has
             nobody to write to unless somebody is still on a guest name. Send keys has no count: the panel is not told
             who reported his key bindings, and the server skips the players who did not. -->
        <div class="bc-row bc-player-actions">
            <button v-bc-tip="() => panel.tip('remindUnnamed')" class="bc-refresh" :disabled="!guestCount" @click="remindUnnamed">Remind ({{ guestCount }})</button>
            <button v-bc-tip="() => panel.tip('remindKeys')" class="bc-refresh" @click="remindKeys">Send keys</button>
        </div>
    </div>
</template>

<script setup>
// Everyone on the server (ADR-0054), guests marked, with the two chat reminders. The server sorts the list (guests
// first, then alphabetical) and admin-gates both buttons, so a refused press simply gets a chat line.
import { ref, shallowRef } from 'vue';
import { callInit } from '../BeamCompShared/ge.js';
import { asArray } from '../BeamCompShared/lists.js';
import { vBcTip } from '../BeamCompShared/tips.js';
import { usePanel, useSetupHooks } from './panel.js';

const { panel } = usePanel();
const players = shallowRef([]);
// Counted once per push, not by the template on every render.
const guestCount = ref(0);

useSetupHooks().on('BeamCompPlayers', payload => {
    players.value = asArray(payload && payload.players);
    guestCount.value = players.value.filter(player => player.temporary).length;
});

function remindUnnamed() {
    callInit('remind_unnamed');
}

function remindKeys() {
    callInit('remind_keys');
}
</script>
