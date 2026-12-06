// The setup panel's hover help (ADR-0049): one entry per control, shown by v-bc-tip (BeamCompShared/tips.js) after a
// deliberate rest. The markup names only the key (v-bc-tip="() => tip('orderMode')"), so the copy reads as one set
// and can be proof-read as one. A key the markup uses but this table lacks shows nothing at all, without an error:
// the two-way key check in the UI harness (tests/setup.test.mjs) is what catches it.
//
// STYLE (memory beamcomp-tooltip-copy-style): short everyday words; say what the control does and what changes if you
// touch it; then stop. No mechanism, no sentence that justifies a design decision, no dashes. Every line is written
// from the code that implements it (form.js buildOverrides, race/*.lua, server/main.lua). Where behaviour could not be
// pinned down with confidence the narrower true sentence is written instead of the helpful guess, because a tooltip
// that asserts something false is worse than none: people believe it.
//
// An entry may be a FUNCTION of the panel where the useful answer depends on live state. It is called when the help
// is shown, never at render time, so it cannot go stale.

import { defaultGridName } from './form.js';

// A BeamNG input control as a person would write it: the engine stores bindings lower-cased and space-separated
// ('insert', 'ctrl insert'), which reads as a key on a keyboard once capitalised and joined with '+'. Empty for an
// unbound action, and every caller treats that as "say no key at all": a guessed key in a tooltip is worse than
// none, because people believe it.
export function keyLabel(control) {
    if (typeof control !== 'string' || !control) {
        return '';
    }
    return control.trim().split(/\s+/).map(part => part.charAt(0).toUpperCase() + part.slice(1)).join('+');
}

