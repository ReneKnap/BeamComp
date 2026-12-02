// The saved grids as the panel lists and names them (ADR-0023 amendments 2026-07-27 and 2026-07-30). A grid BELONGS
// to a race: the saved-grid list shows the anchored race's grids first, then a non-selectable divider, then the
// map's other grids, labelled with their race (loading one and saving copies it onto this race).

// Save-name suggestions for a freshly started grid: the first grid of a race gets MAIN_GRID_NAME, every further one
// "<EXTRA_GRID_PREFIX><n>". Both are prefills only, and nothing downstream depends on a grid carrying one.
// Neither may contain whitespace: a grid name has to survive the panel's canSave, grid_save's own guard in init.lua,
// and above all `/race grid=<name>`, whose argument parser splits on whitespace (memory
// beamcomp-grid-names-no-whitespace).
const MAIN_GRID_NAME = 'MainGrid';
const EXTRA_GRID_PREFIX = 'NewGrid';

// The divider between this race's grids and the rest of the map's (copy templates).
const SEPARATOR_LABEL = '— other races (copy) —';

// The saved-grid list spans several races, and a name is unique only within one race, so an option's value has to
// address the pair. The key is an opaque token, never split, never rendered; the editor maps it back to
// {race, name}. A grid name may not contain whitespace (every save path rejects it), so a single space separates the
// two parts unambiguously, and a key can never collide with an Object.prototype name.
function gridKey(race, name) {
    return `${String(race)} ${String(name)}`;
}

// Does `race` already own a saved grid called `name`? The pushed list spans the WHOLE map, so the race is part of the
// comparison: the same name on another race is a different grid.
function raceHasGrid(grids, race, name) {
    return grids.some(grid => grid && grid.race === race && grid.name === name);
}

// The save name to prefill when a fresh grid is started for `race`: the main name while that race has none,
// otherwise "<prefix><n>" with the smallest free n from 1 up. Scoped to ONE race on purpose: a grid name only has to
// be unique within its race, so the other tracks' identically named grids must not push this race's suggestion up.
// A plain scan instead of a lookup table: an object keyed by user-chosen names would inherit Object.prototype.
export function suggestGridName(grids, race) {
    if (!raceHasGrid(grids, race, MAIN_GRID_NAME)) {
        return MAIN_GRID_NAME;
    }
    let n = 1;
    while (raceHasGrid(grids, race, `${EXTRA_GRID_PREFIX}${n}`)) {
        n++;
    }
    return `${EXTRA_GRID_PREFIX}${n}`;
}

// The name of `raceId`'s default grid, or '' when it has none. The server holds the one-default-per-race invariant
// (grid_store.ensure_default), so at most one matches.
export function defaultGridName(grids, raceId) {
    const found = grids.find(grid => grid && grid.race === raceId && grid.isDefault);
    return found ? found.name : '';
}

// The Race dropdown's options. `detail` is the race's facts line (mode, laps, checkpoints, length) as GE composed it
// (racelist.options), shown gray under the name. A race without one (an older GE, a race GE has not read) shows its
// name alone.
export function raceOptions(races) {
    return races.map(race => ({
        v: race.id,
        label: race.label,
        detail: typeof race.detail === 'string' ? race.detail : '',
    }));
}

// A race's display name, for labelling grids that belong to another race. Falls back to the id.
function raceLabel(races, raceId) {
    const found = races.find(race => race.id === raceId);
    return found ? found.label : raceId;
}

// The saved-grid list in two blocks: the anchored race's own grids first, then the divider, then the rest of the
// map's grids labelled with their race. GE pushes the whole map sorted by race then name, so both blocks come out
// alphabetical on their own. Returns the options and the key -> grid map behind them.
export function gridOptions(grids, races, anchoredRace) {
    const own = [];
    const foreign = [];
    const byKey = {};
    for (const grid of grids) {
        if (!grid || !grid.name) {
            continue;
        }
        const key = gridKey(grid.race, grid.name);
        byKey[key] = grid;
        if (grid.race === anchoredRace) {
            own.push({ v: key, label: grid.isDefault ? `${grid.name} (default)` : grid.name });
        } else {
            foreign.push({ v: key, label: `${grid.name} (${raceLabel(races, grid.race)})` });
        }
    }
    if (own.length && foreign.length) {
        own.push({ v: null, label: SEPARATOR_LABEL, separator: true });
    }
    return { options: [...own, ...foreign], byKey };
}
