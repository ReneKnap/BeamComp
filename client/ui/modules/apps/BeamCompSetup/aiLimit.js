// The vehicle restrictions on the AI lineup (feature ai-cars-follow-vehicle-limit, ADR-0036 amendment 2026-11-09,
// ADR-0066). The lineup holds each driver's OWN car. While the vehicle limit or the car list does not allow it he
// races another one, and GE picks it with the one rule Confirm and the spawn use too (race/ai.lua limit_lineup), so
// this panel never chooses a car itself: it asks, and draws the answer. The answer is not part of the form: never
// saved, never restored, never sent.
//
// The question is a watcher, the one kind of live behaviour a watcher may carry: it only asks, and its answer only
// paints, so re-firing on a preset load or a UI reload is exactly right (a restored lineup must show its swaps).

import { onBeforeUnmount, shallowRef, watch } from 'vue';
import { callInit } from '../BeamCompShared/ge.js';
import { asArray } from '../BeamCompShared/lists.js';
import { toJson } from './form.js';

// How long after the last change to the lineup or the limit the panel asks GE (ms). It only bounds how far the
// preview trails a keystroke in a limit field.
const LIMIT_PREVIEW_DELAY = 250;

// The panel's own names for the bounds of a vehicle limit, keyed by the axis names GE's preview uses.
const LIMIT_AXIS_LABELS = { maxhp: 'Max hp', maxpwr: 'Max hp/kg', minkg: 'Min kg', maxkg: 'Max kg' };

