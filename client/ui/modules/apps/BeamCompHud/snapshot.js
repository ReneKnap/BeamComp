// What the race HUD derives from one BeamCompHudUpdate push, in the order the Angular HUD derived it. RaceHud.vue
// runs normaliseLists and deriveLive, then the banner tracking (banners.js), then deriveCards, because the
// provisional card waits for the finish banner that tracking may have just put up.
//
// The derived fields are written onto the push object itself, as the Angular handler wrote them onto its scope's
// copy. That object is this push's own (GE's payload, decoded fresh for every trigger) and is never read again
// once the next push arrives, so nothing is shared, and the derivation allocates exactly what Angular's did.

import { asArray } from '../BeamCompShared/lists.js';
import {
    computeSizeBucket,
    findLocalEntry,
    qualiBoard,
    qualiQueueSorted,
    windowLiveEntries,
} from './standings.js';

// What the HUD shows before its first push and for a push without data.
export function emptySnapshot() {
    return { active: false, entries: [] };
}

// The three list fields of the snapshot, normalised before anything reads them (CLAUDE.md "An empty Lua list
// arrives in JavaScript as {}"). `entries` is the one that fired: it is empty for the whole abort window of a race
// started while another runs, and GE pushes about four times a frame while that lasts. The sub-tables GE relays
// opaquely (championship, tournament, quali, analysis, sectorBar) are NOT touched: their lists are only walked by
// v-for, which walks a {} without complaint, and reaching into them here would mean knowing a shape this handler
// is deliberately blind to.
export function normaliseLists(hud) {
    hud.entries = asArray(hud.entries);
    hud.qualiQueue = asArray(hud.qualiQueue);
    // Absent means "bind `entries` unchanged" (GE sends nil when nothing is re-ranked), and an empty array is
    // truthy, so deriveCards tests for rows, not for presence.
    hud.provisionalEntries = asArray(hud.provisionalEntries);
}

// The live board's rows with their flash flags, the local entry, and the qualifying boards.
export function deriveLive(hud, flash) {
    if (hud.phase === 'finished') {
        flash.reset();
    } else {
        flash.track(hud.entries);
    }
    hud.liveEntries = windowLiveEntries(hud.entries);
    for (const entry of hud.liveEntries) {
        entry.flash = flash.isFlashing(entry.id);
    }
    hud.localEntry = findLocalEntry(hud.entries);
    // The circuit quali ranks the field by best lap (ADR-0041); the staged sprint quali shows its holding queue
    // (ADR-0044).
    if (hud.phase === 'qualifying') {
        if (hud.qualiStaged) {
            hud.qualiQueueSorted = qualiQueueSorted(hud.qualiQueue);
        } else {
            hud.qualiBoard = qualiBoard(hud.entries);
        }
    }
}

// The cards and the board density. The provisional card (a finished or DNF'd player viewing the standings while
// the race runs) hides the live corner regions while it is up, so this one flag drives both, and the finish banner
// holds it back until it fades: a finisher first sees FINISHED, then the card. The card is a result view, so it
// ranks with the F1 jump-start penalty applied (ADR-0043) from the rows GE re-ranked; without those (no F1 start,
// nobody jumped) it binds the live rows. The live corner board keeps binding `entries` either way.
export function deriveCards(hud, isFinishBannerUp) {
    hud.provisionalShown = !!(hud.provisionalAvailable && hud.provisionalOpen
        && !hud.analysisOpen && !isFinishBannerUp);
    hud.provisionalRows = hud.provisionalEntries.length ? hud.provisionalEntries : hud.entries;
    hud.sizeBucket = computeSizeBucket(hud.phase === 'finished' ? hud.entries : hud.liveEntries);
}
