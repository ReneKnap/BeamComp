// The Tournament section's link to the formats the server runs (ADR-0040 championship, ADR-0042 class-drop; both ride
// Confirm since the ADR-0037 amendment 2026-11-11). Every setting of the section waits in the form and goes out inside
// the race request; nothing here sends a command on pick, blur or Enter. The two Reset buttons are the exception: they
// restart what RUNS, with its own settings. The Status rows read the broadcasts; the form follows them only through
// syncFromServer, which never overwrites a pending edit.

import { reactive, shallowRef } from 'vue';
import { callInit } from '../BeamCompShared/ge.js';
import { asArray } from '../BeamCompShared/lists.js';
import { buildFormat, classModels, classRowOf, classSpecOf, sameData } from './form.js';

export function createFormats({ panel, hooks }) {
    const formats = reactive({
        // The latest broadcasts, kept whole.
        championship: shallowRef({ active: false }),
        tournament: shallowRef({ active: false }),
        // Whether GE has told this panel each format's state at least once. Until then `active` reads false whatever
        // the server runs, so the section cannot be lined up with it yet.
        heard: { championship: false, tournament: false },
    });

    function isHeard() {
        return formats.heard.championship && formats.heard.tournament;
    }

    // The format the server runs, in buildFormat's shape, so "the form asks for what runs" is one compare.
    function serverFormat() {
        const championship = formats.championship || {};
        if (championship.active) {
            return {
                mode: 'championship', preset: championship.preset, order: championship.order,
                qualiMinutes: championship.qualiMinutes,
            };
        }
        const tournament = formats.tournament || {};
        if (tournament.active) {
            return {
                mode: 'classdrop', classes: asArray(tournament.classes).map(classSpecOf),
                order: tournament.order || 'random',
            };
        }
        return { mode: 'off' };
    }

    // Writes a server format into the section exactly as the server states it, so the section equals the new base
    // afterwards. Off switches only the mode: the other two keep what the admin last set there.
    function seedFormat(format) {
        const { form } = panel;
        form.tourMode = format.mode;
        if (format.mode === 'championship') {
            form.champPreset = format.preset;
            form.champOrder = format.order;
            // null, not undefined, for a length the broadcast does not name: JSON drops an undefined field, and the
            // restore would refill the fresh default, a change nobody made, after every reopen.
            form.champQualiMinutes = format.qualiMinutes === undefined ? null : format.qualiMinutes;
        } else if (format.mode === 'classdrop') {
            form.tourClasses = format.classes.map(classRowOf);
            form.tourOrder = format.order;
            panel.prefetchConfigs(classModels(form.tourClasses));
        }
    }

    // Lines the section up with the running format WITHOUT overwriting a pending edit. form.tourBase names the server
    // format the section last matched (null = never = off). When the server moved on, the section follows only if it
    // still equals that base, and the base moves on either way. Waits for the restore and both broadcasts, so it never
    // compares freshForm() against a format it has not heard.
    function syncFromServer() {
        if (!panel.autosaveArmed || !isHeard()) {
            return;
        }
        const { form } = panel;
        const server = serverFormat();
        const base = form.tourBase || { mode: 'off' };
        if (sameData(server, base)) {
            return;
        }
        if (sameData(buildFormat(form), base)) {
            seedFormat(server);
        }
        form.tourBase = server;
    }

    // Reset points / Reset progress: the server rebuilds the restart from its own state, so nothing pending rides along.
    function restartChampionship() {
        callInit('championship_cmd', JSON.stringify({ action: 'restart' }));
    }

    function restartTournament() {
        callInit('tournament_cmd', JSON.stringify({ action: 'restart' }));
    }

    hooks.on('BeamCompChampionship', payload => {
        formats.championship = payload || { active: false };
        formats.heard.championship = true;
        syncFromServer();
    });

    hooks.on('BeamCompTournament', payload => {
        formats.tournament = payload || { active: false };
        formats.heard.tournament = true;
        syncFromServer();
    });

    return Object.assign(formats, { isHeard, syncFromServer, restartChampionship, restartTournament });
}
