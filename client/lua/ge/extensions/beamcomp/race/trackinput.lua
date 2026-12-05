-- BeamComp -- the track editor's mouse mode: its engine touchpoints (ADR-0070).
--
-- Lives at lua/ge/extensions/beamcomp/race/trackinput.lua inside the client mod zip. Target: client GE (LuaJIT 5.1).
--
-- The mode's click and keys are four actions of our own in the action map BeamCompTrackMouse
-- (lua/ge/extensions/core/input/actions/beamcomp_trackmouse.json), bound by default in
-- settings/inputmaps/mouse_beamcomp_trackmouse.json and keyboard_beamcomp_trackmouse.json. The map is pushed only while
-- the mode is on, plainly, as the big map pushes its own click: the UI takes a press over itself first, and a text
-- field with the focus keeps its keys. The node grabber and the vehicle triggers, which share the left mouse button,
-- are blocked through a filter group of our own while it is. Everything else here reads the world for the mode: the
-- cursor's ray and its point on the ground, the screen centre's, the cursor position, whether the UI has the mouse,
-- whether a menu is open, the mouse button's state. Every engine call is probed and guarded (ADR-0017): a missing one
-- answers nil, never throws.
--
-- The pushed map and the filter group are engine state that outlives a GE Lua reload (ADR-0052), so M.state is only
-- this load's record of them: init.lua releases both at unload and again, unconditionally, at load.

local M = {}

local lock = require("beamcomp/race/lock")
local placement = require("beamcomp/race/placement")

local LOG_TAG = "beamcomp.track"

-- The action map the four actions name, and the files they come from. The actions file, both input maps,
-- BeamCompTrackEditor/keys.js MOUSE_KEYS and init.lua's two handlers name the same things; the UI harness compares them.
M.MAP = "BeamCompTrackMouse"
M.ACTIONS = {"beamcompTrackMouseClick", "beamcompTrackMouseDelete", "beamcompTrackMouseUndo", "beamcompTrackMouseCrosshair"}
M.ACTIONS_FILE = "/lua/ge/extensions/core/input/actions/beamcomp_trackmouse.json"
M.INPUTMAP_FILES = {
    "/settings/inputmaps/mouse_beamcomp_trackmouse.json",
    "/settings/inputmaps/keyboard_beamcomp_trackmouse.json",
}

-- How the map is pushed: plainly (o:push()), like the big map, whose panels stay clickable with button0 bound in its
-- own map (freeroam/bigMapMode.lua), and the livery editor. pushActionMapHighestPriority (o:pushFirst()) puts a map
-- ahead of the UI: it took every press on the panel in the owner's test (2026-12-05), so it is no fallback either.
M.PUSH_CALL = "pushActionMap"

-- The filter group, on the shared filter 0 every subsystem toggles its own group on (race/lock.lua).
M.FILTER_ID = 0
M.FILTER_GROUP = "beamcomp_track_mouse"

-- What the mode blocks while it is on: the node grabber (Ctrl + left button; holding Ctrl for Ctrl+Z would otherwise
-- push its map) and the vehicle triggers (a door handle under the cursor takes the left button). Names from the
-- engine's own templates; the lists below, verbatim from core/input/actionFilter.lua (BeamNG.drive 0.40), are only the
-- fallback for an engine without them, and taking one is warned about.
local BLOCKED_TEMPLATES = {
    {
        name = "nodegrabber",
        fallback = {"nodegrabberAction", "nodegrabberGrab", "nodegrabberRender", "nodegrabberStrength",
            "nodegrabberPadMode"},
    },
    {name = "vehicleTriggers", fallback = {"triggerAction0", "triggerAction1", "triggerAction2"}},
}

-- How far a ray reaches, and the window above a hit the surface below it is looked for (a wall hit lands on the
-- ground below it).
M.RAY_LENGTH = 3000.0
M.GROUND_WINDOW = 1.0

M.state = {
    pushed = false,     -- this load pushed the map
    blocked = false,    -- this load blocked the filter group
}

