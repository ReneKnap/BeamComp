// The engine payloads the grid editor scenarios push, shaped like init.lua's push_grid_data (BeamCompGridData),
// handle_grid_list (BeamCompGridList) and push_grid_state (BeamCompGridState, with grideditor.plan()).

export const RACE_A = 'gridmap_v2/timeTrial/grinder';
export const RACE_B = 'gridmap_v2/timeTrial/sprint';
export const RACE_C = 'gridmap_v2/timeTrial/nofacts';

// Three races: one with facts, one with a name long enough to need the marquee, one without a facts line (an
// older GE or a race GE has not read: its name alone).
export const RACES = [
    { id: RACE_A, label: 'Grinder Grand Prix', detail: 'circuit · 3 laps · 12 cp · 4.2 km/lap' },
    { id: RACE_B, label: 'The Very Long Sprint Across The Whole Map And Back Again', detail: 'sprint · 8 cp · 2.1 km' },
    { id: RACE_C, label: 'No Facts Race' },
];

export function gridData({ races = RACES, seedRace } = {}) {
    return seedRace === undefined ? { races } : { races, seedRace };
}

// The map's saved grids, sorted by race then name like GE sends them. RACE_A owns two, RACE_B one.
export const GRIDS = [
    { name: 'MainGrid', race: RACE_A, isDefault: true },
    { name: 'NewGrid1', race: RACE_A, isDefault: false },
    { name: 'Wide', race: RACE_B, isDefault: true },
];

export function gridList(grids = GRIDS) {
    return { grids };
}

const PART_COLORS = [
    { r: 0.2, g: 0.6, b: 1, a: 1 },
    { r: 1, g: 0.6, b: 0.1, a: 0.45 },
    { r: 0.9, g: 0.9, b: 0.3, a: 0.45 },
];

// A plan in plan meters: `count` positions two wide, 8 m from row to row with a 4 m stagger, parts starting at
// `starts` (GE slots), the edited part bright. Each part's line sits halfway between its first car and the car
// before it, as grideditor.project lays it.
export function makePlan({ count = 8, starts = [0, 4], activeSegment = 1, start = { dx: 0.2, dy: 0.98 } } = {}) {
    const poses = [];
    for (let slot = 0; slot < count; slot++) {
        const part = starts.filter(first => first <= slot).length;
        const row = Math.floor(slot / 2);
        const column = slot % 2;
        poses.push({
            slot,
            part,
            x: row * 8 + column * 4,
            y: column === 0 ? 2 : -2,
            fx: -1,
            fy: part > 1 ? 0.1 : 0,
        });
    }
    const boundaries = starts.slice(1).filter(first => first < count).map((first, index) => {
        const x = poses[first].x - 2;
        return { part: index + 2, startSlot: first, a: { x, y: 4 }, b: { x, y: -4 }, color: { r: 1, g: 1, b: 1, a: 0.8 } };
    });
    const parts = starts.map((first, index) => {
        const inPart = poses.filter(pose => pose.part === index + 1);
        const entry = { part: index + 1, startSlot: first, color: { ...PART_COLORS[index % PART_COLORS.length] } };
        if (index + 1 === activeSegment) {
            entry.color.a = 1;
        }
        if (inPart.length) {
            entry.lastSlot = inPart[inPart.length - 1].slot;
        }
        return entry;
    });
    return { poses, boundaries, parts, start };
}

export const KNOB_DEFAULTS = {
    offsetForward: 2, offsetLateral: 0, headingDeg: 0, rowGap: 8, colGap: 4, columns: 2, offsetHeight: 0,
    castHeight: 0,
};

export const KNOBS = {
    offsetForward: 2, offsetLateral: 0.5, headingDeg: 0, rowGap: 8, colGap: 4, columns: 2, mirror: false,
    castHeight: 0.5, noDowncast: false, noSlope: true,
};

// An active session on RACE_A, forward, part 1 of two, eight positions previewed.
export function gridState(overrides = {}) {
    const starts = overrides.starts || [0, 4];
    const activeSegment = overrides.activeSegment || 1;
    const count = overrides.previewCount || 8;
    const base = {
        active: true,
        race: RACE_A,
        direction: 'forward',
        hasReverse: false,
        hasDrag: false,
        previewCount: count,
        segments: starts.map(startSlot => ({ startSlot })),
        activeSegment,
        activeStartSlot: starts[activeSegment - 1],
        knobs: { ...KNOBS },
        knobDefaults: { ...KNOB_DEFAULTS },
        plan: makePlan({ count, starts, activeSegment }),
    };
    const state = { ...base, ...overrides };
    delete state.starts;
    return state;
}

// What GE pushes when no session runs: grideditor.segment_bounds() is an empty list (it crosses as {}), the knobs
// and the plan are nil.
export const NO_SESSION = { active: false, direction: 'forward', hasReverse: false, hasDrag: false, previewCount: 16,
    segments: {}, activeSegment: 1, activeStartSlot: 0, knobDefaults: { ...KNOB_DEFAULTS } };
