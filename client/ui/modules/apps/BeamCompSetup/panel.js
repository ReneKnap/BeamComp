// The setup panel's shared state and the logic every section leans on (ADR-0037, ADR-0068). SetupPanel.vue creates
// it once per mount and provides it; the sections inject it with usePanel(). It holds what the Angular link function
// held on its scope and in its closure, minus what belongs to a single section (the lock box, the settings menu, the
// players list, the presets and the AI limit preview own their state themselves).
//
// GE pushes the option lists, the panel pulls them on mount (a freshly added app misses the open-time push), and every
// action goes to GE as one beamcomp_init call with the bytes the Angular panel sent.

import { computed, inject, onBeforeUnmount, provide, reactive, shallowReactive, shallowRef, toRaw, watch } from 'vue';
import { callInit, callInitIfLoaded } from '../BeamCompShared/ge.js';
import { useHooks } from '../BeamCompShared/hooks.js';
import { consoleReporter } from '../BeamCompShared/errors.js';
import { asArray } from '../BeamCompShared/lists.js';
import {
    AI_SWITCH_DEFAULTS,
    buildFormat,
    buildOverrides,
    classModels,
    cleanRoster,
    defaultGridName,
    defaultHint,
    formOver,
    freshForm,
    isAiSwitchOn,
    num,
    parseRequest,
    rosterModels,
    sameData,
    toJson,
} from './form.js';
import { HEAD_FALLBACK, MODE_OPTS, STATIC_OPTS } from './options.js';
import { tipText } from './helpText.js';
import { createFormats } from './formats.js';
import { createRoster } from './roster.js';

const PANEL_KEY = 'beamcomp.setup.panel';

// How long after the last form change the panel pushes the form to GE (ms). Slow enough to collapse a burst of typing
// or clicking into one write, fast enough that a UI reload can lose nothing that matters.
const AUTOSAVE_DELAY = 700;

// How often the panel tells GE it is alive (ms). GE re-adds the app once when this goes silent while the panel is meant
// to be open (bug setup-panel-settings-survive-ui-reload).
const HEARTBEAT_INTERVAL = 1000;

// The fields a drag race leaves out of its request: it runs forward, once, as a bracket of heats (ADR-0067).
const DRAG_DROPPED_FIELDS = ['laps', 'direction', 'order', 'qualiMinutes', 'startMode', 'jumpPenaltySeconds'];

// The setup panel has no GE note function, so its lines go to the CEF console, which BeamNG writes into beamng.log
// under CEF.MainGEUI (ADR-0068; GE stays untouched).
export const setupReport = consoleReporter('setup panel');

// Hook listeners for a part of the panel, guarded like every BeamComp hook (BeamCompShared/hooks.js).
export function useSetupHooks() {
    return useHooks(setupReport);
}

// The panel for a section: the shared model, and its form as a ref, so a template reads `form.race` and a v-model
// writes `form.laps` on whichever form object is current (a restore replaces it wholesale).
export function usePanel() {
    const panel = inject(PANEL_KEY);
    return { panel, form: computed(() => panel.form) };
}