local function plain(v)
    return {x = v.x, y = v.y, z = v.z}
end

local function normalized(v)
    local length = math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z)
    if length < 1e-9 then
        return nil
    end
    return {x = v.x / length, y = v.y / length, z = v.z / length}
end

local function global(name)
    return rawget(_G, name)
end

-- ===== the action map and the filter ============================================================================

-- Ask the input system to read our action file and input maps. A zip BeamMP mounts at the join is not re-read by
-- itself (the actions and device bindings are cached), so this makes the same two calls BeamMP's MPKeybindsGE makes
-- after writing its own keybind files; the bindings follow 0.1 s later. Returns the line it logged.
function M.announce()
    local actions = global("core_input_actions")
    local bindings = global("core_input_bindings")
    local missing = {}
    if type(actions) == "table" and type(actions.onFileChanged) == "function" then
        pcall(actions.onFileChanged, M.ACTIONS_FILE)
    else
        missing[#missing + 1] = "core_input_actions.onFileChanged"
    end
    if type(bindings) == "table" and type(bindings.onFileChanged) == "function" then
        for _, path in ipairs(M.INPUTMAP_FILES) do
            pcall(bindings.onFileChanged, path)
        end
    else
        missing[#missing + 1] = "core_input_bindings.onFileChanged"
    end
    if #missing > 0 then
        local line = "mouse mode keys: the input system was not asked to read them, this game version has no "
            .. table.concat(missing, ", ")
        log("W", LOG_TAG, line)
        return line
    end
    local line = "mouse mode keys: asked the input system to read " .. M.ACTIONS_FILE .. " and "
        .. table.concat(M.INPUTMAP_FILES, ", ")
    log("I", LOG_TAG, line)
    return line
end

-- How many of our four actions the engine knows, or nil when its action table cannot be read. The engine's live
-- action table is the proof the files were read; a pushed map alone proves nothing about the bindings in it.
local function known_actions()
    local actions = global("core_input_actions")
    if type(actions) ~= "table" or type(actions.getActiveActions) ~= "function" then
        return nil
    end
    local ok, active = pcall(actions.getActiveActions)
    if not ok or type(active) ~= "table" then
        return nil
    end
    local known = 0
    for _, name in ipairs(M.ACTIONS) do
        if active[name] then
            known = known + 1
        end
    end
    return known
end

local function push_map()
    local object_name = M.MAP .. "ActionMap"
    local tree = global("scenetree")
    local found, object = pcall(function()
        return tree and type(tree.findObject) == "function" and tree.findObject(object_name)
    end)
    if not found or not object then
        return {ok = false, why = "the engine has no " .. object_name}
    end
    local push = global(M.PUSH_CALL)
    if type(push) ~= "function" then
        return {ok = false, why = "this game version has no " .. M.PUSH_CALL}
    end
    local ok, result = pcall(push, M.MAP)
    if not ok or result == false then
        return {ok = false, why = M.PUSH_CALL .. " failed: " .. tostring(result)}
    end
    M.state.pushed = true
    return {ok = true, via = M.PUSH_CALL}
end

-- Pop the map, pushed or not: popping a map that is not on the stack is harmless (the game's own
-- editor/createObjectTool.lua pops its map every frame).
local function pop_map()
    local pop = global("popActionMap")
    if type(pop) == "function" then
        pcall(pop, M.MAP)
    end
    M.state.pushed = false
end

-- The names to block, as a fresh array (setGroup keeps the array it is handed and serializes it across reloads, so it
-- must never be a table of this module's), and where each template's names came from.
local function blocked_names()
    local names = {}
    local sources = {}
    local all_from_engine = true
    for _, entry in ipairs(BLOCKED_TEMPLATES) do
        local from_engine = lock.template_actions(entry.name)
        all_from_engine = all_from_engine and from_engine ~= nil
        sources[#sources + 1] = (from_engine and "engine template '" or "built-in fallback for '") .. entry.name .. "'"
        for _, action in ipairs(from_engine or entry.fallback) do
            names[#names + 1] = action
        end
    end
    return names, all_from_engine, table.concat(sources, ", ")
end

-- Block (or release) the filter group. Returns {ok, filtered, total, source, unfiltered} when blocking.
local function set_blocked(blocked)
    local filter = global("core_input_actionFilter")
    if type(filter) ~= "table" or type(filter.addAction) ~= "function" or type(filter.setGroup) ~= "function" then
        M.state.blocked = false
        return {ok = false, why = "this game version has no core_input_actionFilter"}
    end
    local names, from_engine, source
    local ok, err = pcall(function()
        if blocked then
            names, from_engine, source = blocked_names()
            filter.setGroup(M.FILTER_GROUP, names)
        end
        filter.addAction(M.FILTER_ID, M.FILTER_GROUP, blocked)
    end)
    M.state.blocked = ok and blocked
    if not ok then
        return {ok = false, why = "the filter update failed: " .. tostring(err)}
    end
    if not blocked then
        return {ok = true}
    end
    local unfiltered = lock.unfiltered_actions(names) or {}
    return {ok = true, filtered = #names - #unfiltered, total = #names, from_engine = from_engine, source = source,
        unfiltered = unfiltered}
end

-- The mode starts: push the map, block the colliding actions. Returns a report for the mode's start line:
-- {push = {ok, via | why}, block = {ok, filtered, total, from_engine, source, unfiltered | why}, known = n | nil}.
function M.engage()
    return {push = push_map(), block = set_blocked(true), known = known_actions()}
end

-- The mode ends, or the extension loads or unloads: pop the map and release the group, whatever this load thinks it
-- did. Both are harmless when nothing was pushed or blocked.
function M.release()
    pop_map()
    set_blocked(false)
end

-- The report of M.engage as the clause of the mode's start line, and whether every part of it is as it should be.
function M.describe(report)
    local parts = {}
    local healthy = true
    local push = report.push
    if push.ok then
        parts[#parts + 1] = "clicks and keys through " .. M.MAP .. "ActionMap (" .. push.via .. ", below the UI)"
    else
        healthy = false
        parts[#parts + 1] = "NO clicks or keys: " .. push.why .. " (Place at crosshair still works)"
    end
    if report.known == nil then
        parts[#parts + 1] = "the engine's action table could not be read"
    else
        healthy = healthy and report.known == #M.ACTIONS
        parts[#parts + 1] = string.format("%d of %d actions known to the engine", report.known, #M.ACTIONS)
    end
    local block = report.block
    if block.ok then
        healthy = healthy and block.from_engine and #block.unfiltered == 0
        local clause = string.format("node grabber and vehicle triggers blocked, %d of %d actions filtered (names from %s)",
            block.filtered, block.total, block.source)
        if #block.unfiltered > 0 then
            clause = clause .. "; not filtered: " .. table.concat(block.unfiltered, ", ")
        end
        parts[#parts + 1] = clause
    else
        healthy = false
        parts[#parts + 1] = "node grabber NOT blocked: " .. block.why
    end
    return table.concat(parts, "; "), healthy
end

-- ===== reading the world ========================================================================================

-- The ray through the mouse cursor, {pos, dir} with a unit dir, or nil plus why not.
function M.cursor_ray()
    local get = global("getCameraMouseRay")
    if type(get) ~= "function" then
        return nil, "this game version has no getCameraMouseRay"
    end
    local ok, ray = pcall(get)
    if not ok or not ray or not ray.pos or not ray.dir then
        return nil, "getCameraMouseRay answered nothing"
    end
    local dir = normalized(plain(ray.dir))
    if not dir then
        return nil, "getCameraMouseRay answered no direction"
    end
    return {pos = plain(ray.pos), dir = dir}
end

-- The camera's position and its unit forward direction (the ray through the screen centre), or nil.
function M.camera()
    local cam = global("core_camera")
    if type(cam) ~= "table" or type(cam.getPosition) ~= "function" or type(cam.getForward) ~= "function" then
        return nil
    end
    local ok, pos, forward = pcall(function()
        return cam.getPosition(), cam.getForward()
    end)
    if not ok or not pos or not forward then
        return nil
    end
    local dir = normalized(plain(forward))
    return dir and {pos = plain(pos), dir = dir} or nil
end

-- Where `ray` meets the static world (terrain and static meshes; vehicles do not count), snapped to the surface under
-- the hit like a placed gate, or nil plus why not.
function M.ground_point(ray)
    if type(castRayStatic) ~= "function" or type(vec3) ~= "function" then
        return nil, "this game version has no castRayStatic"
    end
    local ok, distance = pcall(castRayStatic, vec3(ray.pos.x, ray.pos.y, ray.pos.z),
        vec3(ray.dir.x, ray.dir.y, ray.dir.z), M.RAY_LENGTH)
    if not ok or type(distance) ~= "number" or distance < 0 or distance >= M.RAY_LENGTH then
        return nil, string.format("nothing within %.0f m", M.RAY_LENGTH)
    end
    local hit = {
        x = ray.pos.x + ray.dir.x * distance,
        y = ray.pos.y + ray.dir.y * distance,
        z = ray.pos.z + ray.dir.z * distance,
    }
    hit.z = placement.ground_z(hit.x, hit.y, hit.z, M.GROUND_WINDOW) or hit.z
    return hit
end

-- The cursor position in screen pixels and the call that answered, or nil, nil, "none". The Canvas object's own calls,
-- the ones core/vehicleTriggers.lua reads the cursor with.
function M.cursor_xy()
    local tree = global("scenetree")
    local canvas = tree and type(tree.findObject) == "function" and tree.findObject("Canvas") or nil
    if not canvas then
        return nil, nil, "none"
    end
    if canvas.getCursorPosXY then
        local ok, x, y = pcall(canvas.getCursorPosXY, canvas)
        if ok and type(x) == "number" and type(y) == "number" then
            return x, y, "Canvas:getCursorPosXY"
        end
    end
    if canvas.getCursorPos then
        local ok, point = pcall(canvas.getCursorPos, canvas)
        if ok and point and type(point.x) == "number" and type(point.y) == "number" then
            return point.x, point.y, "Canvas:getCursorPos"
        end
    end
    return nil, nil, "none"
end

-- Whether the UI has the mouse (the cursor is over a panel), or nil when this game version cannot say. The UI takes a
-- press over itself before the pushed map, so a press that arrives while this is true is one that should not have.
function M.ui_has_mouse()
    local get = global("getCEFFocusMouse")
    if type(get) ~= "function" then
        return nil
    end
    local ok, focus = pcall(get)
    return ok and focus == true
end

-- Whether a menu or a popup holds the input (the engine's menu action maps are on): then the mode's keys stand down,
-- so a menu's own Delete or Enter never also changes the track.
function M.menu_open()
    local bindings = global("core_input_bindings")
    if type(bindings) ~= "table" then
        return false
    end
    if type(bindings.getMenuActionMapEnabled) == "function" then
        local ok, enabled = pcall(bindings.getMenuActionMapEnabled)
        if ok then
            return enabled == true
        end
    end
    return bindings.isMenuActive == true
end

-- The left mouse button's state as ImGui reads it, or nil when it cannot. Only ever used to END a gesture whose
-- release never arrived, never to start one.
function M.button_down()
    local imgui = global("ui_imgui")
    if type(imgui) ~= "table" or type(imgui.IsMouseDown) ~= "function" then
        return nil
    end
    local ok, down = pcall(imgui.IsMouseDown, 0)
    if not ok then
        return nil
    end
    return down == true
end

-- Whether the free camera is the active camera, or nil when this game version cannot say.
function M.is_free_camera()
    local cmds = global("commands")
    if type(cmds) ~= "table" or type(cmds.isFreeCamera) ~= "function" then
        return nil
    end
    local ok, free = pcall(cmds.isFreeCamera)
    if not ok then
        return nil
    end
    return free == true
end

return M