export const TIPS = {
    // --- Password lock (ADR-0056) ---
    lockPassword: 'The race password of this server. Not your account password, and not stored. You type it '
        + 'once per session.',
    lockSubmit: 'With the password you can start races, edit grids and run the championship for this '
        + 'session.',
    // --- Toolbar ---
    settings: 'Settings for this panel.',
    // Names what the player gets, not the internal source the races come from (ADR-0026: the quickrace set is
    // second-class, with best-effort props and display names that collide with the curated ones).
    includeDeprecated: 'Also list the older deprecated tracks the mod normally hides.',
    // The two things validation actually refuses (ADR-0019): circuit on a track that is not a loop, and reverse on a
    // track with no reverse route. Says that the refusal is the default, which a "Force" label cannot carry.
    force: 'Start anyway when the track cannot do what you picked: laps on a track that is not a loop, or '
        + 'Reverse without a reverse route. Without this, such a start is refused.',
    tooltips: 'Show these help boxes when the mouse rests on a control.',
    // The label is the user's wording, picked over "Reset windows". It reads wider than the four BeamComp windows it
    // moves, so naming the scope is this tooltip's job.
    resetUiLayout: 'Puts every BeamComp window back to its default size and position.',
    // --- Basics ---
    race: 'The track this race runs on. Pick it first, everything below applies to it.',
    // --- The track editor's doors (ADR-0069) ---
    newTrack: 'Open the track editor to build a new race on this map by driving it.',
    editTrack: 'Open the selected custom track in the track editor.',
    seeding: 'How the bracket is drawn. Random draws the pairings. Qualifying run gives every driver one '
        + 'timed pass alone first, so the fastest meet as late as possible.',
    // The track's own type is knowable here, so it is shown rather than hidden behind a word. When it is not known
    // (no race picked, still being looked up, or a race that cannot be parsed) the panel sends no mode at all and the
    // game decides at the start, which is what this says.
    mode: panel => {
        const base = 'Sprint runs the route once and finishes at the end. Circuit runs laps and finishes back '
            + 'at the start line. Drag runs knockout heats from a light tree to the finish. ';
        if (!panel.form.race) {
            return `${base}Pick a race and the one it is built as is filled in for you.`;
        }
        if (panel.isStrip()) {
            return `${base}This track is a drag strip, so Drag is preselected. You can still pick another.`;
        }
        const recommended = panel.recommendedMode();
        if (!recommended) {
            return `${base}This track has not said which it is, so the game decides when the race starts.`;
        }
        return `${base}This track is built as a ${recommended}, so that is preselected. You can still pick `
            + 'another.';
    },
    // The label already says "Laps", so the text is only the part it cannot say. It deliberately does not name the
    // number: the gray placeholder shows the figure ("3 (default)", panel.lapsHint), and this sentence says where it
    // comes from. Two texts for one fact is how they drift apart.
    laps: 'Leave it empty and the track\'s own lap count applies.',
    // A forced reverse on a track with no reverse start of its own lines up where the reversed race starts (ADR-0019
    // amendment 2026-10-11). Nothing here costs the player anything, so the tip does not mention it.
    reverse: 'Drive the route backwards. A track without its own reverse route refuses this, Force starts it '
        + 'anyway.',
    // --- Vehicles ---
    // "same as host" is read from the car YOU are sitting in when the race is started, so the text says "yours": the
    // reader of this tip is the one who presses Start.
    carModel: 'The car everyone drives. "keep own" leaves each player in the car they are already in, '
        + '"same as host" puts everyone in yours.',
    carConfig: 'Which factory version of the car to spawn.',
    carRandomTrim: 'Give each drawn car a random factory version instead of the standard one.',
    // The filter is a curb-weight ceiling (vehiclespecs.BIG_CAR_MAX_WEIGHT), not a vehicle class, so a heavy pickup
    // near the boundary really can get through. Saying so beats an absolute promise.
    carNoBigCars: 'Leave buses, trucks and vans out of the draw (it goes by weight).',
    // NOBODY IS TURNED AWAY. race/vehicles.lua respawn_for_cap: an own car over the limit is SUBSTITUTED with the
    // first compliant one, and if no installed car fits, the default car spawns over the limit anyway (ADR-0032
    // section 5 superseded). The five texts below say what really happens.
    restrictVehicles: 'Limit which cars may race, by power and weight.',
    maxhp: 'A car with more power than this is swapped for one that fits. Empty means no limit.',
    maxpwr: 'A car with more horsepower per kilo than this is swapped for one that fits. Empty means no '
        + 'limit.',
    minkg: 'A car lighter than this is swapped for one that fits. Empty means no limit.',
    maxkg: 'A car heavier than this is swapped for one that fits. Empty means no limit.',
    // The lists come from the server's car list file (ADR-0066); the panel only picks one. Nobody is turned away
    // here either: a car the list does not allow is swapped (race/vehicles.lua respawn_for_list, the staging gate,
    // ai.limit_lineup).
    carList: 'Only the cars of a list from the server\'s car list file may race, or every car but those. '
        + 'A car that is not allowed is swapped for one that is.',
    // The picker shows only while Tournament mode is off, and then the next Confirm runs no format that could replace
    // it (ADR-0037 amendment 2026-11-11).
    orderMode: 'Who starts where on the grid.',
    // These two sit on the text that REPLACES the picker. They say who decides instead, and how to take it back.
    orderLockedChampionship: 'The championship builds the grid from its points table. Set Tournament mode '
        + 'to off to choose the order yourself.',
    orderLockedTournament: 'The class-drop builds the grid from each driver\'s class. Set Tournament mode '
        + 'to off to choose the order yourself.',
    qualiStart: 'The order drivers go out in for qualifying.',
    // The range is the server's quali.MIN_SECONDS/MAX_SECONDS pair (60 s / 1800 s), the same clamp the field's own
    // min/max mirror. A fixed pair of numbers, so it belongs in the string.
    qualiMinutes: 'How long qualifying runs, from 1 to 30 minutes.',
    orderRev: 'Flip the order, so the fastest start at the back.',
    // Names the grid this race actually starts on. The Edit button next to it is how that is changed, so the sentence
    // points at it instead of explaining what a default grid is.
    grid: panel => {
        if (panel.isDrag()) {
            return 'Which saved grid the heats line up on. The Drag mode lists only grids with a Drag layout.';
        }
        const name = defaultGridName(panel.data.grids, panel.form.race);
        if (!name) {
            return 'Which saved grid the cars line up on. This race has none yet, so the game lines them up '
                + 'by itself. Edit builds one.';
        }
        return `Which saved grid the cars line up on. This race normally uses "${name}". Edit builds `
            + 'or changes one.';
    },
    editGrid: 'Open the grid editor for the selected race.',
    // --- Assists ---
    // These four name the key the assist really sits on, read from the game's own bindings. When nothing is bound the
    // key is left out and the game's own name for the control is given instead: that game name is the ONLY string
    // that lets a player find the binding again in BeamNG's own settings, so it stays verbatim.
    //
    // DO NOT "STRAIGHTEN" WHICH FIELD EACH ONE READS. The mapping is inverted on purpose (ADR-0017 decision 3,
    // race/lock.lua M.assist_controls): BeamComp's REPAIR sits on the game's plain `recover_vehicle`, BeamComp's
    // RECOVER on `recover_vehicle_alt`. lock.lua has already swapped them, so `assistKeys.recover` IS the alternate
    // key and `assistKeys.repair` IS the plain one.
    //
    // Both also name the one condition that is invisible from the checkbox: the hold only runs while the car is
    // stopped (init.lua is_car_stationary).
    recover: panel => {
        const key = keyLabel((panel.data.assistKeys || {}).recover);
        return 'Lets drivers put a stuck or flipped car back on the track during the race: stop, then hold '
            + (key || 'the game\'s "Repair / Rewind (alternate version)" key')
            + '. Nothing happens while the car is still rolling.';
    },
    recoverSecs: panel => {
        const key = keyLabel((panel.data.assistKeys || {}).recover);
        return `How long ${key || 'the key'} has to be held before the car is moved.`;
    },
    repair: panel => {
        const key = keyLabel((panel.data.assistKeys || {}).repair);
        return 'Lets drivers fix a damaged car during the race, where it stands: stop, then hold '
            + (key || 'the game\'s "Repair / Rewind" key')
            + '. Nothing happens while the car is still rolling.';
    },
    repairSecs: panel => {
        const key = keyLabel((panel.data.assistKeys || {}).repair);
        return `How long ${key || 'the key'} has to be held before the car is fixed.`;
    },
    // --- Start ---
    // The surprising half of this mode is that the car is NOT held while the lights are lit (ADR-0043 decision 2).
    // The checkbox label carries the "you launch yourself" half; this carries what that costs.
    f1Start: 'Five red lights fill, hold for a random moment, then go out, that is GO. Your car is never '
        + 'held, so going too early costs the penalty below.',
    jumpPenalty: 'Seconds added to the final time of anyone who moves before the lights go out.',

    // --- AI ---
    aiEnabled: 'Add computer drivers to the field. They take grid slots like anyone else.',
    aiCount: 'How many computer drivers race, 1 to 16.',
    // Names the two numbers the preset fills in, read off the SAME data.aiDefaults payload the Advanced placeholders
    // read (race/ai.lua preset_defaults), so the tooltip and the placeholders can never disagree. Three branches,
    // reporting state but never guessing it: no payload (or an unknown preset) names no numbers; the empty "default"
    // option names the fallback preset's numbers as the usual case, because an aiRace track may bring its own
    // (ai.resolve_params); a picked preset's numbers are exact.
    aiPreset: panel => {
        const defaults = panel.data.aiDefaults || {};
        const presets = defaults.presets || {};
        const chosen = panel.form.aiPreset;
        const preset = presets[chosen || defaults.fallback];
        const text = 'How good the computer drivers are. It fills in the values under Advanced';
        if (!preset || typeof preset.aggr !== 'number' || typeof preset.skill !== 'number') {
            return `${text}.`;
        }
        const numbers = `${text}: aggression ${preset.aggr}, skill ${preset.skill}.`;
        return chosen ? numbers : `${numbers} Some tracks bring AI values of their own.`;
    },
    aiCar: 'What the computer drivers drive. "default" follows Car (all) where that forces one, and '
        + 'otherwise gives each driver the car that belongs to their name.',
    aiRandomTrim: 'Give each AI car a random factory version instead of the standard one.',
    aiNoBigCars: 'Leave buses, trucks and vans out of the AI draw (it goes by weight).',
    // Shown only while a vehicle limit or a car list is set. Off, the AI keep their cars (race/ai.lua limit_spec).
    aiBindLimit: 'Swaps an AI car the vehicle restrictions do not allow for one they do.',
    rosterToggle: 'Show the drivers, so you can change them one by one.',
    rollAll: 'Draw a whole new set of drivers: new names, cars colors and grid position.',
    rosterName: 'Pick this driver from the name list. A name brings its own car and color with it.',
    rosterNameRoll: 'Draw another free name, with the car and color that belong to it.',
    // Kept rather than dropped as a label repeat: the row also shows the color swatch, which the label "Car" does not
    // account for, and the adjacent Change button has its own text.
    rosterCarShown: 'The car this driver starts in, with their color.',
    rosterChange: 'Open this driver\'s car, version and color. Changes are only for this session.',
    rosterTypeShown: 'The factory version this car spawns as.',
    // The three rows of a driver whose own car the vehicle limit or the car list does not allow (race/ai.lua
    // limit_lineup). The row itself names which of the two it is.
    rosterOwnCar: 'This driver\'s own car. The vehicle restrictions do not allow it, so he races the car '
        + 'above.',
    rosterRacesIn: 'The car this driver races, because the vehicle restrictions do not allow his own.',
    rosterNoFit: 'No installed car meets the vehicle restrictions, so this driver keeps his own car.',
    rosterCar: 'The car for this one driver.',
    rosterCarRoll: 'Draw a different car for this driver.',
    rosterConfig: 'The factory version of this driver\'s car.',
    rosterConfigRoll: 'Draw a different version of the car this driver already has.',
    rosterColor: 'The color this driver spawns in.',
    rosterColorRoll: 'Draw another color.',
    rosterDone: 'Hides this driver\'s settings.',
    aiAdvanced: 'Show the driving values behind the difficulty setting.',
    // A custom track only (ADR-0069). Named the way the dropdown shows the two routes.
    trackRoute: 'How the computer drivers find their way on this custom track. Road network: over the roads from '
        + 'checkpoint to checkpoint, straight where no road reaches. Driven line: along the line recorded when the '
        + 'track was built.',
    // Names the two options the way the dropdown shows them, and says WHEN to pick the second one: the internal words
    // ("the road network") are the engine's, not the player's.
    aiRoute: 'How the computer drivers find their way. "snap (road)" keeps them on the roads. "direct '
        + '(exact)" follows the race line instead (for routes that leave the road).',
    aiAggr: 'How hard they fight for position, 0 to 1. Empty uses the value from the difficulty setting, '
        + 'shown grayed out in the field.',
    // What the game's own race missions make of a skill (race/ai.lua skill_parameters): the pull of the line into a
    // curve and the speed of a sideways move away from a car alongside.
    aiSkill: 'How well they take corners and how quickly they make room for a car beside them, 0 to 1. '
        + 'Empty uses the value from the difficulty setting.',
    aiRubber: 'How much they speed up when behind and ease off when ahead, 0 to 1. Higher keeps the field '
        + 'together.',
    aiAvoid: 'Let them steer around other cars instead of driving into them.',
    // The game AI's racing mode, the one its race missions switch on. On unless unticked.
    aiRacing: 'Let them drive like the opponents in the game\'s own races and look for a way past a slower '
        + 'car.',
    // The game AI's off-road drive style: traction control and brake control step in less. Off unless ticked.
    aiOffroad: 'For races mainly on rough ground: they ease off less when the wheels slip.',
    // --- Tournament ---
    // Every setting of this section waits for Confirm (ADR-0037 amendment 2026-11-11). Said once, here, rather than
    // on every control of the section.
    tourMode: 'Run several races as one contest, one format at a time. Changes here apply with Confirm & '
        + 'Build Grid, and off then ends the contest that is running.',
    champStatus: 'The championship running on the server right now.',
    champPreset: 'How finishing places turn into points.',
    champOrder: 'How the next grid is built from the points table.',
    // Same clamp as qualiMinutes: the request's format lands on quali.clamp too (server tour.sanitize_format), in
    // whole minutes like /championship quali=<n>.
    champQualiMinutes: 'How long qualifying runs before each championship race, from 1 to 30 minutes.',
    // The two Reset buttons are the section's only immediate controls, and they restart what RUNS, with its own
    // settings, never with the ones waiting for Confirm.
    champReset: 'Set every score back to zero now. The championship keeps running with the settings it has.',
    tourStatus: 'The class-drop tournament running on the server right now.',
    classHead: 'One class of the class drop tournament, fastest at the top. Win a race and you drop a class; '
        + 'win in the slowest class and you win the tournament.',
    classKindCar: 'Make this class one fixed car that everyone in it drives.',
    classKindCap: 'Make this class a power limit instead, so drivers keep different cars.',
    classRemove: 'Remove this class. The class drop tournament needs at least two.',
    classCar: 'The car everyone in this class drives.',
    classConfig: 'Which factory version of that car.',
    classMaxhp: 'Power limit for this class.',
    classMaxpwr: 'Horsepower-per-kilo limit for this class.',
    addClass: 'Add another class below the current ones, up to six.',
    tourOrder: 'How the grid is built for each tournament race.',
    tourReset: 'Put everyone back in the fastest class now and start the class drop tournament again, with '
        + 'the classes it has.',
    // --- Players ---
    players: 'Everyone on the server right now. "guest name" marks a player on a BeamMP guest name, which '
        + 'changes every game start. They can set their own with "/name <name>" in chat.',
    showDriverNames: 'Draws each driver\'s race name over his car, for everyone on the server, and '
        + 'saves it there. Off means no nametags at all. Race props never carry one either way.',
    remindUnnamed: 'Send a chat line to the players marked "guest name", telling them how to pick their '
        + 'own.',
    remindKeys: 'Send every player the keys his own game has for repairing his car and getting back to the '
        + 'last checkpoint.',
    // --- Presets ---
    presetSave: 'Save every race setting under a name you can load again later.',
    presetLoad: 'Show the setups saved for this map.',
    presetName: 'What to call this setup. A name that already exists is overwritten.',
    presetConfirm: 'Save the setup under this name.',
    presetRow: 'Load this setup.',
    presetDelete: 'Delete this saved setup.',
    // --- Footer ---
    // While cars wait on the grid, the server rebuilds it only for a change the field would feel (ADR-0037 amendment
    // 2026-11-11), and the grayed-out button says why it is gray and how to put the cars back.
    prepare: panel => {
        if (panel.confirmIdle()) {
            return 'The grid stands with these settings. To put the cars back on their slots, cancel the race '
                + 'and build it again.';
        }
        const text = 'Apply every setting and put the cars on the grid. Drivers are held there until you press '
            + 'Start Race.';
        if (panel.phase !== 'staging') {
            return text;
        }
        return `${text} A change to laps, assists, the start, the qualifying length, the AI difficulty or driving `
            + 'values, or the points keeps the cars where they stand.';
    },
    startRace: 'The countdown runs and the race starts.',
    close: 'Hide this panel. Your settings stay and come back when you open it again.',
    cancelRace: 'Throw the race away: nobody is scored, and the cars and props are removed. Use this when '
        + 'a race has gone wrong.',
    endRace: 'End the race now and score it as it stands. The final standings are shown and the cars stay '
        + 'on the map.',
};

// The help text of one control, or '' for an unknown key: v-bc-tip then shows nothing, a far better failure than an
// empty box hanging off a control.
export function tipText(key, panel) {
    const entry = TIPS[key];
    const text = typeof entry === 'function' ? entry(panel) : entry;
    return text || '';
}