export function createLimitPreview({ panel, hooks }) {
    // name -> the preview record of a driver whose own car may not race. GE lists only those drivers.
    const preview = shallowRef({ byName: {} });
    let token = 0;
    let timer = null;

    // The question for the current form, or null when there is nothing to ask: AI off, no lineup, or a class-drop set
    // for the race (the classes decide the AI cars then). The form's mode, not the running one: it is what the next
    // Confirm runs.
    function previewRequest() {
        const { form } = panel;
        const roster = form.aiRoster || [];
        if (!form.aiEnabled || !roster.length || form.tourMode === 'classdrop') {
            return null;
        }
        const spec = panel.roster.rosterRollSpec();
        spec.entries = roster.map(entry => ({ name: entry.name, car: entry.car || '' }));
        return spec;
    }

    function cancelPreview() {
        if (timer) {
            clearTimeout(timer);
            timer = null;
        }
    }

    // A reply still in flight answers a question the panel no longer asks: last request wins.
    function askAgain(json) {
        cancelPreview();
        token += 1;
        if (!json) {
            preview.value = { byName: {} };
            return;
        }
        const askedToken = token;
        timer = setTimeout(() => {
            timer = null;
            const request = JSON.parse(json);
            request.token = askedToken;
            callInit('limit_ai_lineup', JSON.stringify(request));
        }, LIMIT_PREVIEW_DELAY);
    }

    watch(() => {
        const request = previewRequest();
        return request ? toJson(request) : '';
    }, askAgain, { immediate: true });

    hooks.on('BeamCompAiLimit', payload => {
        if (!payload || payload.token !== token) {
            return;
        }
        const byName = {};
        asArray(payload.entries).forEach(entry => {
            if (entry && entry.name) {
                byName[entry.name] = {
                    origin: entry.origin || '',
                    car: entry.car,
                    carLabel: entry.carLabel,
                    typeLabel: entry.typeLabel,
                    originLabel: entry.originLabel,
                    picture: entry.picture,
                    breaks: asArray(entry.breaks),
                    unmet: !!entry.unmet,
                };
            }
        });
        preview.value = { byName };
    });

    onBeforeUnmount(cancelPreview);

    // This driver's record while his own car may not race, else null. A record for a car the row no longer holds is
    // ignored: the answer to the newer question is on its way.
    function limitOf(entry) {
        const record = entry && entry.name ? preview.value.byName[entry.name] : null;
        return record && record.origin === (entry.car || '') ? record : null;
    }

    function swapOf(entry) {
        const record = limitOf(entry);
        return record && !record.unmet ? record : null;
    }

    function limitSwapped(entry) {
        return !!swapOf(entry);
    }

    // Why a driver's own car may not race: "over Max hp, Max kg" for the vehicle limit, 'not on the list "Street"'
    // for the car list, both when it is both. The list is the one the form names, the one the preview was asked with.
    function limitReasonText(record) {
        const caps = record.breaks.filter(axis => axis !== 'list');
        const parts = [];
        if (caps.length) {
            parts.push(`over ${caps.map(axis => LIMIT_AXIS_LABELS[axis] || axis).join(', ')}`);
        }
        if (record.breaks.includes('list')) {
            parts.push(`not on the list "${panel.form.carList}"`);
        }
        return parts.join(', ');
    }

    // The car and type a driver RACES, which the collapsed row shows. The editor's dropdowns keep the own car.
    function raceCarLabel(entry) {
        const record = swapOf(entry);
        return record ? record.carLabel : panel.roster.rosterCarLabel(entry);
    }

    function raceTypeLabel(entry) {
        const record = swapOf(entry);
        return record ? record.typeLabel : panel.roster.rosterConfigLabel(entry);
    }

    // The picture beside raceCarLabel, or undefined.
    function raceCarPicture(entry) {
        const record = swapOf(entry);
        return record ? record.picture : panel.roster.rosterCarPicture(entry);
    }

    function ownCarText(entry) {
        const record = limitOf(entry);
        return record ? `${record.originLabel} (${limitReasonText(record)})` : '';
    }

    function raceCarText(entry) {
        const record = swapOf(entry);
        if (!record) {
            return '';
        }
        if (!record.typeLabel || record.typeLabel === 'stock') {
            return record.carLabel;
        }
        return `${record.carLabel} - ${record.typeLabel}`;
    }

    function noFitText(entry) {
        const record = limitOf(entry);
        return record ? `${limitReasonText(record)}, no car fits` : '';
    }

    function swapPhrase(swapped, isListed) {
        if (isListed) {
            return swapped === 1
                ? '1 AI car is not allowed by the vehicle restrictions and is swapped for one that is.'
                : `${swapped} AI cars are not allowed by the vehicle restrictions and are swapped for ones that `
                    + 'are.';
        }
        return swapped === 1
            ? '1 AI car is over the vehicle limit and is swapped for one that fits.'
            : `${swapped} AI cars are over the vehicle limit and are swapped for ones that fit.`;
    }

    // The one line under "AI lineup" that says the restrictions swap cars, so a collapsed lineup cannot hide it. A swap
    // the car list takes part in says "vehicle restrictions", one by the caps alone "vehicle limit".
    function note() {
        let swapped = 0;
        let unmet = 0;
        let isListed = false;
        (panel.form.aiRoster || []).forEach(entry => {
            const record = limitOf(entry);
            if (record && record.breaks.includes('list')) {
                isListed = true;
            }
            if (record && record.unmet) {
                unmet += 1;
            } else if (record) {
                swapped += 1;
            }
        });
        const parts = [];
        if (swapped) {
            parts.push(swapPhrase(swapped, isListed));
        }
        if (unmet) {
            parts.push(`No car meets the vehicle ${isListed ? 'restrictions' : 'limit'}, so `
                + (unmet === 1 ? '1 AI keeps its car.' : `${unmet} AI keep their cars.`));
        }
        return parts.join(' ');
    }

    // The record of the explicit AI car when the restrictions swap it, else null: the AI car head then says so.
    function aiCarRestriction() {
        const car = panel.form.aiCar;
        if (!car || car === 'random' || car === 'host') {
            return null;
        }
        const records = (panel.form.aiRoster || []).map(limitOf);
        return records.find(record => record && record.origin === car) || null;
    }

    return {
        limitOf, limitSwapped, raceCarLabel, raceTypeLabel, raceCarPicture, ownCarText, raceCarText, noFitText, note,
        aiCarRestriction,
    };
}
