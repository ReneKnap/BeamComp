// The race HUD's three one-shot banners, fired client-side from transitions in the pushed snapshot: FINISHED on the
// local player's own finish, JUMP START on his jump-start penalty (ADR-0043), and the class-drop champion
// (ADR-0042). RaceHud calls track() once per push; the banners hide on their own timers.
//
// Each transition has a null sentinel: null means "not seen yet", so the first push only establishes the state and
// a UI reload in the middle of a race or a celebration does not fire the banner again.

import { ref } from 'vue';

const FINISH_BANNER_MS = 3000;
const JUMP_BANNER_MS = 3500;
const WINNER_BANNER_MS = 5000;

export function useBanners() {
    const finishBanner = ref({ active: false, position: null });
    const jumpBanner = ref({ active: false, penalty: null });
    const winnerBanner = ref({ active: false, local: false, name: null });
    // While the champion banner is owed or showing, the Final Standings card stays collapsed to its restore bar,
    // then expands once the banner fades. It starts collapsed on the first finished push, so the full card never
    // flashes behind the banner.
    const isCardCollapsed = ref(false);

    let wasLocalFinished = null;
    let finishTimer = null;
    let wasLocalJumped = null;
    let jumpTimer = null;
    let wasTournamentEnded = null;
    let winnerTimer = null;
    // The resolved {local, name} while the finish banner is still up: the champion banner waits its turn.
    let pendingWinner = null;

    // Hide the finish banner and cancel its timer. The sentinel belongs to trackLocalFinish.
    function resetFinishBanner() {
        clearTimeout(finishTimer);
        finishTimer = null;
        finishBanner.value.active = false;
    }

    function resetJumpBanner() {
        clearTimeout(jumpTimer);
        jumpTimer = null;
        jumpBanner.value.active = false;
    }

    // Hide the champion banner and drop a pending one. The once-only latch belongs to trackTournamentWin.
    function resetWinnerBanner() {
        clearTimeout(winnerTimer);
        winnerTimer = null;
        pendingWinner = null;
        winnerBanner.value.active = false;
        isCardCollapsed.value = false;
    }

    // FINISHED + the reached position the moment our row crosses the line during racing (others may still drive),
    // held 3 s. A non-racing phase re-arms it (false, so a fresh race fires again) and hides it. A DNF never fires.
    function trackLocalFinish(hud) {
        if (hud.phase !== 'racing') {
            wasLocalFinished = false;
            resetFinishBanner();
            return;
        }
        const local = hud.localEntry;
        const isFinished = !!local && !!local.finished && !local.dnf;
        if (wasLocalFinished === null) {
            wasLocalFinished = isFinished;
            return;
        }
        if (isFinished && !wasLocalFinished) {
            finishBanner.value = { active: true, position: local.position };
            clearTimeout(finishTimer);
            finishTimer = setTimeout(() => {
                finishBanner.value.active = false;
                finishTimer = null;
            }, FINISH_BANNER_MS);
        }
        wasLocalFinished = isFinished;
    }

    // JUMP START / +Ns penalty the moment our row gains a jump penalty during racing (the server applies it about a
    // tick after lights-out and relays it on the standings), held 3.5 s.
    function trackLocalJump(hud) {
        if (hud.phase !== 'racing') {
            wasLocalJumped = false;
            resetJumpBanner();
            return;
        }
        const local = hud.localEntry;
        const penalty = local && local.jumpPenalty;
        const isJumped = !!(penalty && penalty > 0);
        if (wasLocalJumped === null) {
            wasLocalJumped = isJumped;
            return;
        }
        if (isJumped && !wasLocalJumped) {
            jumpBanner.value = { active: true, penalty };
            clearTimeout(jumpTimer);
            jumpTimer = setTimeout(() => {
                jumpBanner.value.active = false;
                jumpTimer = null;
            }, JUMP_BANNER_MS);
        }
        wasLocalJumped = isJumped;
    }

    // Show a queued champion banner once the finish banner has cleared, then hold it 5 s. Called on every
    // finished-phase push, so a banner queued while FINISHED is still up appears the moment that fades.
    function promoteWinnerBannerIfReady() {
        if (!pendingWinner || finishBanner.value.active) {
            return;
        }
        winnerBanner.value = { active: true, local: pendingWinner.local, name: pendingWinner.name };
        pendingWinner = null;
        clearTimeout(winnerTimer);
        winnerTimer = setTimeout(() => {
            winnerBanner.value.active = false;
            winnerTimer = null;
        }, WINNER_BANNER_MS);
    }

    // The class-drop champion, once, in the finished phase of the race that decides the tournament (the ended
    // false -> true transition). The winner sees a personal line, everyone else the winner's name. It re-arms only
    // after the tournament is reset (a snapshot that is not ended).
    function trackTournamentWin(hud) {
        const tournament = hud.tournament;
        const isEnded = !!(tournament && tournament.active && tournament.ended);
        if (!isEnded) {
            wasTournamentEnded = false;
            resetWinnerBanner();
            return;
        }
        if (wasTournamentEnded === null) {
            wasTournamentEnded = true;
            return;
        }
        if (!wasTournamentEnded) {
            // The deciding race: queue the banner now. It is shown by phase at promote time, so this stays right
            // when the ended snapshot and the finished phase arrive on different pushes (two server messages).
            // The personal line compares the race name with the winner's, as the Angular HUD did: the tournament
            // names its winner by name only.
            wasTournamentEnded = true;
            const isLocalWin = !!(hud.localEntry && hud.localEntry.name === tournament.winner);
            pendingWinner = { local: isLocalWin, name: tournament.winner };
        }
        // Shown only in the finished results window, once the finish banner has cleared. Outside it the banner's
        // phase gate keeps it hidden and its own timer clears the state.
        if (hud.phase === 'finished') {
            promoteWinnerBannerIfReady();
            isCardCollapsed.value = !!(pendingWinner || winnerBanner.value.active);
        }
    }

    return {
        finishBanner,
        jumpBanner,
        winnerBanner,
        isCardCollapsed,
        track(hud) {
            trackLocalFinish(hud);
            trackLocalJump(hud);
            trackTournamentWin(hud);
        },
        isFinishBannerUp: () => finishBanner.value.active,
        stop() {
            clearTimeout(finishTimer);
            clearTimeout(jumpTimer);
            clearTimeout(winnerTimer);
        },
    };
}
