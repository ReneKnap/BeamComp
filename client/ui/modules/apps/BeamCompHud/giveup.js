// The live HUD's Give up button, which does what /dnf does: GE relays the confirming click and the server answers
// it with the same handle_dnf_command the chat command reaches. Two clicks, like the grid editor's delete: the
// first ARMS it for GIVE_UP_ARM_MS ("Sure? Click again"), only a second click inside that window sends.
//
// Owned by RaceHud, not by the live board that draws the button, because the push resets it: `isSent` hides the
// button after the confirming click so it cannot send twice, and both flags go back once hud.giveUpAvailable is
// false (the DNF arrived), which is also what offers the button again in the next race.

import { ref } from 'vue';
import { callInitIfLoaded } from '../BeamCompShared/ge.js';

const GIVE_UP_ARM_MS = 3000;

export function useGiveUp() {
    const isArmed = ref(false);
    const isSent = ref(false);
    let armTimer = null;

    function disarm() {
        clearTimeout(armTimer);
        armTimer = null;
        isArmed.value = false;
    }

    // GE decides the reach (hud.giveUpAvailable, asked again at the click), the server decides the give-up.
    function press(isAvailable) {
        if (!isAvailable || isSent.value) {
            return;
        }
        if (!isArmed.value) {
            isArmed.value = true;
            armTimer = setTimeout(disarm, GIVE_UP_ARM_MS);
            return;
        }
        disarm();
        if (callInitIfLoaded('give_up_race')) {
            isSent.value = true;
        }
    }

    function reset() {
        disarm();
        isSent.value = false;
    }

    return { isArmed, isSent, press, reset, disarm };
}
