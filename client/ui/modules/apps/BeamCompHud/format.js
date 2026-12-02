// How the race HUD writes times, gaps and counts. Pure functions, ported from the Angular HUD (app.js) with the
// same output for every input; the harness compares the two (tests/hud.pure.test.mjs).

// Whether a value is there at all: anything but null and undefined. The HUD's "has GE sent it" test, which the
// Angular templates wrote as `!= null`.
export function isSet(value) {
    return value !== null && value !== undefined;
}

// A string built the way the Angular templates' `+` built it: an undefined part is skipped ('CP ' + undefined + '/8'
// read "CP /8" there) while null still reads "null", where a template literal would print "undefined". For the texts
// and class names the templates compose from fields GE may leave out.
export function joinDefined(...parts) {
    return parts.filter(part => part !== undefined).map(String).join('');
}

// Race time in seconds -> "m:ss.cs" (e.g. 83.4 -> "1:23.40"); placeholder when not a number.
export function formatTime(t) {
    if (typeof t !== 'number') {
        return '--:--';
    }
    const m = Math.floor(t / 60);
    const s = t - m * 60;
    return `${m}:${s < 10 ? '0' : ''}${s.toFixed(2)}`;
}

// Signed delta in seconds -> "+S.cs" under 60 s, "+M:SS.cs" from 60 s; placeholder when not a number. Negative
// deltas are not expected from the server sort order, but the sign is kept if any do appear.
export function formatDelta(s) {
    if (typeof s !== 'number') {
        return '--';
    }
    const sign = s < 0 ? '-' : '+';
    const abs = Math.abs(s);
    if (abs < 60) {
        return `${sign}${abs.toFixed(2)}`;
    }
    const m = Math.floor(abs / 60);
    const rest = abs - m * 60;
    return `${sign}${m}:${rest < 10 ? '0' : ''}${rest.toFixed(2)}`;
}

// F1 start reaction (ADR-0043): seconds from lights-out to first movement, signed. "+0.31s" is a launch reaction,
// "-0.80s" a jump that early; "--" until the car has moved, and in a race without the F1 start.
export function formatReaction(s) {
    if (typeof s !== 'number') {
        return '--';
    }
    return `${s >= 0 ? '+' : ''}${s.toFixed(2)}s`;
}

// The live board's interval cell. A DNF driver shows "DNF (CP x/y)" like the provisional and results cards.
// Otherwise the time gap to the row's reference (self, the car ahead or the leader, by the REL mode), led by the
// checkpoint gap when the two are at least one completed checkpoint apart: "+1 CP (+12.30)". The frozen
// shared-crossing gap (ADR-0015) is misleadingly small then, which is why the CP gap leads. Both are signed: a
// reference ahead reads negative. A finisher keeps its frozen end gap here; its check mark sits on the name.
export function formatInterval(e) {
    if (e.dnf) {
        return `DNF (CP ${e.checkpoint}/${e.count})`;
    }
    if (typeof e.cpInterval === 'number' && Math.abs(e.cpInterval) >= 1) {
        const cp = `${e.cpInterval < 0 ? '-' : '+'}${Math.abs(e.cpInterval)} CP`;
        return typeof e.interval === 'number' ? `${cp} (${formatDelta(e.interval)})` : cp;
    }
    return formatDelta(e.interval);
}

// The provisional card's gap cell: the gap to the leader, led by the checkpoint gap when the row is at least one
// completed checkpoint behind: "+1 CP (+12.30)". P1 and rows on the leader's checkpoint show the plain time.
export function formatLeaderGap(e) {
    if (typeof e.cpGap === 'number' && Math.abs(e.cpGap) >= 1) {
        const cp = `${e.cpGap < 0 ? '-' : '+'}${Math.abs(e.cpGap)} CP`;
        return typeof e.gap === 'number' ? `${cp} (${formatDelta(e.gap)})` : cp;
    }
    return formatDelta(e.gap);
}

// The REL toggle's label for the interval reference mode.
export function intervalLabel(mode) {
    if (mode === 'leader') {
        return 'LEADER';
    }
    if (mode === 'ahead') {
        return 'AHEAD';
    }
    return 'SELF';
}

// Unsigned time in seconds for the analysis tables and the sector split: "S.cs" under 60 s, "M:SS.cs" from 60 s
// (a long lap segment can exceed a minute). Placeholder when not a number.
export function formatSeconds(s) {
    if (typeof s !== 'number') {
        return '--';
    }
    if (s < 60) {
        return s.toFixed(2);
    }
    const m = Math.floor(s / 60);
    const rest = s - m * 60;
    return `${m}:${rest < 10 ? '0' : ''}${rest.toFixed(2)}`;
}

// Accumulated raced time in seconds -> "h:mm:ss" past an hour, else "m:ss"; placeholder when not a positive
// number. For the Driver and Track totals, which can span many runs.
export function formatDuration(t) {
    if (typeof t !== 'number' || t <= 0) {
        return '--';
    }
    const total = Math.floor(t);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    const ss = `${s < 10 ? '0' : ''}${s}`;
    if (h > 0) {
        return `${h}:${m < 10 ? '0' : ''}${m}:${ss}`;
    }
    return `${m}:${ss}`;
}

// Whole remaining seconds -> "M:SS" (GE pushes ceiled seconds, so centiseconds would only ever read .00); empty
// when not a number. Named for the staging countdown it was written for, which is gone (ADR-0021 amendment); the
// quali clock, the finish-lap grace and the quali-to-race settle timers all read this way.
export function formatStaging(t) {
    if (typeof t !== 'number') {
        return '';
    }
    const total = Math.max(0, Math.ceil(t));
    const m = Math.floor(total / 60);
    const s = total - m * 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
}

// Bare seconds for the AFK cutoff addendum ("AFK in 7", feature standings-afk-cutoff-counter). Ceil, not round:
// 7 means "within the next 7 seconds", and rounding would print a 0 half a second before the cutoff. Never below
// 0: the number ticks down locally between two server edges and can run out before the server takes it back, and
// a count of -1 would be a promise about the past.
export function formatAfk(t) {
    if (typeof t !== 'number') {
        return '';
    }
    return Math.max(0, Math.ceil(t));
}

// An analysis delta cell (ADR-0028): the signed delta, or a placeholder.
export function deltaCell(d) {
    return typeof d === 'number' ? formatDelta(d) : '--';
}

// Its colour: green faster, red slower, none for zero or no number.
export function deltaClass(d) {
    if (typeof d !== 'number' || d === 0) {
        return '';
    }
    return d < 0 ? 'bc-delta-neg' : 'bc-delta-pos';
}

// A Driver-table cell by its row kind (ADR-0030): a plain count, an accumulated duration, or a lap/total time. A
// missing time renders a placeholder, a missing count 0.
export function metricCell(value, kind) {
    if (kind === 'count') {
        return isSet(value) ? value : 0;
    }
    if (kind === 'duration') {
        return formatDuration(value);
    }
    return isSet(value) ? formatTime(value) : '--';
}
