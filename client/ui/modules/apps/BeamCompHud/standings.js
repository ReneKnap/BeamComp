// The race HUD's standings logic: which rows the live board shows, how dense it is drawn, the qualifying boards
// and their cells, and the position-gain flash. Pure functions ported from the Angular HUD (app.js) with the same
// output for every input (tests/hud.pure.test.mjs), plus the flash, which keeps its own timers.

import { formatTime, isSet } from './format.js';

// Live board row cap: the leader plus a slice around the local player (windowLiveEntries). The finished results
// card is exempt and renders the whole field.
const MAX_LIVE_ROWS = 7;

// How long a row that gained a position flashes (ms).
const FLASH_MS = 2000;

// Content-density bucket for the rows on screen. The app frame belongs to BeamNG's layout system and does not grow
// with content, so the board shrinks font and padding as the shown field, lap count or checkpoint count climbs. A
// tier is chosen only when every dimension fits its limits, otherwise the next denser tier.
export function computeSizeBucket(entries) {
    const rows = entries || [];
    let maxLap = 0;
    let maxCount = 0;
    for (const entry of rows) {
        if (entry.lapCount > maxLap) {
            maxLap = entry.lapCount;
        }
        if (entry.count > maxCount) {
            maxCount = entry.count;
        }
    }
    if (rows.length <= 4 && maxLap <= 3 && maxCount <= 10) {
        return 'normal';
    }
    if (rows.length <= 8 && maxLap <= 10 && maxCount <= 20) {
        return 'compact';
    }
    return 'dense';
}

// The qualifying board (ADR-0041): the live classification ranked by best lap, fastest on pole. Drivers without a
// valid lap fall to the back in their live standings order, most checkpoints first, the order the server's
// classification uses for them. Display only: the server sets the grid from the same metrics.
export function qualiBoard(entries) {
    const list = (entries || []).slice();
    list.sort((a, b) => {
        const hasTimeA = typeof a.bestLap === 'number';
        const hasTimeB = typeof b.bestLap === 'number';
        if (hasTimeA && hasTimeB) {
            return a.bestLap - b.bestLap;
        }
        if (hasTimeA !== hasTimeB) {
            return hasTimeA ? -1 : 1;
        }
        return (a.position || 0) - (b.position || 0);
    });
    return list;
}

// The staged sprint quali's holding-queue board (ADR-0044): the server-assigned position first (the staged or
// running driver, then the queue), the drivers already done (no position) at the back by slot. Display only.
export function qualiQueueSorted(rows) {
    const list = (rows || []).slice();
    list.sort((a, b) => {
        const hasPositionA = typeof a.position === 'number';
        const hasPositionB = typeof b.position === 'number';
        if (hasPositionA && hasPositionB) {
            return a.position - b.position;
        }
        if (hasPositionA !== hasPositionB) {
            return hasPositionA ? -1 : 1;
        }
        return (a.slot || 0) - (b.slot || 0);
    });
    return list;
}

// The local driver's staged-quali status line from his own queue row. Uses `queuePos`, the 1-based place in the
// WAITING line only (1 = truly next to the ramp), never `position`, which counts the staged driver first and read
// the second waiter as "next" while the ramp was free (the recover-requeue "you're next" bug).
export function qualiStatusText(mine) {
    if (!mine) {
        return '';
    }
    if (mine.status === 'running') {
        return 'On your run';
    }
    if (mine.status === 'staged') {
        return 'At the line - get ready';
    }
    if (mine.status === 'done') {
        return 'Run complete';
    }
    if (mine.queuePos === 1) {
        return "You're next";
    }
    if (typeof mine.queuePos === 'number') {
        return `Queued - ${mine.queuePos - 1} ahead`;
    }
    return 'Queued';
}

// "CP x/y", or "CP x" when the denominator is not known.
function checkpointCell(cp, total) {
    return total === null ? `CP ${cp}` : `CP ${cp}/${total}`;
}

// One lap's checkpoint count as a denominator, or null when GE did not send a usable one.
function perLapTotal(cpsPerLap) {
    return typeof cpsPerLap === 'number' && cpsPerLap > 0 ? cpsPerLap : null;
}

