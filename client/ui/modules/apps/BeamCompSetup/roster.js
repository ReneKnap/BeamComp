// The named AI lineup (ADR-0047, live since its 2026-07-29 amendment). The lineup is a LIVE artefact, not something
// the admin creates: ticking "AI opponents" fields one, the AI-car settings and Car (all) re-roll the CARS of the
// entries that are there, the Count field resizes it on a debounce, and Roll all is the deliberate fresh field. Names,
// and with them the spawn and grid slots, change only through Roll all, a per-entry pick or roll, or a lower count.
//
// Every roll happens GE-side through the chain the spawn uses, so the shown car is the spawned car. Rolls are async:
// GE answers through the four hooks below.
//
// The live settings act on the admin's input, never on a watcher (memory setup-panel-live-field-prefer-ng-change): a
// restore replaces the form wholesale, and a watcher would re-roll the lineup the restore just brought back. Each
// control calls liveSettingChanged() after its model write, and that compares against the state already acted on.

import { markRaw, onBeforeUnmount } from 'vue';
import { callInit } from '../BeamCompShared/ge.js';
import { asArray } from '../BeamCompShared/lists.js';
import { buildRosterPolicy, modelOfCarToken, num, rosterModels } from './form.js';

// How long after the last keystroke in the AI Count field the new count applies (ms). A debounce, not a per-keystroke
// apply: typing 4 -> 12 passes through "1", and acting on that would drop eight drivers for good.
const ROSTER_COUNT_DELAY = 500;

// The panel's AI-count range applied to a readable value: 1..16, and anything that floors to 0 falls back to the fresh
// form's 4.
function clampedAiCount(value) {
    const count = Math.floor(value || 0);
    return Math.max(1, Math.min(16, count || 4));
}

function randomItem(list) {
    return list[Math.floor(Math.random() * list.length)];
}

