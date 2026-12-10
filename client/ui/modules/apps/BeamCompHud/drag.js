// The drag race's view (ADR-0067). GE pushes raw numbers on `hud.drag` (init.lua M.drag.snapshot); the view is
// built once per push here, so the templates only bind. Times are seconds to the thousandth, speeds m/s shown in
// km/h or mph by the game's own unit setting. Ported from the Angular HUD (app.js) with the same output for every
// input it knew (tests/hud.checks.mjs); the `afk` result came after the port.

import { asArray } from '../BeamCompShared/lists.js';
import { isSet } from './format.js';

// `afk`: a run that gained no ground for 30 s (ADR-0067 amendment 2026-12-10).
const DRAG_RESULT_TEXT = { win: 'Win', loss: 'Loss', red: 'Red light', time: 'Time', noTime: 'No time', afk: 'AFK' };

export function dragSeconds(s) {
    return isSet(s) ? s.toFixed(3) : '--';
}

export function dragSpeed(v, imperial) {
    if (!isSet(v)) {
        return '--';
    }
    return imperial ? `${(v * 2.23694).toFixed(1)} mph` : `${(v * 3.6).toFixed(1)} km/h`;
}

// The tree columns of the heat on the strip: one per car, its ambers and green following the lights unless that
// car has a red light, which stays lit.
export function dragTreeColumns(heat, lights) {
    return asArray(heat.entrants).map(e => ({
        name: e.name,
        lane: e.laneName || '',
        mine: !!e.mine,
        amber: !e.red && lights === 'amber',
        green: !e.red && lights === 'green',
        red: !!e.red,
    }));
}

// The timeslip of a decided heat: R/T, then the timers in their own order, then (off a strip, where no timer is
// the finish) the Finish ET, then each car's result. A mark the route never reaches stays '--'.
export function dragTimeslip(heat, timers, imperial, finishTimer) {
    const cars = asArray(heat.entrants);
    const runOf = e => e.run || {};
    const rows = [{ label: 'R/T', cells: cars.map(e => dragSeconds(runOf(e).rt)) }];
    for (const t of timers) {
        if (t.kind === 'distance' && t.distance >= 0.5) {
            rows.push({ label: t.short || t.label, cells: cars.map(e => dragSeconds((runOf(e).splits || {})[t.id])) });
        } else if (t.kind === 'speed') {
            rows.push({ label: t.label, cells: cars.map(e => dragSpeed((runOf(e).speeds || {})[t.id], imperial)) });
        }
    }
    if (!finishTimer) {
        rows.push({ label: 'Finish', cells: cars.map(e => dragSeconds(runOf(e).et)) });
    }
    return {
        label: heat.label,
        names: cars.map(e => e.name),
        rows,
        results: cars.map(e => ({ text: DRAG_RESULT_TEXT[e.result] || '', kind: e.result || '' })),
    };
}

// The bracket as text lines per round: "A vs B" with the winner marked, and under a decided heat that was raced
// one "<name> out" line per driver who did not win it. A free pass reads "A, no opponent, advances", and one whose
// drivers have all left "No driver left, nobody advances" (feature drag-race-mode round 5: the owner read "bye"
// as knocked out).
export function dragRounds(bracket) {
    return asArray(bracket.rounds).map(round => ({
        label: round.label,
        heats: asArray(round.heats).map(heat => {
            const cars = asArray(heat.entrants);
            const names = cars.map(e => e.name);
            const hasWinner = isSet(heat.winner);
            let winner = null;
            for (const e of cars) {
                if (hasWinner && String(e.id) === String(heat.winner)) {
                    winner = e.name;
                }
            }
            const wasRaced = !!heat.done && !heat.bye;
            const out = wasRaced
                ? cars.filter(e => !hasWinner || String(e.id) !== String(heat.winner)).map(e => e.name)
                : [];
            const freePass = names[0] ? `${names[0]}, no opponent, advances` : 'No driver left, nobody advances';
            return {
                text: heat.bye ? freePass : names.join(' vs '),
                winner: heat.bye ? null : winner,
                out,
                current: !!heat.current,
                done: !!heat.done,
            };
        }),
    }));
}

// `slipState` is the HUD's own {page, closedSeq}: page -1 shows the latest decided heat, 0.. the driver's own slips
// newest first; closedSeq is the latest heat the driver closed. The slip stands until he closes it or his own next
// heat goes onto the strip; a newer heat brings it back (ADR-0067 amendment 2026-11-15).
export function buildDragView(drag, slipState) {
    const lights = drag.lights || 'dark';
    const heat = drag.heat || null;
    const view = {
        title: drag.title, heat: null, holdHint: false, slip: null, rounds: [], qual: [],
        roundCount: 0, champion: null, ownRunning: false, slipClosed: false, ownCount: 0, page: -1,
    };
    if (heat) {
        const columns = dragTreeColumns(heat, lights);
        view.heat = { label: heat.label, columns };
        view.ownRunning = !heat.done && columns.some(c => c.mine);
        view.holdHint = view.ownRunning && lights !== 'green' && columns.some(c => c.mine && !c.red);
    }
    const own = asArray(drag.own);
    view.ownCount = own.length;
    view.page = Math.min(slipState.page, own.length - 1);
    const shown = view.page >= 0 ? own[view.page] : drag.last;
    view.latestSeq = drag.last ? drag.last.heat : null;
    view.slipClosed = view.page < 0 && slipState.closedSeq !== null && slipState.closedSeq === view.latestSeq;
    // The latest heat is often the driver's own newest: paging then skips that copy.
    view.latestIsOwn = own.length > 0 && view.latestSeq !== null && own[0].heat === view.latestSeq;
    const oldest = own.length - 1;
    view.canOlder = view.page < oldest && !(view.page < 0 && view.latestIsOwn && oldest === 0);
    view.canNewer = view.page >= 0;
    if (shown && !view.ownRunning && !view.slipClosed) {
        view.slip = dragTimeslip(shown, asArray(drag.timers), !!drag.imperial, drag.finishTimer);
    }
    if (drag.bracket) {
        view.rounds = dragRounds(drag.bracket);
        view.qual = asArray(drag.bracket.qual).map(q => ({
            name: q.name,
            time: isSet(q.et) ? dragSeconds(q.et) : (q.ran ? 'No time' : ''),
        }));
        view.roundCount = drag.bracket.roundCount || 0;
        view.champion = drag.bracket.champion;
    }
    return view;
}

// The round a driver reached, for the drag results card: "Winner", "Final", "Semifinal", "Round n".
export function dragReached(entry, view) {
    const round = entry.dragRound || 0;
    const count = view ? view.roundCount : 0;
    if (round === 0 || count === 0) {
        return '--';
    }
    if (entry.position === 1 && isSet(view.champion) && round === count) {
        return 'Winner';
    }
    if (round === count) {
        return 'Final';
    }
    if (round === count - 1) {
        return 'Semifinal';
    }
    return `Round ${round}`;
}

// The paging of the timeslip arrows: one step older (+1) or newer (-1), skipping the copy of the latest heat when
// it is the driver's own newest, clamped to the slips there are.
export function steppedSlipPage(view, page, step) {
    let next = page + step;
    if (next === 0 && view.latestIsOwn) {
        next += step;
    }
    return Math.max(-1, Math.min(view.ownCount - 1, next));
}