// `root` is the panel's root element (a template ref): a click inside one of ITS dropdowns keeps the open one open.
export function createPanel(root) {
    const hooks = useSetupHooks();
    const panel = reactive({
        form: freshForm(),
        // The dynamic lists GE pushes, kept whole (shallow: they are replaced, never edited). aiDefaults and
        // assistHoldDefault carry GE's defaults behind the optional number fields, assistKeys the keyboard keys of
        // the two assists, serverDefaults the defaults the SERVER owns (ADR-0059), carLists the server's car lists
        // (ADR-0066), null while unknown.
        // trackEditor: GE offers the track editor's doors (ADR-0069); absent in an older GE, so no buttons.
        data: shallowReactive({
            races: [], cars: [], grids: [], configs: [], aiPalette: [], aiPoolNames: [],
            aiDefaults: null, assistHoldDefault: null, assistKeys: {}, serverDefaults: null, carLists: null,
            trackEditor: false,
        }),
        opts: shallowReactive({
            race: [], carModel: [], classCar: [], carConfig: [], grid: [], aiCar: [], rosterCar: [],
            carList: [{ v: '', label: 'off' }], ...STATIC_OPTS,
        }),
        // raceId -> {closed, defaultLaps, strip} for races GE has described. Absent means not known, never "open".
        raceMetaById: shallowReactive({}),
        // model -> configs, for the per-class and per-roster-row Type dropdowns (ADR-0042, ADR-0047).
        configsByModel: shallowReactive({}),
        // The one open dropdown (its key), or null.
        ui: { open: null },
        // The race phase GE pushes: gates Start Race and the race-stop controls (ADR-0038).
        phase: 'lobby',
        // A locked open (ADR-0056): only the password box shows. Written from GE pushes only.
        locked: false,
        // The SERVER's driver-name switch as last heard (ADR-0062). Seeded on, the reading GE uses for "not heard".
        server: { showDriverNames: true },
        // The autosave writes only once the initial restore (or its confirmed absence) has landed: before that the
        // form is freshForm() and a save would write the defaults over the good stored blob.
        autosaveArmed: false,
        // A saved-grid list has arrived, so data.grids may be trusted as truth.
        gridsLoaded: false,
        // The request the staged grid was built from (BeamCompSetupBuild), parsed, or null while GE does not know it.
        builtRequest: shallowRef(null),
    });

    let autosaveTimer = null;
    let lastStoredJson = null;
    let heartbeat = null;

    // ----- Option lists -------------------------------------------------------------------------------------------

    // GE pushes each car as {model, label, picture?} (ADR-0037 carlist.options): the value stays the model key, only the
    // shown text is the human name. A bare string (a GE / UI version mismatch) is tolerated. The entries in front are no
    // cars, so they are marked for the picture tiles to list as text (TileGrid.vue).
    function rebuildRaceCarOpts() {
        const { data, opts } = panel;
        // `detail` is the race's facts line (mode, laps, checkpoints, length) as GE composed it (racelist.options).
        opts.race = data.races.map(race => ({
            v: race.id, label: race.label, detail: typeof race.detail === 'string' ? race.detail : '',
        }));
        const cars = data.cars.map(car => (typeof car === 'string'
            ? { v: car, label: car }
            : { v: car.model, label: car.label || car.model, picture: car.picture }));
        const keepOwn = { v: '', label: 'keep own', isPlain: true };
        const random = { v: 'random', label: 'random', isPlain: true };
        const sameAsHost = { v: 'host', label: 'same as host', isPlain: true };
        opts.carModel = [keepOwn, random, sameAsHost, ...cars];
        // The same list minus the host sentinel for a tournament class (ADR-0042): a class exists to separate drivers.
        opts.classCar = [keepOwn, random, ...cars];
        opts.aiCar = [{ v: '', label: 'default', isPlain: true }, random, sameAsHost, ...cars];
        // Roster rows pick a CONCRETE car (ADR-0047): only the host sentinel plus the installed models.
        opts.rosterCar = [{ v: 'host', label: "host's car", isPlain: true }, ...cars];
    }

    // The mode the SELECTED track itself declares (ADR-0013): a closed loop is a circuit, anything else a sprint, a
    // drag strip Drag. Empty while the track type is unknown: an unknown track is never guessed.
    function recommendedMode() {
        if (isStrip()) {
            return 'drag';
        }
        const meta = panel.raceMetaById[panel.form.race];
        if (!meta) {
            return '';
        }
        return meta.closed ? 'circuit' : 'sprint';
    }

    // Marks the track's own mode in the list, as a plain label the head renders for free.
    function rebuildModeOpts() {
        const recommended = recommendedMode();
        panel.opts.mode = MODE_OPTS.map(option => ({
            v: option.v,
            label: option.v === recommended ? `${option.label} (recommended)` : option.label,
        }));
    }

    // Preselects the track's own mode, but only into an EMPTY choice: an explicit pick, or one restored from the
    // session or a preset, is the admin's and is never overwritten.
    function applyRecommendedMode() {
        rebuildModeOpts();
        if (!panel.form.mode) {
            panel.form.mode = recommendedMode();
        }
    }

    // The selected race's grids (ADR-0023): its default preselected, an explicit pick kept while it still exists (a
    // pick is a pin), "auto generated grid" when the race has none. In the Drag mode only grids with a Drag layout
    // (ADR-0067). Only prunes once a list has actually arrived: before that the list is empty for want of data, and
    // acting would wipe a restored form's choice. A list also arrives unasked after somebody saves a grid, and these
    // rules are what make that safe.
    function rebuildGridOpts() {
        const { data, form, opts } = panel;
        const isDragRace = isDrag();
        const raceGrids = data.grids.filter(grid => grid && grid.race === form.race && (!isDragRace || grid.drag === true));
        opts.grid = raceGrids.length
            ? raceGrids.map(grid => ({ v: grid.name, label: grid.isDefault ? `${grid.name} (default)` : grid.name }))
            : [{ v: '', label: 'auto generated grid' }];
        rebuildModeOpts();
        if (!panel.gridsLoaded) {
            return;
        }
        if (!raceGrids.length) {
            form.grid = '';
            return;
        }
        const isStillValid = raceGrids.some(grid => grid.name === form.grid);
        if (!isStillValid) {
            const fallback = defaultGridName(data.grids, form.race);
            const isUsable = raceGrids.some(grid => grid.name === fallback);
            form.grid = isUsable ? fallback : raceGrids[0].name;
        }
    }

    function rebuildConfigOpts() {
        panel.opts.carConfig = configOptsOf(panel.form.carModel, panel.data.configs, 'default');
    }

    // The configuration options of one model: the car as it comes, under `stockLabel` and with the model's picture, then
    // every configuration with its own.
    function configOptsOf(model, configs, stockLabel) {
        return [{ v: '', label: stockLabel, picture: modelPicture(model) },
            ...configs.map(config => ({ v: config.config, label: config.name, picture: config.picture }))];
    }

    // The Car list dropdown (ADR-0066): off, then every list the server sent, each naming its mode. A stored name the
    // server does not have stays pickable and says so; while the lists are unknown it is listed bare.
    function rebuildCarListOpts() {
        const lists = panel.data.carLists;
        const options = [{ v: '', label: 'off' },
            ...asArray(lists).map(list => ({ v: list.name, label: `${list.name} (${list.mode})` }))];
        const stored = panel.form.carList;
        if (stored && !options.some(option => option.v === stored)) {
            options.push({ v: stored, label: lists ? `${stored} (not on the server)` : stored });
        }
        panel.opts.carList = options;
    }

    // ----- Dropdowns ----------------------------------------------------------------------------------------------

    function labelFor(field) {
        const value = panel.form[field];
        const option = (panel.opts[field] || []).find(candidate => candidate.v === value);
        return option ? option.label : HEAD_FALLBACK[field] || value;
    }

    // The display name of a model key from the Car (all) list, or the key while the list has not arrived.
    function modelLabel(model) {
        const option = panel.opts.carModel.find(candidate => candidate.v === model);
        return option ? option.label : model;
    }

    // The picture path of a model from the same list, or undefined: no picture, no car (a sentinel), or no list yet.
    function modelPicture(model) {
        const option = panel.opts.carModel.find(candidate => candidate.v === model);
        return option && option.picture;
    }

    function toggle(field) {
        panel.ui.open = panel.ui.open === field ? null : field;
    }

    function pick(field, value) {
        const { form } = panel;
        form[field] = value;
        panel.ui.open = null;
        if (field === 'carModel') {
            onModelChange();
        }
        if (field === 'race') {
            // A mode chosen for the previous track says nothing about this one: its own mode lands now if known,
            // else when GE answers. Cleared first, because the grid list depends on whether the race runs as a drag.
            // The same holds for a custom track's AI route, which is absent unless picked (ADR-0069).
            form.mode = '';
            delete form.trackRoute;
            rebuildGridOpts();
            requestRaceMeta(value);
            applyRecommendedMode();
        }
        if (field === 'mode') {
            rebuildGridOpts();
        }
        // Car (all), its Config and AI car are three of the AI lineup's live settings (roster.js).
        panel.roster.liveSettingChanged();
    }

    // A click anywhere but one of this panel's dropdowns closes the open one. A click on a .bc-dd (head or list) is
    // left to toggle() and pick().
    function closeOnOutsideClick(event) {
        if (panel.ui.open === null) {
            return;
        }
        for (let node = event.target; node && node !== document; node = node.parentNode) {
            if (node.classList && node.classList.contains('bc-dd') && root.value && root.value.contains(node)) {
                return;
            }
        }
        panel.ui.open = null;
    }

    // ----- Race, track and car --------------------------------------------------------------------------------------

    // Whether the selected race is one of the game's drag strips (ADR-0067). Unknown reads as not a strip.
    function isStrip() {
        const meta = panel.raceMetaById[panel.form.race];
        if (meta && meta.strip) {
            return true;
        }
        return panel.data.races.some(race => race && race.id === panel.form.race && race.strip === true);
    }

    // Any race in the Drag mode, and a strip that names no mode yet (Drag is its default).
    function isDrag() {
        return panel.form.mode === 'drag' || (isStrip() && !panel.form.mode);
    }

    // The warning that no custom grid has a layout for the variant this race runs (ADR-0067 amendment 2026-11-16):
    // Drag off a strip and Reverse only. Unknown (no race, no grid list yet) makes no claim.
    function gridWarning() {
        const { data, form } = panel;
        if (!form.race || !panel.gridsLoaded) {
            return '';
        }
        let block = '';
        if (isDrag()) {
            block = isStrip() ? '' : 'drag';
        } else if (form.reverse) {
            block = 'reverse';
        }
        if (!block) {
            return '';
        }
        const name = form.grid || defaultGridName(data.grids, form.race);
        const used = data.grids.find(grid => grid && grid.race === form.race && grid.name === name);
        if (used && used[block] === true) {
            return '';
        }
        return block === 'drag'
            ? 'No custom grid with a Drag layout is set. A default drag grid is used.'
            : 'No custom grid with a Reverse layout is set. A default grid is used.';
    }

    // Whether the restriction toggle and the caps show: for "keep own" and for car=random (which composes with the
    // caps), not for a fixed car (its caps are dropped by the car-wins precedence).
    function showRestrictions() {
        return !panel.form.carModel || panel.form.carModel === 'random';
    }

    // ----- Custom tracks (ADR-0069) ----------------------------------------------------------------------------------

    // The selected race's option when it is a custom track (racelist.options marks it), else null.
    function customRace() {
        const { form } = panel;
        return panel.data.races.find(race => race && race.id === form.race && race.custom === true) || null;
    }

    // The AI route a custom track runs when the request names none: its own default, the road network when that
    // default is a driven line the track does not have (GE falls back the same way).
    function trackDefaultRoute(race) {
        return race.aiRoute === 'line' && race.hasLine ? 'line' : 'road';
    }

    // The AI route the form picked for the selected custom track, or nothing: absent means the track's default, and
    // a driven line the track does not have is not a pick.
    function pickedTrackRoute() {
        const race = customRace();
        const value = panel.form.trackRoute;
        if (!race || (value !== 'road' && value !== 'line') || (value === 'line' && !race.hasLine)) {
            return undefined;
        }
        return value;
    }

    // The route the AI route row shows: the pick, else the track's default.
    function trackRoute() {
        const race = customRace();
        return pickedTrackRoute() || (race ? trackDefaultRoute(race) : '');
    }

    // The two routes, the track's own default marked, the driven line grey on a track without one.
    function trackRouteOpts() {
        const race = customRace();
        if (!race) {
            return [];
        }
        const fallback = trackDefaultRoute(race);
        const mark = value => (value === fallback ? ' (track default)' : '');
        return [
            { v: 'road', label: `road network${mark('road')}` },
            { v: 'line', label: `driven line${mark('line')}`, disabled: !race.hasLine },
        ];
    }

    function trackRouteLabel() {
        const option = trackRouteOpts().find(candidate => candidate.v === trackRoute());
        return option ? option.label : '';
    }

    // A pick of the track's own default removes the override: an absent one means that default, also after the
    // track's default changes.
    function pickTrackRoute(value) {
        const race = customRace();
        panel.ui.open = null;
        if (!race) {
            return;
        }
        if (value === trackDefaultRoute(race)) {
            delete panel.form.trackRoute;
            return;
        }
        panel.form.trackRoute = value;
    }

    // The track editor on the selected custom track (Edit track…) or on a new one (New track…). Read at the press.
    function openTrackEditor(isEdit) {
        const race = isEdit ? customRace() : null;
        callInit('open_track_editor', race ? race.id : '');
    }

    // Asks GE to describe one race's track, unless it already has (racelist.meta_for).
    function requestRaceMeta(raceId) {
        if (raceId && !panel.raceMetaById[raceId]) {
            callInit('request_race_meta', raceId);
        }
    }

    // A new car model: clear the stale config and fetch this model's configs. Neither sentinel is a real model:
    // 'random' is rolled at spawn, 'host' is the issuer's own car read at the pre-flight verdict (ADR-0058).
    function onModelChange() {
        const { form } = panel;
        form.carConfig = '';
        panel.data.configs = [];
        rebuildConfigOpts();
        if (form.carModel && form.carModel !== 'random' && form.carModel !== 'host') {
            callInit('request_car_configs', form.carModel);
        }
    }

    // Asks GE for the configs of each given model, so the Type dropdowns and labels resolve. Blanks and the sentinels
    // are not models, and a repeated model is asked once. Known models are asked again on purpose: a reply for the
    // selected Car (all) model also refreshes the Config list a restore needs.
    function prefetchConfigs(models) {
        const requested = new Set();
        for (const model of models || []) {
            if (!model || model === 'host' || model === 'random' || requested.has(model)) {
                continue;
            }
            requested.add(model);
            callInit('request_car_configs', model);
        }
    }

    // ----- Placeholders of the optional number fields (ADR-0049, ADR-0059) -------------------------------------------

    function holdHint() {
        return defaultHint(panel.data.assistHoldDefault, 'default');
    }

    // The lap count the selected track runs when the field is left empty, as GE resolved it; 'auto' while unknown.
    function lapsHint() {
        const meta = panel.raceMetaById[panel.form.race];
        return defaultHint(meta && meta.defaultLaps, 'auto');
    }

    // A default the SERVER owns, by key. Its absence means unknown, never what was seen last (ADR-0059).
    function serverHint(key) {
        return defaultHint((panel.data.serverDefaults || {})[key], 'default');
    }

    // Aggression / skill / rubberband of the selected preset (race/ai.lua PRESETS), following the Preset dropdown.
    function aiParamHint(key) {
        const defaults = panel.data.aiDefaults || {};
        const presets = defaults.presets || {};
        const preset = presets[panel.form.aiPreset || defaults.fallback] || {};
        return defaultHint(preset[key], '-');
    }

    function tip(key) {
        return tipText(key, panel);
    }

    // ----- Avoid cars, Racing mode and Off-road style (ADR-0036 amendments 2026-12-06 and 2026-12-20) ---------------

    function aiSwitch(field) {
        return isAiSwitchOn(panel.form, field);
    }

    // The form holds a switch only while it differs from its default: back on the default the key goes, so an absent
    // one keeps meaning that default, in the request and in a stored form alike.
    function setAiSwitch(field, isOn) {
        if (isOn === AI_SWITCH_DEFAULTS[field]) {
            delete panel.form[field];
            return;
        }
        panel.form[field] = isOn;
    }

    // ----- The race request and the staged grid (ADR-0037 amendments 2026-10-06 and 2026-11-11) ---------------------

    // The request Confirm & Build Grid sends, the ONE builder of it: Confirm sends what this returns and the staged
    // compare compares what this returns. It carries the Tournament section as overrides.format; while that names a
    // championship or a class-drop, the order and its qualifying length are left out so the server grids by the
    // format. A drag race runs forward, once, as a bracket of heats: what the panel hides for it leaves the request too.
    function raceRequest() {
        const { form } = panel;
        const overrides = buildOverrides(form);
        overrides.format = buildFormat(form);
        if (overrides.format.mode !== 'off') {
            delete overrides.order;
            delete overrides.qualiMinutes;
        }
        if (isDrag()) {
            DRAG_DROPPED_FIELDS.forEach(key => delete overrides[key]);
            overrides.mode = 'drag';
            overrides.assists = { recoverEnabled: false, repairEnabled: false };
            overrides.seeding = form.seeding || 'random';
        }
        // A custom track's AI route (ADR-0069), only with AI in the race and only when picked: absent means the
        // track's own default.
        const route = pickedTrackRoute();
        if (route && overrides.ai) {
            overrides.trackRoute = route;
        }
        return { race: form.race, overrides };
    }

    // True when the staged grid was built from exactly what Confirm would send now, false when it differs, null when
    // not known: not staging, a grid this panel did not build, or the restore and both format broadcasts not landed.
    // A pure function of form, built request, phase and format state: nothing acts on it.
    function stagedRequestMatches() {
        if (panel.phase !== 'staging' || !panel.builtRequest || !panel.form.race) {
            return null;
        }
        if (!panel.autosaveArmed || !panel.formats.isHeard()) {
            return null;
        }
        return sameData(raceRequest(), panel.builtRequest);
    }

    function gridStale() {
        return stagedRequestMatches() === false;
    }

    function confirmIdle() {
        return stagedRequestMatches() === true;
    }

    // ----- Actions ---------------------------------------------------------------------------------------------------

    function refresh() {
        callInit('request_setup_data', panel.form.includeDeprecated ? '1' : '');
    }

    function requestCarLists(why) {
        callInit('request_car_lists', why);
    }

    // Opens the grid editor on the selected race and the variant this panel runs it in (ADR-0037 amendment
    // 2026-10-11): Drag in the Drag mode (ADR-0067), else Reverse or Forward. Read at the press.
    function editGrid() {
        const { form } = panel;
        if (!form.race) {
            return;
        }
        const direction = isDrag() ? 'drag' : form.reverse ? 'reverse' : 'forward';
        callInit('open_grid_editor_with_race', form.race, direction);
    }

    // Confirm & Build Grid. GE gets the form this grid is built from now, not after the autosave's debounce: a UI
    // reload inside that window would restore an older form against the newer grid.
    function prepareRace() {
        if (!panel.form.race) {
            return;
        }
        flushAutosave();
        callInit('start_race_from_ui', JSON.stringify(raceRequest()));
    }

    function startRaceGo() {
        callInit('go_race_from_ui');
        close();
    }

    // Cancel works in any non-lobby phase, finished included; the server still admin-gates and guards (ADR-0038).
    function canCancel() {
        return panel.phase && panel.phase !== 'lobby';
    }

    function cancelRace() {
        callInit('cancel_race_from_ui');
    }

    function endRace() {
        callInit('end_race_from_ui');
    }

    function close() {
        storeForm();
        callInit('close_setup');
    }

    function setDriverNames() {
        callInit('set_driver_names', panel.server.showDriverNames ? '1' : '0');
    }

    function resetUiLayout() {
        panel.ui.open = null;
        callInit('reset_ui_layout');
    }

    // ----- Session form: autosave and restore (bug setup-panel-settings-survive-ui-reload) ---------------------------

    // The form as the JSON blob GE remembers for the session or the server keeps as a preset. toJson drops every $$
    // key an old blob may carry, cleanRoster the editor's _open flag.
    function formJson(excludeKeys = []) {
        const copy = Object.assign({}, toRaw(panel.form));
        excludeKeys.forEach(key => delete copy[key]);
        copy.aiRoster = cleanRoster(copy.aiRoster);
        return toJson(copy);
    }

    function storeForm() {
        const json = formJson();
        if (json === lastStoredJson) {
            return;
        }
        lastStoredJson = json;
        callInit('store_setup_form', json);
    }

    function flushAutosave() {
        if (!autosaveTimer) {
            return;
        }
        clearTimeout(autosaveTimer);
        autosaveTimer = null;
        storeForm();
    }

    function scheduleStore() {
        if (autosaveTimer) {
            clearTimeout(autosaveTimer);
        }
        autosaveTimer = setTimeout(() => {
            autosaveTimer = null;
            storeForm();
        }, AUTOSAVE_DELAY);
    }

    // Applies a stored form (the session blob or a loaded preset) over a fresh form and settles what depends on it.
    // The roster is restored verbatim and never re-rolled by the restore, except for the two cases roster.js names.
    function applyStoredForm(json) {
        if (!json) {
            return;
        }
        let stored;
        try {
            stored = JSON.parse(json);
        } catch {
            return;
        }
        panel.form = formOver(stored);
        const { form } = panel;
        form.aiRoster = cleanRoster(form.aiRoster);
        // A restored cap or car list is never hidden-but-active; an older preset without the flag still shows its caps.
        if (num(form.maxhp) !== undefined || num(form.maxpwr) !== undefined
            || num(form.maxkg) !== undefined || num(form.minkg) !== undefined || form.carList) {
            form.restrictVehicles = true;
        }
        rebuildCarListOpts();
        rebuildGridOpts();
        requestRaceMeta(form.race);
        applyRecommendedMode();
        refresh();
        prefetchConfigs([form.carModel, ...classModels(form.tourClasses), ...rosterModels(form.aiRoster)]);
        panel.roster.settleRestoredLineup();
    }

    // ----- Hooks -----------------------------------------------------------------------------------------------------

    // The dataset, on open and on every refresh. It updates the option lists, never the form.
    hooks.on('BeamCompSetupData', payload => {
        const { data } = panel;
        data.races = asArray(payload && payload.races);
        data.cars = asArray(payload && payload.cars);
        // Kept on a miss, and an empty palette counts as one: GE's own list is a non-empty constant.
        const palette = asArray(payload && payload.aiPalette);
        data.aiPalette = palette.length ? palette : data.aiPalette;
        data.aiDefaults = (payload && payload.aiDefaults) || data.aiDefaults;
        if (payload && payload.assistHoldDefault !== undefined && payload.assistHoldDefault !== null) {
            data.assistHoldDefault = payload.assistHoldDefault;
        }
        data.assistKeys = (payload && payload.assistKeys) || data.assistKeys || {};
        // NOT kept on a miss (ADR-0059): a push without the table means GE no longer knows.
        data.serverDefaults = (payload && payload.serverDefaults) || null;
        // Kept on a miss (ADR-0066): the panel asks the server itself, so a GE that lost them must not blank them.
        if (payload && payload.carLists) {
            data.carLists = asArray(payload.carLists);
        }
        rebuildCarListOpts();
        // Absent reads as on: a missing field means an older GE.
        panel.server.showDriverNames = !(payload && payload.showDriverNames === false);
        data.trackEditor = !!(payload && payload.trackEditor === true);
        rebuildRaceCarOpts();
        rebuildGridOpts();
        rebuildConfigOpts();
        applyRecommendedMode();
    });

    // The AI driver names (ADR-0047 amendment R2), kept on an empty push.
    hooks.on('BeamCompAiPool', payload => {
        const names = asArray(payload && payload.names);
        panel.data.aiPoolNames = names.length ? names : panel.data.aiPoolNames;
    });

    // The session form GE remembers (ADR-0037), or its confirmed absence. Either way the form on screen is now the
    // session's truth, so the autosave may write from here on, and the Tournament section may line up with the server.
    hooks.on('BeamCompSetupForm', payload => {
        applyStoredForm(payload && payload.form);
        panel.autosaveArmed = true;
        panel.formats.syncFromServer();
    });

    // A loaded preset restores like the session form. Its tourBase is the current one: the loaded tournament settings
    // stay a pending edit until Confirm.
    hooks.on('BeamCompSetupPresetData', payload => {
        const base = panel.form.tourBase;
        applyStoredForm(payload && payload.form);
        panel.form.tourBase = base;
    });

    // The map's saved grids as {name, race, isDefault, drag, reverse} (ADR-0023, ADR-0067): server truth.
    hooks.on('BeamCompSetupGrids', payload => {
        panel.data.grids = asArray(payload && payload.grids);
        panel.gridsLoaded = true;
        rebuildGridOpts();
    });

    // The server's car lists for this panel's own request. A reply without a list leaves the known set; a list,
    // empty included, is the server's current truth.
    hooks.on('BeamCompCarLists', payload => {
        if (!payload || !payload.lists || typeof payload.lists !== 'object') {
            return;
        }
        panel.data.carLists = asArray(payload.lists);
        rebuildCarListOpts();
    });

    // One race's track metadata. Cached only when GE reported a boolean `closed`: absent means unknown.
    hooks.on('BeamCompRaceMeta', payload => {
        if (!payload || !payload.id || typeof payload.closed !== 'boolean') {
            return;
        }
        panel.raceMetaById[payload.id] = {
            closed: payload.closed, defaultLaps: payload.defaultLaps, strip: payload.strip === true,
        };
        if (payload.id === panel.form.race) {
            applyRecommendedMode();
        }
    });

    // One model's configs. configsByModel is a map whose VALUES are lists: asArray normalises the value, never the map.
    hooks.on('BeamCompSetupCars', payload => {
        if (!payload || !payload.model) {
            return;
        }
        const configs = asArray(payload.configs);
        panel.configsByModel[payload.model] = configs;
        if (payload.model === panel.form.carModel) {
            panel.data.configs = configs;
            rebuildConfigOpts();
        }
    });

    // The request the staged grid was built from, verbatim as this panel sent it, or nothing.
    hooks.on('BeamCompSetupBuild', payload => {
        panel.builtRequest = parseRequest(payload && payload.request);
    });

    hooks.on('BeamCompSetupLock', payload => {
        panel.locked = !!(payload && payload.locked);
    });

    hooks.on('BeamCompSetupPhase', payload => {
        panel.phase = (payload && payload.phase) || 'lobby';
    });

    // The server's driver-name switch, pushed on every policy change, another admin's included.
    hooks.on('BeamCompNamePolicy', payload => {
        panel.server.showDriverNames = !(payload && payload.showDriverNames === false);
    });

    // ----- Lifecycle -------------------------------------------------------------------------------------------------

    function noteAlive() {
        callInitIfLoaded('note_setup_alive');
    }

    // After every section has registered its hooks: the heartbeat, then the pulls a freshly added app needs, in the
    // order the Angular panel sent them.
    function start() {
        noteAlive();
        heartbeat = setInterval(noteAlive, HEARTBEAT_INTERVAL);
        document.addEventListener('click', closeOnOutsideClick, false);
        rebuildModeOpts();
        refresh();
        callInit('request_setup_form');
        callInit('request_setup_lock');
        callInit('request_championship');
        callInit('request_tournament');
        // What the staged grid was built from, after the format state it is compared under, before the phase.
        callInit('request_setup_build');
        callInit('request_race_phase');
        callInit('request_players');
        requestCarLists('the setup panel linking');
        prefetchConfigs(classModels(panel.form.tourClasses));
    }

    // The autosave watches the whole form as Angular's deep watch did: a restore is a change like any other and is
    // written back once armed; the arm gate only bars the window before the restore.
    watch(() => toJson(panel.form), () => {
        if (panel.autosaveArmed) {
            scheduleStore();
        }
    });

    // A clean removal (Close, BeamNG's own app X) loses nothing that is waiting out its debounce.
    onBeforeUnmount(() => {
        document.removeEventListener('click', closeOnOutsideClick, false);
        flushAutosave();
        clearInterval(heartbeat);
    });

    Object.assign(panel, {
        start, labelFor, modelLabel, modelPicture, configOptsOf, toggle, pick, isStrip, isDrag, recommendedMode,
        gridWarning, showRestrictions, prefetchConfigs, holdHint, lapsHint, serverHint, aiParamHint, tip, gridStale,
        confirmIdle, refresh,
        requestCarLists, editGrid, prepareRace, startRaceGo, canCancel, cancelRace, endRace, close, setDriverNames,
        resetUiLayout, formJson, customRace, trackRoute, trackRouteOpts, trackRouteLabel, pickTrackRoute,
        openTrackEditor, raceRequest, aiSwitch, setAiSwitch,
    });
    panel.formats = createFormats({ panel, hooks });
    panel.roster = createRoster({ panel, hooks });
    return panel;
}

export function providePanel(panel) {
    provide(PANEL_KEY, panel);
}
