// The AI route line of a custom track (ADR-0069 amendment 2026-12-05): which stretches the AI drive straight because no
// road reaches there, for what Confirm would send now (raceRequest: the race, its direction and mode, the picked
// route). GE decides with the one rule the race start uses (init.lua M.tracks.route_decision); this panel only asks and
// shows the answer, which is never saved, restored or sent.
//
// The question is a watcher that only asks, like aiLimit.js: re-firing on a preset load or a UI reload asks again,
// which is right. Without a custom track or without AI in the race it asks nothing.

import { onBeforeUnmount, shallowRef, watch } from 'vue';
import { callInit } from '../BeamCompShared/ge.js';

// How long after the last change the panel asks GE (ms): a burst of picks costs one question.
const ROUTE_VERDICT_DELAY = 250;

export function createTrackRouteVerdict({ panel, hooks }) {
    const text = shallowRef('');
    let token = 0;
    let timer = null;

    // The question for the current form as JSON, or '' when there is none.
    function question() {
        const race = panel.customRace();
        if (!race) {
            return '';
        }
        const { overrides } = panel.raceRequest();
        if (!overrides.ai || overrides.mode === 'drag') {
            return '';
        }
        return JSON.stringify({
            race: race.id,
            direction: overrides.direction || 'forward',
            mode: overrides.mode || '',
            trackRoute: overrides.trackRoute || '',
        });
    }

    function cancel() {
        if (timer) {
            clearTimeout(timer);
            timer = null;
        }
    }

    // A reply still in flight answers a question the panel no longer asks: last question wins.
    function ask(json) {
        cancel();
        token += 1;
        text.value = '';
        if (!json) {
            return;
        }
        const askedToken = token;
        timer = setTimeout(() => {
            timer = null;
            const request = JSON.parse(json);
            request.token = askedToken;
            callInit('track_route_verdict', JSON.stringify(request));
        }, ROUTE_VERDICT_DELAY);
    }

    watch(question, ask, { immediate: true });

    hooks.on('BeamCompTrackRoute', payload => {
        if (!payload || payload.token !== token) {
            return;
        }
        text.value = typeof payload.text === 'string' ? payload.text : '';
    });

    onBeforeUnmount(cancel);

    return { text: () => text.value };
}
