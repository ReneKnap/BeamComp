<template>
    <div v-show="panel.locked" class="bc-lock">
        <div class="bc-lock-title">Server password</div>
        <div class="bc-lock-text">This server is protected. Enter the server password to control races for
            the rest of this session. Ask whoever runs the server for it.</div>
        <div class="bc-lock-row">
            <input
                v-model="password"
                v-typing-guard
                v-bc-tip="() => panel.tip('lockPassword')"
                type="password"
                placeholder="server password"
                @keydown="event => event.keyCode === 13 && submit()"
            >
            <button
                v-bc-tip="() => panel.tip('lockSubmit')"
                type="button"
                class="bc-lock-ok"
                :disabled="!password"
                @click="submit"
            >Unlock</button>
        </div>
        <div class="bc-lock-error">{{ error }}</div>
    </div>
    <div v-show="panel.locked" class="bc-actions">
        <button v-bc-tip="() => panel.tip('close')" class="bc-close" @click="panel.close()">Close</button>
    </div>
</template>

<script setup>
// The password box of a locked open (ADR-0056): the server has a racePassword and this player has not entered it yet,
// so the whole panel is replaced by this box until the server says otherwise. The panel decides nothing: `locked` is
// written from GE pushes only, and every action the panel offers is re-checked on the server anyway.
//
// The password lives here, NEVER on the form: the form is serialised into the blob GE remembers and into the presets
// the server writes to beamcomp.presets.json. Not in localStorage either: the grant ends when the player leaves.
import { inject, ref } from 'vue';
import { callInit } from '../BeamCompShared/ge.js';
import { vBcTip } from '../BeamCompShared/tips.js';
import { usePanel, useSetupHooks } from './panel.js';
import { TYPING_GUARD_KEY } from './typing.js';

const { panel } = usePanel();
const hooks = useSetupHooks();
const vTypingGuard = inject(TYPING_GUARD_KEY);
const password = ref('');
const error = ref('');

// Cleared on submit, not on the answer: the field is masked but the string still sits in the DOM, and a wrong
// password is retyped rather than corrected.
function submit() {
    if (!password.value) {
        return;
    }
    callInit('submit_setup_password', password.value);
    password.value = '';
    error.value = '';
}

hooks.on('BeamCompSetupLock', payload => {
    if (!(payload && payload.locked)) {
        password.value = '';
        error.value = '';
    }
});

// The server's verdict on an attempt: it ships the reason and the numbers, the wording lives here. A success needs no
// line, the panel simply opens.
hooks.on('BeamCompSetupUnlock', payload => {
    const result = payload || {};
    if (result.ok) {
        error.value = '';
    } else if (result.reason === 'lockout') {
        error.value = `Too many wrong tries. Wait ${result.wait || 0} s and try again.`;
    } else if (result.reason === 'unavailable') {
        error.value = 'This server has no password set.';
    } else {
        error.value = `Wrong password. ${result.triesLeft || 0} left before a cooldown.`;
    }
});
</script>
