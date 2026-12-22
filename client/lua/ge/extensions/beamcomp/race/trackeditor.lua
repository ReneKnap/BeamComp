-- BeamComp -- the track editor's session (ADR-0069): one custom track being built, placed and tuned.
--
-- Lives at lua/ge/extensions/beamcomp/race/trackeditor.lua inside the client mod zip. Target: client GE (LuaJIT
-- 5.1). Plain tables only, no engine handles, no engine calls: init.lua's M.tracks reads the car, grounds a moved
-- gate through M.ground (placement.ground_z, installed at load), draws M.draw_list with debugDrawer and talks to
-- the server. A GE Lua reload drops the session with nothing to clean up, like race/grideditor.lua.
--
-- The course is ONE list of gates in race order (ADR-0069 amendment 2026-12-05): the first is the start, every further
-- gate a checkpoint, and on a sprint the last one is the finish; a circuit finishes on its start
-- (customtrack.gate_role). Nothing sets a start or a finish of its own: placing appends, the kind decides what the
-- last gate is, and switching the kind re-reads the same list. A stored record (start, checkpoints, a sprint's finish)
-- is that list cut into its three parts.
--
-- A gate is placed where the car stands, facing its heading (its ANCHOR), and tuned with five knobs that are
-- offsets from that anchor: along and across its own heading, height, turn, and its width. The offsets are what
-- the panel shows and types, so a knob reads 0 on a freshly placed gate; saving bakes them into the stored pose
-- and loading starts every gate over from that pose.
--
-- Every change to the course is one step on the session's undo stack (M.undo): a snapshot of the gates and the
-- selection from before the change. A run of changes to the same knob on the same gate is one step. A step that
-- changed the driven line (a gate placed from the car) also keeps the line and the recording state, and gives them
-- back.
--
-- The track's parts (barriers, signs, rows of them) live in the same session, so save, load, undo and the unsaved flag
-- cover them; race/parteditor.lua changes them.

local M = {}

local customtrack = require("beamcomp/race/customtrack")
local checkpoints = require("beamcomp/race/checkpoints")
local trackparts = require("beamcomp/race/trackparts")

-- The five knobs of the selected gate, their bounds. Width is absolute, the other four are offsets.
M.KNOBS = {
    along = {min = -200, max = 200},
    across = {min = -200, max = 200},
    height = {min = -20, max = 20},
    turn = {min = -180, max = 180},
    width = {min = customtrack.MIN_WIDTH, max = customtrack.MAX_WIDTH},
}

-- Insert puts the new gate at the car when the car stands this close to the stretch between the selected gate
-- and the next one, else halfway between the two.
M.INSERT_REACH = 100.0

-- A circuit's recording ends by itself when the car crosses the start line again after at least one gate and
-- this many metres of line, and the line is closed onto the start.
M.AUTO_STOP_DISTANCE = 100.0

-- The driven line is drawn only near the car: past this it is not worth a draw call every frame.
M.LINE_DRAW_REACH = 300.0

-- How many changes the undo stack keeps; the oldest goes first.
M.UNDO_LIMIT = 30

-- (x, y, z) -> the surface height under (x, y), or nil. init.lua installs placement.ground_z; nil headless, and
-- a moved gate then keeps the height it was placed at.
M.ground = nil

local COLORS = {
    start = {r = 0.25, g = 0.9, b = 0.35, a = 0.9},
    gate = {r = 0.35, g = 0.85, b = 1.0, a = 0.85},
    finish = {r = 1.0, g = 0.3, b = 0.3, a = 0.9},
    selected = {r = 1.0, g = 0.85, b = 0.2, a = 0.95},
    line = {r = 1.0, g = 1.0, b = 1.0, a = 0.55},
    label_bg = {r = 0, g = 0, b = 0, a = 255},
}
local POST_RADIUS = 0.15
local SELECTED_POST_RADIUS = 0.28
local POST_BELOW = 0.6
local POST_ABOVE = 2.6
local BAR_RADIUS = 0.08
local ARROW_LENGTH = 2.5
local ARROW_RADIUS = 0.07
local LINE_RADIUS = 0.07
local LINE_LIFT = 0.25
-- The mouse mode's extras: the lines between consecutive gates, and a grab handle at each post of the selected gate.
local COURSE_LINE_RADIUS = 0.05
local COURSE_LINE_LIFT = 0.3
local COURSE_LINE_COLOR = {r = 1.0, g = 1.0, b = 1.0, a = 0.4}
local HANDLE_RADIUS = 0.6
local HANDLE_BELOW = 0.05
local HANDLE_ABOVE = 0.25

local function fresh_state(session)
    return {
        active = false,
        session = session or 0,   -- bumped by every session start; never reset
        version = 0,              -- bumped by every change, for the draw cache
        map = nil,
        name = "",
        saved_name = nil,         -- the name this session was last saved or loaded under
        kind = "circuit",
        laps = customtrack.DEFAULT_LAPS,
        ai_route = "road",
        width = customtrack.STANDARD_WIDTH,
        gates = {},               -- the course in race order: the start, the checkpoints, a sprint's finish last
        line = {},
        recording = false,
        travelled = 0,
        last_position = nil,
        selected = nil,           -- the selected gate's position in `gates`
        parts = trackparts.read(nil), -- {shapes, items}; both lists are replaced or appended to, their entries never changed
        part = nil,               -- the selected part's index in `parts.items`
        dirty = false,
        saving_version = nil,     -- the version the last record handed to the server was taken at
        undo = {},                -- {what, snapshot, knob?, gate?}, the newest last
        pending = nil,            -- {what, snapshot}: a change in progress over several frames (M.begin_edit)
    }
end

M.state = fresh_state()

local draw_cache = {version = -1, items = nil}

local function clamp(value, bounds)
    return math.max(bounds.min, math.min(bounds.max, value))
end

local function changed()
    M.state.version = M.state.version + 1
    M.state.dirty = true
end

local function horizontal_distance(a, b)
    local dx, dy = a.x - b.x, a.y - b.y
    return math.sqrt(dx * dx + dy * dy)
end

-- A gate placed at `pose` {x, y, z, h, lift?}, with the width `width` and no offsets. `line_index` is set when it is
-- placed from the car while the driven line is recorded: the index of its point on the line.
local function new_gate(pose, width)
    return {
        anchor = {x = pose.x, y = pose.y, z = pose.z, h = pose.h % 360},
        lift = pose.lift,
        along = 0,
        across = 0,
        height = 0,
        turn = 0,
        w = clamp(width, M.KNOBS.width),
        moved_z = nil,
        line_index = nil,
    }
end

-- The right of a heading's travel direction, on the ground plane.
local function right_of(forward)
    return {x = forward.y, y = -forward.x}
end

local function is_moved(gate)
    return gate.along ~= 0 or gate.across ~= 0
end

-- Where the anchor moved by `along` / `across` lands, on the ground plane.
local function moved_xy(gate)
    local anchor = gate.anchor
    local forward = customtrack.heading_vector(anchor.h)
    local right = right_of(forward)
    return anchor.x + forward.x * gate.along + right.x * gate.across,
        anchor.y + forward.y * gate.along + right.y * gate.across
end

-- How high the gate's anchor stands above the surface (its lift), or false when the surface is unknown. A gate loaded
-- from the server learns it here, the first time it is moved.
local function learn_lift(gate)
    if gate.lift == nil then
        local anchor = gate.anchor
        local under_anchor = M.ground(anchor.x, anchor.y, anchor.z)
        gate.lift = under_anchor and (anchor.z - under_anchor) or false
    end
    return gate.lift
end

-- The height of a moved gate: the surface under its new spot plus the height its anchor stood above the surface
-- (lift), so a gate slid along a slope stays on it. Without a surface answer it keeps its anchor's height.
local function grounded_z(gate)
    local anchor = gate.anchor
    if not is_moved(gate) or not M.ground or not learn_lift(gate) then
        return anchor.z
    end
    local x, y = moved_xy(gate)
    local surface = M.ground(x, y, anchor.z)
    return surface and (surface + gate.lift) or anchor.z
end

-- Start the gate over at (x, y, z) facing `heading`: a new anchor, so its along, across and turn knobs read 0 again.
-- Its height knob and its lift stay.
local function reanchor(gate, x, y, z, heading)
    gate.anchor = {x = x, y = y, z = z, h = heading % 360}
    gate.along = 0
    gate.across = 0
    gate.turn = 0
    gate.moved_z = nil
end

-- The gate's pose as it would be saved: {x, y, z, h, w}.
local function pose_of(gate)
    local x, y = moved_xy(gate)
    local z = is_moved(gate) and gate.moved_z or gate.anchor.z
    return {x = x, y = y, z = z + gate.height, h = (gate.anchor.h + gate.turn) % 360, w = gate.w}
end

-- The course entry of the gate at `position` of a course of `count` gates: {kind = "start" | "gate" | "finish", index
-- (a checkpoint's number, 0 otherwise), label}.
local function entry_at(position, count)
    local role, number = customtrack.gate_role(position, count, M.state.kind)
    if role == "start" then
        return {kind = "start", index = 0, label = "Start"}
    end
    if role == "finish" then
        return {kind = "finish", index = 0, label = "Finish"}
    end
    return {kind = "gate", index = number, label = "CP " .. number}
end

-- The course in race order as {kind, index, gate, label}: the start, the checkpoints, a sprint's finish.
function M.course()
    local gates = M.state.gates
    local course = {}
    for position, gate in ipairs(gates) do
        local entry = entry_at(position, #gates)
        entry.gate = gate
        course[position] = entry
    end
    return course
end

-- The 1-based position of the selection in the course, or nil.
function M.selected_position()
    local position = M.state.selected
    if position and M.state.gates[position] then
        return position
    end
    return nil
end

local function selected_entry()
    local position = M.selected_position()
    return position and M.course()[position] or nil
end

local function selected_gate()
    local entry = selected_entry()
    return entry and entry.gate or nil
end

-- How an undo step names a gate: "the start", "CP 3", "the finish". Takes a course entry (M.course or M.course_poses).
function M.step_name(entry)
    if entry.kind == "start" then
        return "the start"
    end
    if entry.kind == "finish" then
        return "the finish"
    end
    return entry.label
end
local step_name = M.step_name

-- The name the gate at `position` gets once the course holds `count` gates: what an undo step calls a gate that is about
-- to be placed.
function M.gate_name(position, count)
    return customtrack.gate_name(position, count, M.state.kind)
end

-- ===== undo =====================================================================================================

local function copy_gate(gate)
    if not gate then
        return nil
    end
    local anchor = gate.anchor
    return {
        anchor = {x = anchor.x, y = anchor.y, z = anchor.z, h = anchor.h},
        lift = gate.lift,
        along = gate.along,
        across = gate.across,
        height = gate.height,
        turn = gate.turn,
        w = gate.w,
        moved_z = gate.moved_z,
        line_index = gate.line_index,
    }
end

local function copy_point(point)
    return point and {x = point.x, y = point.y, z = point.z} or nil
end

-- The parts as an undo step keeps them: lists of their own over the same entries, which no edit changes in place.
local function copy_parts(parts)
    return trackparts.read({parts = parts})
end

-- The course as it stands, as copies: what one undo step gives back. `with_line` keeps the driven line and the
-- recording state too, for a step that changes them.
local function snapshot(with_line)
    local state = M.state
    local snap = {gates = {}, selected = state.selected, parts = copy_parts(state.parts), part = state.part}
    for i, gate in ipairs(state.gates) do
        snap.gates[i] = copy_gate(gate)
    end
    if with_line then
        snap.line = {}
        for i, point in ipairs(state.line) do
            snap.line[i] = copy_point(point)
        end
        snap.recording = state.recording
        snap.travelled = state.travelled
        snap.last_position = copy_point(state.last_position)
    end
    return snap
end

-- Put a snapshot back. A selection the course no longer has falls back to the start.
local function restore(snap)
    local state = M.state
    state.gates = snap.gates
    state.selected = snap.selected
    state.parts = snap.parts
    state.part = snap.part
    if snap.line then
        state.line = snap.line
        state.recording = snap.recording
        state.travelled = snap.travelled
        state.last_position = snap.last_position
    end
    if not M.selected_position() then
        state.selected = #state.gates > 0 and 1 or nil
    end
end

local function push_step(step)
    local stack = M.state.undo
    stack[#stack + 1] = step
    if #stack > M.UNDO_LIMIT then
        table.remove(stack, 1)
    end
end

-- Push one undo step: the course from before the change `what` is about to make. `options.line` keeps the driven
-- line with it; `options.knob` and `options.gate` mark a knob change, which the next change of the same knob on the
-- same gate joins (continues_knob_run).
local function record(what, options)
    options = options or {}
    push_step({what = what, snapshot = snapshot(options.line), knob = options.knob, gate = options.gate})
end

-- A change made over several frames, a hold or a drag of the mouse mode: begin_edit keeps the course as it is now,
-- the change follows, commit_edit makes all of it one undo step named `what`, and cancel_edit puts the kept course
-- back instead. The mouse never touches the driven line, so the step keeps none.
function M.begin_edit(what)
    M.state.pending = {what = what, snapshot = snapshot(false), version = M.state.version}
end

function M.commit_edit()
    local pending = M.state.pending
    M.state.pending = nil
    if pending then
        push_step({what = pending.what, snapshot = pending.snapshot})
    end
end

-- A change that changed nothing yet (a refused placement) is simply dropped, so the track does not read unsaved.
function M.cancel_edit()
    local pending = M.state.pending
    M.state.pending = nil
    if pending and pending.version ~= M.state.version then
        restore(pending.snapshot)
        changed()
    end
end

-- A change the parts editor (race/parteditor.lua) made to M.state.parts: it counts like any other.
M.touch = changed

-- Push the undo step of a parts knob that turns the item `before` into `after`, unless the newest step is the same knob's
-- and ended in `before`: then this change joins it.
function M.record_part_knob(what, knob, before, after)
    local top = M.state.undo[#M.state.undo]
    if not (top and top.knob == knob and top.gate == before) then
        record(what, {knob = knob})
        top = M.state.undo[#M.state.undo]
    end
    top.gate = after
end

-- Whether a change of `knob` on `gate` continues the run the newest step started. Any other step, and an undo,
-- end the run: the gate is compared by its table, a restored course is made of copies, and M.undo drops the table a
-- parts step ended in.
local function continues_knob_run(knob, gate)
    local top = M.state.undo[#M.state.undo]
    return top ~= nil and top.knob == knob and top.gate == gate
end

-- Undo the newest step. Returns true plus what it undid, or nil plus why not.
function M.undo()
    local state = M.state
    if not state.active then
        return nil, "Open or start a track first."
    end
    if state.pending then
        return nil, "Let go of the mouse first."
    end
    local step = table.remove(state.undo)
    if not step then
        return nil, "Nothing to undo."
    end
    restore(step.snapshot)
    changed()
    if state.undo[#state.undo] then
        state.undo[#state.undo].gate = nil
    end
    return true, step.what
end

-- ===== the session ==============================================================================================

-- Start a new track on `map`. Returns true, or nil plus why not.
function M.new(map, name, kind)
    if not map then
        return nil, "No map is loaded."
    end
    local state = fresh_state(M.state.session + 1)
    state.active = true
    state.map = map
    state.name = type(name) == "string" and name or ""
    state.kind = kind == "sprint" and "sprint" or "circuit"
    M.state = state
    return true
end

-- Open a stored record for editing: its start, its checkpoints and a sprint's finish become the list. Every gate starts
-- over from its stored pose; the record's driven line stays. A circuit's stray finish is not part of its course, here
-- as in the race.
function M.open(map, name, record)
    if not map then
        return nil, "No map is loaded."
    end
    local course, reason = customtrack.course(record)
    if not course then
        return nil, reason
    end
    local state = fresh_state(M.state.session + 1)
    state.active = true
    state.map = map
    state.name = name
    state.saved_name = name
    state.kind = record.kind == "sprint" and "sprint" or "circuit"
    state.laps = math.floor(tonumber(record.laps) or customtrack.DEFAULT_LAPS)
    state.ai_route = record.aiRoute == "line" and "line" or "road"
    state.width = clamp(tonumber(record.width) or customtrack.STANDARD_WIDTH, M.KNOBS.width)
    for _, entry in ipairs(course) do
        state.gates[#state.gates + 1] = new_gate(entry.gate, entry.gate.w)
    end
    for _, point in ipairs(type(record.line) == "table" and record.line or {}) do
        state.line[#state.line + 1] = {x = point.x, y = point.y, z = point.z}
    end
    state.parts = trackparts.read(record)
    state.selected = 1
    M.state = state
    return true
end

function M.clear()
    M.state = fresh_state(M.state.session)
end

-- ===== placing from the car =====================================================================================

local function start_recording(pose)
    local state = M.state
    state.line = {{x = pose.x, y = pose.y, z = pose.z}}
    state.recording = true
    state.travelled = 0
    state.last_position = {x = pose.x, y = pose.y, z = pose.z}
end

-- Close the line onto the start (a circuit's line ends where it began).
local function close_line()
    local state = M.state
    local first = state.line[1]
    local last = state.line[#state.line]
    if first and last and horizontal_distance(first, last) > 1 then
        state.line[#state.line + 1] = {x = first.x, y = first.y, z = first.z}
    end
end

-- Put the car's point for `gate` on the line being recorded and remember where: a sprint's line ends there while the
-- gate is its finish (line_to_finish).
local function mark_on_line(gate, pose)
    local state = M.state
    local last = state.line[#state.line]
    if not last or horizontal_distance(last, pose) > 0.01 or math.abs(last.z - pose.z) > 0.01 then
        state.line[#state.line + 1] = {x = pose.x, y = pose.y, z = pose.z}
    end
    gate.line_index = #state.line
end

-- The driven line as a sprint ends: at its finish's point when the finish was placed from the car while the line was
-- recorded, so what was driven past the finish is not part of the route. Any other line as it stands.
local function line_to_finish()
    local state = M.state
    local line = state.line
    local finish = state.gates[#state.gates]
    if state.kind ~= "sprint" or #state.gates < 2 or not finish.line_index or finish.line_index > #line then
        return line
    end
    local cut = {}
    for i = 1, finish.line_index do
        cut[i] = line[i]
    end
    return cut
end

-- Place the next gate at `pose` {x, y, z, h, lift?}: the car's. It goes after the last: the first is the start and
-- starts the driven line from it, and on a sprint the newest is the finish. While the line is recorded the gate marks
-- its point on it. Returns true plus the placed gate's name ("the start", "CP n", "the finish"), or nil plus why not.
function M.place(pose)
    local state = M.state
    if not state.active then
        return nil, "Open or start a track first."
    end
    local position = #state.gates + 1
    local name = M.gate_name(position, position)
    record("place " .. name, {line = true})
    local gate = new_gate(pose, state.width)
    state.gates[position] = gate
    state.selected = position
    if position == 1 then
        start_recording(pose)
    end
    if state.recording then
        mark_on_line(gate, pose)
    end
    changed()
    return true, name
end

-- Feed the car's position, every frame while recording. Returns "closed" when a circuit's line just closed on the
-- start line, "sampled" when a point was added, else nil.
function M.record(position)
    local state = M.state
    if not state.active or not state.recording or not position then
        return nil
    end
    local last_frame = state.last_position
    state.last_position = {x = position.x, y = position.y, z = position.z}
    if state.kind == "circuit" and #state.gates >= 2 and state.travelled >= M.AUTO_STOP_DISTANCE and last_frame then
        local start_pose = pose_of(state.gates[1])
        local line_gate = {
            pos = {x = start_pose.x, y = start_pose.y, z = start_pose.z},
            radius = start_pose.w / 2,
            normal = customtrack.heading_vector(start_pose.h),
        }
        if checkpoints.segment_hits(last_frame, position, line_gate) then
            state.recording = false
            close_line()
            changed()
            return "closed"
        end
    end
    local last_sample = state.line[#state.line]
    local step = last_sample and horizontal_distance(last_sample, position) or customtrack.LINE_SAMPLE_SPACING
    if step >= customtrack.LINE_SAMPLE_SPACING then
        state.line[#state.line + 1] = {x = position.x, y = position.y, z = position.z}
        state.travelled = state.travelled + step
        changed()
        return "sampled"
    end
    return nil
end

-- Stop recording the driven line. A circuit's line is closed onto the start, a sprint's ends at its finish
-- (line_to_finish).
function M.stop_recording()
    local state = M.state
    if not state.recording then
        return nil, "Nothing is being recorded."
    end
    state.recording = false
    if state.kind == "circuit" then
        close_line()
    else
        state.line = line_to_finish()
    end
    changed()
    return true
end

-- ===== selecting and tuning =====================================================================================

function M.select(position)
    position = tonumber(position)
    if not position or not M.state.gates[position] then
        return nil, "No such gate."
    end
    M.state.selected = position
    M.state.version = M.state.version + 1
    return true
end

-- Select the previous (-1) or next (+1) gate, wrapping around.
function M.step(delta)
    local course = M.course()
    if #course == 0 then
        return nil, "No gate yet."
    end
    local position = M.selected_position() or 0
    local target = ((position - 1 + (tonumber(delta) or 0)) % #course) + 1
    return M.select(target)
end

-- Set one knob of the selected gate to `value` (clamped). Returns true plus the applied value, or nil plus why not.
function M.set_knob(knob, value)
    local bounds = M.KNOBS[knob]
    local number = tonumber(value)
    if not bounds then
        return nil, "Unknown setting '" .. tostring(knob) .. "'."
    end
    if not number or number ~= number then
        return nil, "Type a number."
    end
    local entry = selected_entry()
    if not entry then
        return nil, "Select a gate first."
    end
    local gate = entry.gate
    number = clamp(number, bounds)
    local current = knob == "width" and gate.w or gate[knob]
    if number ~= current and not continues_knob_run(knob, gate) then
        record(knob .. " of " .. step_name(entry), {knob = knob, gate = gate})
    end
    if knob == "width" then
        gate.w = number
    else
        gate[knob] = number
    end
    if knob == "along" or knob == "across" then
        gate.moved_z = grounded_z(gate)
    end
    changed()
    return true, number
end

-- The width the next placed gate gets.
function M.set_width(value)
    local number = tonumber(value)
    if not number or number ~= number then
        return nil, "Type a number."
    end
    M.state.width = clamp(number, M.KNOBS.width)
    M.state.version = M.state.version + 1
    return true, M.state.width
end

-- Delete the selected gate. The gates after it move up: deleting the start makes the next gate the start, deleting a
-- sprint's finish makes the gate before it the finish. The selection stays at its position, or goes to the new last.
function M.delete_selected()
    local state = M.state
    local position = M.selected_position()
    if not position then
        return nil, "Select a gate first."
    end
    record("delete " .. step_name(M.course()[position]))
    table.remove(state.gates, position)
    state.selected = #state.gates > 0 and math.min(position, #state.gates) or nil
    changed()
    return true
end

-- Insert a checkpoint after the selected gate: at `car_pose` when the car stands within INSERT_REACH of the
-- stretch to the next gate, else halfway, facing along the stretch with the two gates' mean width.
function M.insert_after_selected(car_pose)
    local state = M.state
    local position = M.selected_position()
    local course = M.course()
    if not position then
        return nil, "Select a gate first."
    end
    local entry = course[position]
    if entry.kind == "finish" then
        return nil, "Nothing comes after the finish."
    end
    local after = course[position + 1]
    if not after and state.kind == "circuit" then
        after = course[1]
    end
    if not after or after == entry then
        return nil, "Place another gate first."
    end
    local from, to = pose_of(entry.gate), pose_of(after.gate)
    local pose
    if car_pose and M.distance_to_stretch(car_pose, from, to) <= M.INSERT_REACH then
        pose = car_pose
    else
        local heading = customtrack.heading_of(to.x - from.x, to.y - from.y) or from.h
        pose = {x = (from.x + to.x) / 2, y = (from.y + to.y) / 2, z = (from.z + to.z) / 2, h = heading,
            lift = entry.gate.lift}
    end
    local insert_at = position + 1
    record("insert " .. M.gate_name(insert_at, #course + 1))
    table.insert(state.gates, insert_at, new_gate(pose, (from.w + to.w) / 2))
    state.selected = insert_at
    changed()
    return true, insert_at
end

-- The horizontal distance of `point` from the stretch a..b.
function M.distance_to_stretch(point, a, b)
    local abx, aby = b.x - a.x, b.y - a.y
    local length_sq = abx * abx + aby * aby
    local t = 0
    if length_sq > 1e-9 then
        t = math.max(0, math.min(1, ((point.x - a.x) * abx + (point.y - a.y) * aby) / length_sq))
    end
    local dx, dy = point.x - (a.x + abx * t), point.y - (a.y + aby * t)
    return math.sqrt(dx * dx + dy * dy)
end

-- Set the track's name, kind, default laps or default AI route.
function M.set_meta(field, value)
    local state = M.state
    if field == "name" then
        state.name = type(value) == "string" and value or ""
    elseif field == "kind" then
        state.kind = value == "sprint" and "sprint" or "circuit"
    elseif field == "laps" then
        local laps = tonumber(value)
        if not laps then
            return nil, "Type a number."
        end
        state.laps = math.max(customtrack.MIN_LAPS, math.min(customtrack.MAX_LAPS, math.floor(laps)))
    elseif field == "aiRoute" then
        state.ai_route = value == "line" and "line" or "road"
    else
        return nil, "Unknown setting '" .. tostring(field) .. "'."
    end
    changed()
    return true
end

-- ===== placing and editing with the mouse (ADR-0070) ============================================================
-- The mouse mode's changes. Each is wrapped by the caller in begin_edit / commit_edit, so a hold or a drag that
-- follows a press is one undo step with it.

-- Place a gate at `pose` {x, y, z, h, w, lift} at course `position` (default: after the last), the gates from there on
-- moving one back. Unlike M.place it never starts, extends or ends the driven line, which is what was driven. Returns
-- true plus the placed gate's course position, or nil plus why not.
function M.place_at(pose, position)
    local state = M.state
    if not state.active then
        return nil, "Open or start a track first."
    end
    local at = math.max(1, math.min(#state.gates + 1, position or #state.gates + 1))
    table.insert(state.gates, at, new_gate(pose, pose.w))
    state.selected = at
    changed()
    return true, at
end

-- Move the gate at course `position` so its centre stands at (x, y), on the surface there at the height it stood above
-- the ground before, keeping its heading and width. Without a surface answer it keeps its height.
function M.move_gate(position, x, y)
    local entry = M.course()[position]
    if not entry then
        return nil, "No such gate."
    end
    local gate = entry.gate
    local pose = pose_of(gate)
    local z = pose.z - gate.height
    if M.ground and learn_lift(gate) then
        local surface = M.ground(x, y, z)
        z = surface and (surface + gate.lift) or z
    end
    reanchor(gate, x, y, z, pose.h)
    changed()
    return true
end

-- Turn the gate at course `position` to `heading` and give it `width` (clamped), its centre staying where it is.
function M.shape_gate(position, heading, width)
    local entry = M.course()[position]
    if not entry then
        return nil, "No such gate."
    end
    local gate = entry.gate
    local pose = pose_of(gate)
    reanchor(gate, pose.x, pose.y, pose.z - gate.height, heading)
    gate.w = clamp(width, M.KNOBS.width)
    changed()
    return true
end

-- ===== saving ===================================================================================================

-- The session's gates as a record, every gate baked to its pose and rounded; no driven line. The list is cut into
-- the record's three parts: the first gate is the start, a sprint's last its finish, the rest its checkpoints.
local function course_record()
    local state = M.state
    local gates = state.gates
    local record = {
        v = customtrack.FORMAT_VERSION,
        kind = state.kind,
        laps = state.kind == "circuit" and state.laps or nil,
        aiRoute = state.ai_route,
        width = state.width,
        gates = {},
    }
    for position, gate in ipairs(gates) do
        local role = customtrack.gate_role(position, #gates, state.kind)
        local stored = customtrack.round_gate(pose_of(gate))
        if role == "start" then
            record.start = stored
        elseif role == "finish" then
            record.finish = stored
        else
            record.gates[#record.gates + 1] = stored
        end
    end
    return record
end

-- The session as a record: the gates, the driven line thinned, the parts, the facts computed.
function M.preview_record()
    local record = course_record()
    record.line = customtrack.thin_line(line_to_finish())
    record.parts = trackparts.compact(M.state.parts)
    record.facts = customtrack.facts(record)
    return record
end

-- The record to store. Remembers the version it was taken at, so the server's answer clears `dirty` only when nothing
-- changed since (M.mark_saved).
function M.to_record()
    M.state.saving_version = M.state.version
    return M.preview_record()
end

-- What the AI route of the session is decided from (init.lua M.tracks.route_decision, ADR-0069 amendment 2026-12-05):
-- {gates (the race's checkpoints, forward), loop, record (with the session's driven line), signature (a string that
-- changes exactly when one of these does)}, or nil while the course cannot be raced.
function M.route_inputs()
    local state = M.state
    local record = course_record()
    record.line = state.line
    local race = customtrack.build(record, state.name)
    if not race then
        return nil
    end
    local parts = {record.kind, record.aiRoute, #state.line >= 2 and "line" or "no line"}
    for _, checkpoint in ipairs(race.checkpoints) do
        local pos, normal = checkpoint.pos, checkpoint.normal
        parts[#parts + 1] = string.format("%.2f,%.2f,%.2f,%.3f,%.3f", pos.x, pos.y, pos.z, normal.x, normal.y)
    end
    return {gates = race.checkpoints, loop = record.kind ~= "sprint", record = record,
        signature = table.concat(parts, ";")}
end

-- The reasons this session cannot be saved under `name` (its own name when nil); empty when it can. The save itself
-- asks this, with the name the panel sends.
function M.problems(name)
    return customtrack.problems(course_record(), name or M.state.name)
end

-- The reasons the course cannot be saved, whatever its name: what every panel push carries. The name is judged
-- where it is typed (init.lua M.track_check_name), because the Save field holds the name a save will use and the
-- session's own name changes only when a save, New or a load sets it. Cheap enough for every push: it never thins
-- the driven line.
function M.course_problems()
    return customtrack.course_problems(course_record())
end

-- The server stored the session under `name`. A change made while the save was on its way (a gate tuned, the line
-- recorded on) stays unsaved.
function M.mark_saved(name)
    local state = M.state
    if not state.active then
        return
    end
    state.saved_name = name
    state.name = name
    state.dirty = state.version ~= state.saving_version
end

-- ===== what the panel and the world show ========================================================================

-- The session as the panel shows it, plain data.
function M.summary()
    local state = M.state
    local course = {}
    for i, entry in ipairs(M.course()) do
        course[i] = {label = entry.label, kind = entry.kind, width = entry.gate.w}
    end
    local gate = selected_gate()
    local summary = {
        active = state.active,
        name = state.name,
        savedName = state.saved_name,
        kind = state.kind,
        laps = state.laps,
        aiRoute = state.ai_route,
        width = state.width,
        recording = state.recording,
        linePoints = #state.line,
        hasLine = #state.line >= 2,
        course = course,
        selected = M.selected_position(),
        knobs = gate and {along = gate.along, across = gate.across, height = gate.height, turn = gate.turn,
            width = gate.w} or nil,
        dirty = state.dirty,
        problems = state.active and M.course_problems() or {},
        canUndo = state.active and #state.undo > 0,
        undoWhat = state.undo[#state.undo] and state.undo[#state.undo].what or nil,
    }
    return summary
end

local function point_at(x, y, z)
    return {x = x, y = y, z = z}
end

-- Where a gate posed at `pose` {x, y, z, h, w} stands: its centre, its post bases (`left`, `right`, at the gate's
-- height), the bottom and top of each post, and the tip of its arrow. The one shape the world draws and the mouse
-- mode picks (race/trackmouse.lua).
function M.gate_geometry(pose)
    local forward = customtrack.heading_vector(pose.h)
    local right = right_of(forward)
    local half = pose.w / 2
    local left_x, left_y = pose.x - right.x * half, pose.y - right.y * half
    local right_x, right_y = pose.x + right.x * half, pose.y + right.y * half
    local top = pose.z + POST_ABOVE
    local bottom = pose.z - POST_BELOW
    return {
        center = point_at(pose.x, pose.y, pose.z),
        left = point_at(left_x, left_y, pose.z),
        right = point_at(right_x, right_y, pose.z),
        left_bottom = point_at(left_x, left_y, bottom),
        left_top = point_at(left_x, left_y, top),
        right_bottom = point_at(right_x, right_y, bottom),
        right_top = point_at(right_x, right_y, top),
        arrow_tip = point_at(pose.x + forward.x * ARROW_LENGTH, pose.y + forward.y * ARROW_LENGTH, pose.z),
        label = point_at(pose.x, pose.y, top + 0.5),
    }
end

-- The course in race order with every gate's pose and shape: {position, kind, index, label, pose, geometry}.
function M.course_poses()
    local list = {}
    for position, entry in ipairs(M.course()) do
        local pose = pose_of(entry.gate)
        list[position] = {position = position, kind = entry.kind, index = entry.index, label = entry.label,
            pose = pose, geometry = M.gate_geometry(pose)}
    end
    return list
end

-- The posts, the bar, the direction arrow and the label of one gate; with `handles`, a grab handle at each post.
local function gate_items(entry, is_selected, handles, items)
    local geometry = M.gate_geometry(pose_of(entry.gate))
    local color = is_selected and COLORS.selected or COLORS[entry.kind] or COLORS.gate
    local post_radius = is_selected and SELECTED_POST_RADIUS or POST_RADIUS
    local cylinders, texts = items.cylinders, items.texts
    cylinders[#cylinders + 1] = {a = geometry.left_bottom, b = geometry.left_top, radius = post_radius, color = color}
    cylinders[#cylinders + 1] = {a = geometry.right_bottom, b = geometry.right_top, radius = post_radius, color = color}
    cylinders[#cylinders + 1] = {a = geometry.left_top, b = geometry.right_top, radius = BAR_RADIUS, color = color}
    cylinders[#cylinders + 1] = {a = geometry.center, b = geometry.arrow_tip, radius = ARROW_RADIUS, color = color}
    if handles then
        for _, base in ipairs({geometry.left, geometry.right}) do
            cylinders[#cylinders + 1] = {a = point_at(base.x, base.y, base.z - HANDLE_BELOW),
                b = point_at(base.x, base.y, base.z + HANDLE_ABOVE), radius = HANDLE_RADIUS, color = color}
        end
    end
    local label = entry.kind == "start" and "START" or entry.kind == "finish" and "FINISH" or entry.label
    texts[#texts + 1] = {pos = geometry.label, text = label, color = color, background = COLORS.label_bg}
end

-- The lines between consecutive gates of the course, a circuit's closing one included: what a press inserts on.
local function course_line_items(course, items)
    local closed = M.state.kind == "circuit" and #course >= 3
    local count = closed and #course or #course - 1
    for i = 1, count do
        local a = pose_of(course[i].gate)
        local b = pose_of(course[i % #course + 1].gate)
        items.cylinders[#items.cylinders + 1] = {a = point_at(a.x, a.y, a.z + COURSE_LINE_LIFT),
            b = point_at(b.x, b.y, b.z + COURSE_LINE_LIFT), radius = COURSE_LINE_RADIUS, color = COURSE_LINE_COLOR}
    end
end

-- Everything the world shows for the session: {cylinders = {{a, b, radius, color}}, texts = {{pos, text, color,
-- background}}}. The gates are cached until the session changes; the driven line is drawn near `near` only. In the
-- mouse mode (`mouse`) the lines between the gates and the selected gate's grab handles are drawn too.
function M.draw_list(near, mouse)
    local state = M.state
    if not state.active then
        return {cylinders = {}, texts = {}}
    end
    mouse = mouse == true
    if draw_cache.version ~= state.version or draw_cache.session ~= state.session or draw_cache.mouse ~= mouse then
        local items = {cylinders = {}, texts = {}}
        local selected = M.selected_position()
        local course = M.course()
        for position, entry in ipairs(course) do
            gate_items(entry, position == selected, mouse and position == selected, items)
        end
        if mouse then
            course_line_items(course, items)
        end
        draw_cache = {version = state.version, session = state.session, mouse = mouse, items = items}
    end
    local cylinders = {}
    for i, cylinder in ipairs(draw_cache.items.cylinders) do
        cylinders[i] = cylinder
    end
    local line = state.line
    for i = 2, #line do
        local a, b = line[i - 1], line[i]
        if not near or horizontal_distance(a, near) <= M.LINE_DRAW_REACH
            or horizontal_distance(b, near) <= M.LINE_DRAW_REACH then
            cylinders[#cylinders + 1] = {a = point_at(a.x, a.y, a.z + LINE_LIFT), b = point_at(b.x, b.y, b.z + LINE_LIFT),
                radius = LINE_RADIUS, color = COLORS.line}
        end
    end
    return {cylinders = cylinders, texts = draw_cache.items.texts}
end

return M