export function createRoster({ panel, hooks }) {
    // Every roll carries a token GE echoes back; only the newest request's reply may write (last request wins). The
    // replies carry no correlation, and the panel rolls by itself on a settings change, so two can be in flight.
    let rollToken = 0;
    let repairToken = 0;
    let countTimer = null;

    function lineup() {
        return panel.form.aiRoster || [];
    }

    function rosterNames() {
        return lineup().map(entry => entry.name);
    }

    function rosterColors() {
        return lineup().map(entry => entry.color).filter(color => !!color);
    }

    // The data index of an entry, which is its spawn and grid slot. Every slot label and GE call asks this function.
    function rosterIndexOf(entry) {
        return lineup().indexOf(entry);
    }

    // The roll request's shared part: the AI car mode and axes and the player policy, mirroring what the race payload
    // relays (buildRosterPolicy), so panel rolls and the spawn cannot drift.
    function rosterRollSpec() {
        const { form } = panel;
        const spec = {
            ai: { randomTrim: !!form.aiRandomTrim, noBigCars: !!form.aiNoBigCars, bindLimit: !!form.aiBindLimit },
        };
        if (form.aiCar) {
            spec.ai.car = form.aiCar;
        }
        spec.policy = buildRosterPolicy(form, panel.data.carLists);
        return spec;
    }

    // `why` names the panel path that asked, for GE's log line only (bug ai-roster-car-roll-rerolls-all-cars).
    function sendRosterRoll(spec, why) {
        rollToken += 1;
        spec.token = rollToken;
        spec.why = why;
        callInit('roll_ai_roster', JSON.stringify(spec));
    }

    // Resolves the count field to the number that applies and writes it back, for the paths where the user has
    // finished typing. An unreadable field (blank, or 0, 99, -3, which the field's own min/max reject) answers with
    // the lineup's current length, which makes every caller a no-op; only without a lineup the fresh form's 4 applies.
    function clampAiCount() {
        const { form } = panel;
        const typed = num(form.aiCount);
        form.aiCount = typed === undefined ? lineup().length || 4 : clampedAiCount(typed);
        return form.aiCount;
    }

    // A completely fresh lineup: new names, cars and colors, replacing whatever is there.
    function rollFreshRoster(why) {
        const spec = rosterRollSpec();
        spec.count = clampAiCount();
        spec.mode = 'create';
        spec.exclude = [];
        sendRosterRoll(spec, why);
    }

    // Re-rolls the CARS of the existing entries, keeping names (and slots) and colors, in one GE call resolved per name
    // through the chain a fresh roll uses. Cars set by hand through Change… are not protected, by decision.
    function rerollRosterCars(why) {
        const names = rosterNames();
        if (!names.length) {
            return;
        }
        const spec = rosterRollSpec();
        spec.mode = 'cars';
        spec.names = names;
        sendRosterRoll(spec, why);
    }

    // Fields a lineup because AI was just enabled, but ONLY when there is none: an existing lineup is a possibly
    // hand-tuned field that a mis-click on the checkbox must not destroy.
    function fieldRosterIfEmpty(why) {
        if (!panel.form.aiEnabled || lineup().length) {
            return;
        }
        rollFreshRoster(why);
    }

    function rollAllRoster() {
        rollFreshRoster('Roll all');
    }

    // ----- The live settings -----------------------------------------------------------------------------------------
    // Six fields drive a roll: the enable checkbox, the three AI-car axes, and the player's own car (Car (all) and its
    // version), which a forced car makes binding on the lineup (ADR-0048 amendment 2026-09-28). The caps and the
    // restriction toggle feed a roll too but do not trigger one (re-rolling per keystroke would be churn), and the
    // Count field resizes instead (see below).

    function aiLiveState() {
        const { form } = panel;
        return {
            enabled: !!form.aiEnabled,
            car: form.aiCar || '',
            randomTrim: !!form.aiRandomTrim,
            noBigCars: !!form.aiNoBigCars,
            playerCar: form.carModel || '',
            playerConfig: form.carConfig || '',
        };
    }

    // The state already acted on. A restore records its state here, so it arrives already handled and can never
    // re-roll what it just brought back: a value-level suppression, not a timing flag, so it cannot leak.
    let aiLive = aiLiveState();

    // The live fields that differ between two states, as `car "" -> "random"`, for the roll's log line.
    function aiLiveChanges(previous, now) {
        return Object.keys(now)
            .filter(key => now[key] !== previous[key])
            .map(key => `${key} ${JSON.stringify(previous[key])} -> ${JSON.stringify(now[key])}`)
            .join(', ');
    }

    function liveSettingChanged() {
        const previous = aiLive;
        const now = aiLiveState();
        aiLive = now;
        if (now.enabled && !previous.enabled) {
            fieldRosterIfEmpty('AI opponents ticked');
            return;
        }
        if (!now.enabled) {
            return;
        }
        if (now.car !== previous.car || now.randomTrim !== previous.randomTrim
            || now.noBigCars !== previous.noBigCars || now.playerCar !== previous.playerCar
            || now.playerConfig !== previous.playerConfig) {
            rerollRosterCars(`live setting: ${aiLiveChanges(previous, now)}`);
        }
    }

    // ----- The AI count, live on a debounce -------------------------------------------------------------------------
    // Fewer drops the TAIL and keeps every other entry exactly as it was; more rolls in only the missing entries,
    // unique against the kept names and colors. Without a lineup the count only sizes the next roll.
    function resizeRosterTo(count) {
        const roster = lineup();
        if (!roster.length || roster.length === count) {
            return;
        }
        if (count < roster.length) {
            roster.splice(count);
            // A shrink talks to nobody, so it retires what is in flight by hand: an extend landing afterwards would
            // add its entries onto the lineup just shortened.
            rollToken += 1;
            return;
        }
        const spec = rosterRollSpec();
        spec.count = count - roster.length;
        spec.mode = 'extend';
        spec.exclude = rosterNames();
        spec.excludeColors = rosterColors();
        sendRosterRoll(spec, `count ${roster.length} -> ${count}`);
    }

    function cancelRosterCountApply() {
        if (countTimer) {
            clearTimeout(countTimer);
            countTimer = null;
        }
    }

    // The debounced apply. It never acts on an unreadable field (the user may be mid-edit) and never writes the
    // clamped value back (that would rewrite the digits under the cursor). Inert once AI is off.
    function applyTypedRosterCount() {
        const typed = num(panel.form.aiCount);
        if (typed === undefined || !panel.form.aiEnabled) {
            return;
        }
        resizeRosterTo(clampedAiCount(typed));
    }

    // A keystroke that changed the count: apply after a short pause, re-armed on every keystroke.
    function rosterCountTyped() {
        cancelRosterCountApply();
        countTimer = setTimeout(() => {
            countTimer = null;
            applyTypedRosterCount();
        }, ROSTER_COUNT_DELAY);
    }

    // Blur or Enter: apply at once and settle the field, cancelling a pending debounce so tabbing out cannot apply the
    // same change twice.
    function applyRosterCount() {
        cancelRosterCountApply();
        resizeRosterTo(clampAiCount());
    }

    // ----- Replies ---------------------------------------------------------------------------------------------------

    // A 'cars' reply: matched by NAME, not position (a per-entry pick landing in between would otherwise paint a car
    // onto the wrong driver). An entry the reply does not mention keeps its car; colors are never touched.
    function applyRosterCars(entries) {
        const rolledByName = new Map();
        entries.forEach(entry => {
            if (entry.name) {
                rolledByName.set(entry.name, entry);
            }
        });
        lineup().forEach(entry => {
            const rolled = entry.name && rolledByName.get(entry.name);
            if (!rolled || !rolled.car) {
                return;
            }
            entry.car = rolled.car;
            entry.carLabel = rolled.carLabel;
        });
        panel.prefetchConfigs(rosterModels(entries));
    }

    // A stale reply (an older roll) or one that landed after the box was unticked, which for a create would resurrect
    // the field the admin just switched off, writes nothing.
    hooks.on('BeamCompAiRoster', payload => {
        const { form } = panel;
        if (!payload || payload.token !== rollToken || !form.aiEnabled) {
            return;
        }
        const entries = asArray(payload.entries).map(entry => ({
            name: entry.name, car: entry.car, carLabel: entry.carLabel, color: entry.color,
        }));
        if (payload.mode === 'cars') {
            applyRosterCars(entries);
            return;
        }
        form.aiRoster = payload.mode === 'extend' ? lineup().concat(entries) : entries;
        form.aiCount = form.aiRoster.length || form.aiCount;
        // The rolled cars are models the panel may never have probed; without their configs a row's Type falls back
        // to the raw key and cannot be changed (bug setup-dropdowns-sort-by-display-name).
        panel.prefetchConfigs(rosterModels(entries));
    });

    // ----- Restored lineups: re-roll a car that is no longer offered (ADR-0047 amendment 2026-08-09) -----------------
    // The one carved-out exception to "a stored lineup is restored verbatim": only a token GE reports as a KNOWN
    // non-race model is replaced, through the normal roll chain. GE decides, because it reads the engine synchronously
    // while this panel's car list may not have arrived. Runs on every restore, AI ticked or not.
    function repairRosterCars() {
        const entries = lineup()
            .filter(entry => entry && entry.name && entry.car)
            .map(entry => ({ name: entry.name, car: entry.car }));
        if (!entries.length) {
            return;
        }
        repairToken += 1;
        const spec = rosterRollSpec();
        spec.token = repairToken;
        spec.entries = entries;
        callInit('repair_ai_roster', JSON.stringify(spec));
    }

    // Only the rows GE replaced, and only while a row still holds the exact token GE vetted (`from`): a manual pick
    // that landed in between owns the row now.
    hooks.on('BeamCompAiRosterRepair', payload => {
        if (!payload || payload.token !== repairToken) {
            return;
        }
        const fixByName = new Map();
        asArray(payload.entries).forEach(entry => {
            if (entry && entry.name) {
                fixByName.set(entry.name, entry);
            }
        });
        const changed = [];
        lineup().forEach(entry => {
            const fix = entry.name && fixByName.get(entry.name);
            if (!fix || !fix.car || fix.from !== entry.car) {
                return;
            }
            entry.car = fix.car;
            entry.carLabel = fix.carLabel;
            changed.push(entry);
        });
        if (changed.length) {
            panel.prefetchConfigs(rosterModels(changed));
        }
    });

    // After a restore: record the restored settings as already acted on, then the two deliberate exceptions. A form
    // that enables AI but carries no lineup gets one rolled now (an old preset), and a restored car that is no longer
    // a race car gets that one car re-rolled.
    function settleRestoredLineup() {
        aiLive = aiLiveState();
        fieldRosterIfEmpty('restored form without a lineup');
        repairRosterCars();
    }

    // ----- One driver --------------------------------------------------------------------------------------------------

    function rosterModelOf(entry) {
        return modelOfCarToken(entry && entry.car);
    }

    // The config key of an entry's car token ('' for stock, host or unset).
    function rosterConfigOf(entry) {
        if (!entry || !entry.car || entry.car === 'host') {
            return '';
        }
        const parts = String(entry.car).split(':');
        return parts.length > 1 ? parts.slice(1).join(':') : '';
    }

    // The car field shows the MODEL only; the config has its own field.
    function rosterCarLabel(entry) {
        const model = rosterModelOf(entry);
        if (!model) {
            return 'select car…';
        }
        if (model === 'host') {
            return "host's car";
        }
        return panel.modelLabel(model);
    }

    function rosterConfigOpts(entry) {
        const model = rosterModelOf(entry);
        const configs = (model && model !== 'host' && panel.configsByModel[model]) || [];
        return panel.configOptsOf(model, configs, 'stock');
    }

    // The picture of an entry's own car: its configuration's, or the model's while that one is not known or has none.
    function rosterCarPicture(entry) {
        const config = rosterConfigOf(entry);
        const option = rosterConfigOpts(entry).find(candidate => candidate.v === config);
        return (option && option.picture) || panel.modelPicture(rosterModelOf(entry));
    }

    function rosterConfigLabel(entry) {
        const value = rosterConfigOf(entry);
        const option = rosterConfigOpts(entry).find(candidate => candidate.v === value);
        return option ? option.label : value || 'stock';
    }

    // The pool names one entry may pick: the pushed pool minus the names OTHER entries hold, so a pick can never
    // collide (names are identity keys). The entry's own name stays listed.
    function rosterNameOpts(entry) {
        const taken = new Set(lineup().filter(other => other !== entry && other.name).map(other => other.name));
        return panel.data.aiPoolNames.filter(name => !taken.has(name));
    }

    // Expand or collapse one driver's editor. _open is transient and never stored (form.js cleanRoster).
    function toggleRosterEntry(entry) {
        if (!entry) {
            return;
        }
        entry._open = !entry._open;
        panel.ui.open = null;
    }

    function doneRosterEntry(entry) {
        if (entry) {
            entry._open = false;
        }
    }

    // A name from the pool (ADR-0048): set at once for instant feedback, then GE loads that driver's car and color
    // from the file (pick_ai_name), and its reply always overwrites the row's car and color.
    function pickRosterName(entry, name) {
        panel.ui.open = null;
        if (!entry) {
            return;
        }
        entry.name = name;
        const index = rosterIndexOf(entry);
        if (index < 0) {
            return;
        }
        const spec = rosterRollSpec();
        spec.index = index;
        spec.name = name;
        callInit('pick_ai_name', JSON.stringify(spec));
    }

    // Another free name from the pool; GE sends the name's preferred car along when it applies.
    function rerollRosterName(entry) {
        const index = rosterIndexOf(entry);
        if (index < 0) {
            return;
        }
        const spec = rosterRollSpec();
        spec.index = index;
        spec.exclude = rosterNames();
        callInit('reroll_ai_name', JSON.stringify(spec));
    }

    hooks.on('BeamCompAiRosterName', payload => {
        const entry = payload && lineup()[payload.index];
        if (!entry) {
            return;
        }
        entry.name = payload.name;
        if (payload.car) {
            entry.car = payload.car;
            entry.carLabel = payload.carLabel;
            panel.prefetchConfigs(rosterModels([entry]));
        }
        // A drawn pool name's preferred color always applies (ADR-0047 round 3).
        if (payload.color) {
            entry.color = payload.color;
        }
    });

    // Another car through the spawn chain, a manual override that bypasses the name's preferred car. The name rides
    // along for GE's log line only.
    function rerollRosterCar(entry) {
        const index = rosterIndexOf(entry);
        if (index < 0) {
            return;
        }
        const spec = rosterRollSpec();
        spec.index = index;
        spec.name = entry.name;
        callInit('reroll_ai_car', JSON.stringify(spec));
    }

    hooks.on('BeamCompAiRosterCar', payload => {
        const entry = payload && lineup()[payload.index];
        if (!entry || !payload.car) {
            return;
        }
        entry.car = payload.car;
        entry.carLabel = payload.carLabel;
        panel.prefetchConfigs(rosterModels([entry]));
    });

    function pickRosterCar(entry, model) {
        panel.ui.open = null;
        if (model === 'host') {
            entry.car = 'host';
            entry.carLabel = "host's car";
            return;
        }
        entry.car = model;
        entry.carLabel = panel.modelLabel(model);
        if (model) {
            callInit('request_car_configs', model);
        }
    }

    function pickRosterConfig(entry, config) {
        panel.ui.open = null;
        const model = rosterModelOf(entry);
        if (!model || model === 'host') {
            return;
        }
        entry.car = config ? `${model}:${config}` : model;
        const known = (panel.configsByModel[model] || []).find(candidate => candidate.config === config);
        const configName = known ? known.name : '';
        entry.carLabel = panel.modelLabel(model) + (config ? ` - ${configName || config}` : '');
    }

    // A fresh random pick from this model's known configs (stock included), distinct from the current when possible.
    function rerollRosterConfig(entry) {
        const options = rosterConfigOpts(entry);
        const current = rosterConfigOf(entry);
        let choice = randomItem(options).v;
        while (options.length > 1 && choice === current) {
            choice = randomItem(options).v;
        }
        pickRosterConfig(entry, choice);
    }

    function rosterSwatchStyle(hex) {
        return { 'background-color': `#${hex}` };
    }

    function pickRosterColor(entry, hex) {
        if (entry) {
            entry.color = hex;
        }
    }

    // A random palette color distinct from the current one when possible; a manual override ignores any preferred color.
    function rerollRosterColor(entry) {
        const palette = panel.data.aiPalette;
        if (!palette.length) {
            return;
        }
        let choice = randomItem(palette);
        while (palette.length > 1 && choice === entry.color) {
            choice = randomItem(palette);
        }
        entry.color = choice;
    }

    // A pending count apply must not fire into an unmounted panel.
    onBeforeUnmount(cancelRosterCountApply);

    return markRaw({
        rosterIndexOf, rollAllRoster, liveSettingChanged, settleRestoredLineup, rosterCountTyped, applyRosterCount,
        rosterRollSpec, rosterModelOf, rosterConfigOf, rosterCarLabel, rosterConfigOpts, rosterConfigLabel,
        rosterCarPicture, rosterNameOpts, toggleRosterEntry, doneRosterEntry, pickRosterName, rerollRosterName,
        rerollRosterCar,
        pickRosterCar, pickRosterConfig, rerollRosterConfig, rosterSwatchStyle, pickRosterColor, rerollRosterColor,
    });
}
