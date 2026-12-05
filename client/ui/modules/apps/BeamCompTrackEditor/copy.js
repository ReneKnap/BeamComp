// Hover help copy (ADR-0049), one entry per control, shown by v-bc-tip after a deliberate hover. The markup carries
// only the key, through the editor's tip(key); a harness check matches the two both ways.
//
// STYLE (memory beamcomp-tooltip-copy-style): say what the control does, then stop. Units live here, not in the
// captions. No dashes. An entry may be a FUNCTION of the panel state where the answer depends on it.

export const TIPS = {
    newName: 'The name of the new track. Letters, digits, hyphens and underscores, no spaces.',
    newKind: 'Circuit: laps that finish on the start line. Sprint: from the start to a finish of its own.',
    newTrack: 'Start building a new track on this map.',
    startOver({ dirty }) {
        return dirty ? 'Start a new track. Your unsaved changes are lost, so it asks twice.' : 'Start a new track.';
    },
    savedTracks: 'The tracks saved on this map.',
    trackRow({ dirty }) {
        return dirty ? 'Open this track. Your unsaved changes are lost, so it asks twice.' : 'Open this track.';
    },
    trackDelete: 'Delete this track and its saved grids.',
    kind: 'Circuit: laps that finish on the start line. Sprint: from the start to a finish of its own.',
    laps: 'How many laps a race runs when the race setup names none.',
    aiRoute: 'How the computer drivers find their way. Road network: over the roads from checkpoint to checkpoint. '
        + 'Driven line: along the line you drove while placing the track.',
    placeStart: 'Put the start line at your car, facing the way the car points. Starts recording the driven line.',
    placeCheckpoint: 'Put a checkpoint at your car, facing the way the car points.',
    placeFinish: 'Put the finish at your car. Ends the driven line.',
    keys: 'The keys that do the same as the three buttons, so you can place while driving.',
    bindKeys: 'Open the window where these keys are set.',
    freeCamera({ mouse }) {
        return mouse ? 'Back to the car.' : 'Fly the free camera over the map and place the gates with the mouse.';
    },
    armStart({ armed }) {
        return armed === 'start' ? 'The next click in the world sets the start. Click here again to stop.'
            : 'The next click in the world sets the start.';
    },
    armFinish({ armed }) {
        return armed === 'finish' ? 'The next click in the world sets the finish. Click here again to stop.'
            : 'The next click in the world sets the finish.';
    },
    placeCrosshair: 'Place a gate, or the armed start or finish, where the crosshair points.',
    mouseKeys: 'These keys work while the free camera is on.',
    width: 'How wide the next checkpoints are, in meters.',
    recording: 'The line you drive is recorded from the start on. The computer drivers can follow it.',
    stopRecording: 'Stop recording the driven line. A circuit\'s line is closed back to the start.',
    gate: 'Select this gate to tune it.',
    prevGate: 'Select the previous gate.',
    nextGate: 'Select the next gate.',
    along: 'Moves the gate forward or back along its own direction, in meters.',
    across: 'Moves the gate right or left of its own direction, in meters.',
    height: 'Raises or lowers the gate, in meters.',
    turn: 'Turns the gate, in degrees.',
    gateWidth: 'How wide this gate is, in meters.',
    deleteGate: 'Delete this gate.',
    undo({ undoWhat }) {
        return undoWhat ? `Undo the last change: ${undoWhat}.` : 'Undo the last change.';
    },
    insertGate: 'Add a checkpoint after this gate. It goes to your car when the car is within 100 m of the way to '
        + 'the next gate, else halfway there.',
    saveName: 'The name the track is saved under and raced as. Letters, digits, hyphens and underscores, no spaces.',
    save({ overwriteArmed }) {
        return overwriteArmed ? 'A track of this name exists. Click again to replace it.'
            : 'Save the track on the server, for every race admin on this map.';
    },
    toGrid: 'Open the grid editor on this track, to build its starting grid. Save first.',
    close({ dirty }) {
        return dirty ? 'Close the editor. Your unsaved changes are lost, so it asks twice.' : 'Close the editor.';
    },
};

// The help text for `key`, '' for an unknown key (v-bc-tip then shows nothing). A function entry gets `context` and is
// read again on every hover.
export function tipText(key, context) {
    const entry = TIPS[key];
    const text = typeof entry === 'function' ? entry(context) : entry;
    return text || '';
}