// The time cell of a staged-quali board row (ADR-0044): the best complete run time when there is one (the
// grid-setting number), else checkpoint progress CP x/y against the run's total, CP x while the total is unknown.
export function qualiRowTime(r) {
    if (!r) {
        return '--';
    }
    if (typeof r.best === 'number') {
        return formatTime(r.best);
    }
    const total = typeof r.cpTotal === 'number' ? r.cpTotal : null;
    return checkpointCell(typeof r.cp === 'number' ? r.cp : 0, total);
}

// The time cell of a circuit-quali board row: the best lap once there is one, else CP x/y where y is ONE lap's
// checkpoint count (hud.qualiCpsPerLap, client-local: the server count is the whole unbounded quali plan). CP x
// when the per-lap count is not known.
export function qualiLapCell(e, cpsPerLap) {
    if (!e) {
        return '--';
    }
    if (typeof e.bestLap === 'number') {
        return formatTime(e.bestLap);
    }
    return checkpointCell(typeof e.checkpoint === 'number' ? e.checkpoint : 0, perLapTotal(cpsPerLap));
}

// The Best cell of a quali RESULTS row (feature quali-results-cp-progress), mirroring the live boards: the time
// when there is one, else CP x/y. A staged row carries its run total (cpTotal), a circuit row has none and takes
// one lap's checkpoints; CP x when neither is known. Rows are the server's quali.snapshot() classification
// (ADR-0041), so a version mix that drops a field degrades to the fallback, never to a crash.
export function qualiResultCell(r, cpsPerLap) {
    if (!r) {
        return '--';
    }
    if (typeof r.time === 'number') {
        return formatTime(r.time);
    }
    const total = typeof r.cpTotal === 'number' ? r.cpTotal : perLapTotal(cpsPerLap);
    return checkpointCell(typeof r.cp === 'number' ? r.cp : 0, total);
}

// The local player's entry: the one GE flagged `isLocal` (by slot, never by name), or null. Taken from the full
// field, not the windowed rows, so the header, the time block and the results bind to it even when the local
// player is outside the live window.
export function findLocalEntry(entries) {
    if (!entries) {
        return null;
    }
    return entries.find(entry => entry.isLocal) || null;
}

// The live board at a fixed height: the leader pinned on the top row plus a slice around the local player (2
// ahead, self, 3 behind). Near an edge the slice slides to stay full, so a front-runner still sees P1..P7. Fields
// up to MAX_LIVE_ROWS are shown whole.
export function windowLiveEntries(entries) {
    if (!entries || entries.length <= MAX_LIVE_ROWS) {
        return entries || [];
    }
    const rowsBehind = 3;
    const localIndex = Math.max(0, entries.findIndex(entry => entry.isLocal));
    const maxStart = entries.length - MAX_LIVE_ROWS;
    const start = Math.min(Math.max(localIndex - (MAX_LIVE_ROWS - 1 - rowsBehind), 0), maxStart);
    const slice = entries.slice(start, start + MAX_LIVE_ROWS);
    if (start > 0) {
        slice[0] = entries[0];
    }
    return slice;
}

// Position-gain flash state (live board only): the previous rank per stable row id, the rows flashing and their
// timers. Tracked over the full field, not the windowed rows, so a row scrolling in and out of the window never
// false-flashes. Not reactive on purpose: a row's `flash` flag is set at the push, so a timer running out shows at
// the next push, one frame later, exactly as in the Angular HUD.
export function createPositionFlash() {
    let previousPosition = {};
    let flashing = {};
    let timers = {};

    function clearTimers() {
        for (const id of Object.keys(timers)) {
            clearTimeout(timers[id]);
        }
        timers = {};
    }

    return {
        // A row that improved its rank against the last push flashes; a row without a known rank (a mid-race
        // join, the first push) only establishes it.
        track(entries) {
            for (const entry of entries) {
                if (!entry.id) {
                    continue;
                }
                const last = previousPosition[entry.id];
                if (isSet(last) && entry.position < last) {
                    flashing[entry.id] = true;
                    clearTimeout(timers[entry.id]);
                    timers[entry.id] = setTimeout(() => {
                        flashing[entry.id] = false;
                        delete timers[entry.id];
                    }, FLASH_MS);
                }
                previousPosition[entry.id] = entry.position;
            }
        },
        isFlashing: id => !!flashing[id],
        reset() {
            clearTimers();
            previousPosition = {};
            flashing = {};
        },
        clearTimers,
    };
}
