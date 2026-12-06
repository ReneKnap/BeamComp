// The track editor's mouse mode gets its click and keys from an action map of its own (ADR-0070): an action file and two
// input maps shipped in the client zip, named again in race/trackinput.lua. Nothing at runtime checks that these agree,
// and nothing in the game checks that a default binding of ours collides with nothing, so both are checked here, the
// collisions against the installed game (BEAMNG_DIR).

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { GAME_DIR } from '../lib/game.mjs';
import { REPO_DIR } from '../lib/vfs.mjs';

const CLIENT = path.join(REPO_DIR, 'client');
const ACTIONS_FILE = '/lua/ge/extensions/core/input/actions/beamcomp_trackmouse.json';
const INPUTMAPS = {
    mouse: '/settings/inputmaps/mouse_beamcomp_trackmouse.json',
    keyboard: '/settings/inputmaps/keyboard_beamcomp_trackmouse.json',
};
const MAP = 'BeamCompTrackMouse';

// BeamNG's own JSON allows line comments and trailing commas; ours is strict.
function readLenient(file) {
    const text = fs.readFileSync(file, 'utf8').replace(/^\s*\/\/.*$/gm, '').replace(/,(\s*[}\]])/g, '$1');
    return JSON.parse(text);
}

function readShipped(gamePath) {
    return JSON.parse(fs.readFileSync(path.join(CLIENT, gamePath), 'utf8'));
}

// The map an action's bindings land in, by the rules of core/input/actions.lua actionToCommands.
function actionMapOf(action) {
    if (action.actionMap) {
        return action.actionMap;
    }
    if (action.ctx === 'vlua') {
        return 'VehicleCommon';
    }
    return action.cat === 'menu' ? 'Menu' : 'Normal';
}

function shippedBindings() {
    return Object.entries(INPUTMAPS).flatMap(([device, gamePath]) => readShipped(gamePath).bindings
        .map(binding => ({ device, control: binding.control, action: binding.action })));
}

test('the input maps bind only our actions, one default each, in our own map; the click on the mouse, the keys on the keyboard', () => {
    const actions = readShipped(ACTIONS_FILE);
    const bindings = shippedBindings();
    assert.deepEqual(bindings.map(binding => binding.action).sort(), Object.keys(actions).sort(), 'one default binding per action');
    for (const [name, action] of Object.entries(actions)) {
        assert.equal(action.actionMap, MAP, `${name} lives in ${MAP}`);
        assert.equal(action.ctx, 'tlua', `${name} runs in GE`);
        assert.equal(action.cat, 'gameplay', `${name} sits in a category the engine has`);
        assert.ok(!/--|—|–/.test(`${action.title} ${action.desc}`), `${name}: no dash in the copy`);
    }
    assert.deepEqual(bindings.filter(binding => binding.device === 'mouse').map(binding => binding.control), ['button0']);
    assert.ok(bindings.filter(binding => binding.device === 'keyboard').every(binding => binding.control !== 'button0'));
});

test('the input maps carry nothing but bindings, so they never overwrite a device header field when merged', () => {
    for (const gamePath of Object.values(INPUTMAPS)) {
        assert.deepEqual(Object.keys(readShipped(gamePath)), ['bindings'], gamePath);
    }
});

test('race/trackinput.lua names the map, the four actions and the three files that ship', () => {
    const lua = fs.readFileSync(path.join(CLIENT, 'lua/ge/extensions/beamcomp/race/trackinput.lua'), 'utf8');
    assert.equal(lua.match(/^M\.MAP = "([^"]+)"/m)[1], MAP);
    const actions = [...lua.match(/^M\.ACTIONS = \{([^}]*)\}/m)[1].matchAll(/"([^"]+)"/g)].map(match => match[1]);
    assert.deepEqual(actions.sort(), Object.keys(readShipped(ACTIONS_FILE)).sort());
    assert.equal(lua.match(/^M\.ACTIONS_FILE = "([^"]+)"/m)[1], ACTIONS_FILE);
    const files = [...lua.match(/^M\.INPUTMAP_FILES = \{([^}]*)\}/m)[1].matchAll(/"([^"]+)"/g)].map(match => match[1]);
    assert.deepEqual(files.sort(), Object.values(INPUTMAPS).sort());
    for (const gamePath of [ACTIONS_FILE, ...files]) {
        assert.ok(fs.existsSync(path.join(CLIENT, gamePath)), `${gamePath} ships`);
    }
});

// Measured 2026-12-05 against the 0.40 install (ADR-0070): every default binding on our four controls sits in a map
// that is off in free roam (MenuIndependent: every gameplay route switches it off), belongs to the World Editor, the
// flowgraph, the big map or the livery editor, or is blocked by the mode (Nodegrabber, VehicleInteraction0). A game
// update that adds a binding on one of them fails here, with the new one named.
const MEASURED_COLLISIONS = [
    'button0 ApplyDecal LiveriesDecalTransform',
    'button0 bigMapMouseClick BigMap',
    'button0 nodegrabberGrab Nodegrabber',
    'button0 triggerAction0 VehicleInteraction0',
    'ctrl z dynamicDecalsUndo dynamicDecals',
    'ctrl z editorUndo Editor',
    'ctrl z flowgraphUndo FlowgraphMain',
    'delete cui_context MenuIndependent',
    'delete editorDeleteSelection Editor',
    'delete flowgraphDeleteSelection Flowgraph',
    'enter finishPathLayer dynamicDecals',
    'enter menu_item_select MenuIndependent',
    'enter nodelibCreate NodeLibrary',
    'enter objectToolSelect CreateObjectTool',
];

test("the game's default bindings on our controls are exactly the measured ones, none in a map live in free roam", () => {
    const actionsDir = path.join(GAME_DIR, 'lua/ge/extensions/core/input/actions');
    const gameActions = {};
    for (const file of fs.readdirSync(actionsDir).filter(name => name.endsWith('.json'))) {
        Object.assign(gameActions, readLenient(path.join(actionsDir, file)));
    }
    const ours = new Map(shippedBindings().map(binding => [binding.control, binding.device]));
    const mapsDir = path.join(GAME_DIR, 'settings/inputmaps');
    const found = new Set();
    for (const file of fs.readdirSync(mapsDir).filter(name => /^(keyboard|mouse).*\.json$/.test(name))) {
        const device = file.startsWith('mouse') ? 'mouse' : 'keyboard';
        for (const binding of readLenient(path.join(mapsDir, file)).bindings || []) {
            if (ours.get(binding.control) === device && gameActions[binding.action]) {
                found.add(`${binding.control} ${binding.action} ${actionMapOf(gameActions[binding.action])}`);
            }
        }
    }
    assert.deepEqual([...found].sort(), MEASURED_COLLISIONS);
});
