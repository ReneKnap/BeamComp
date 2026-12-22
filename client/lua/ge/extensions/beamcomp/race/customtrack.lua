-- BeamComp -- custom tracks: the format of a track a race admin built in the track editor (ADR-0069).
--
-- Lives at lua/ge/extensions/beamcomp/race/customtrack.lua inside the client mod zip. Target: client GE
-- (LuaJIT 5.1). No engine calls. One piece of module state: the records this client fetched from the server this
-- session, keyed by race id and revision (M.store / M.cached), which a GE Lua reload drops with everything else
-- (ADR-0052) -- the next need fetches again.
--
-- A custom track is a record the server stores and never reads (ADR-0005): the start line, the gates and a
-- sprint's finish as {x, y, z, h, w} (position in metres to the centimetre, heading in degrees with 0 = +Y and
-- 90 = +X, width in metres), the kind, the default laps, the default AI route, the driven line and the facts the
-- race lists show. M.build turns a record into the same race model race/parser.lua builds for a mission race
-- (the race/dragstrip.lua way): one start position on CP0, the checkpoints in race order, every one with a
-- horizontal gate normal, and NO routePoints, so every client measures a custom track along its gates alike. The parts
-- (race/trackparts.lua, ADR-0069 amendment 2026-12-22) go into the model as they are stored.

local M = {}

local trackparts = require("beamcomp/race/trackparts")

local LOG_TAG = "beamcomp.track"

-- The source string, the locator format and the name prefix every other module branches on.
M.SOURCE = "custom"
M.FORMAT = "custom"
M.FORMAT_VERSION = 1

-- The width a new gate gets: the median checkpoint width of the game's shipped races (12.0 m, the median of the
-- per-race medians over 250 race.race.json, measured 2026-12-04), on the width knob's step.
M.STANDARD_WIDTH = 12.0
M.MIN_WIDTH = 2.0
M.MAX_WIDTH = 60.0

-- Two consecutive gates closer than this are refused at save: one gate width, closer than any but four of the
-- 3,127 consecutive gate pairs of the shipped races.
M.MIN_GATE_SPACING = 10.0

M.MIN_LAPS = 1
M.MAX_LAPS = 99
M.DEFAULT_LAPS = 3

-- The driven line: one sample per this many metres driven, thinned at save to at most LINE_MAX_POINTS points by
-- dropping every point that lies within the tolerance of the line through its neighbours.
M.LINE_SAMPLE_SPACING = 5.0
M.LINE_TOLERANCE = 0.75
M.LINE_MAX_POINTS = 400

-- The corridor half-width the AI's custom navgraph gives the driven line (race/ai.lua, the `direct` variant).
M.LINE_RADIUS = 4.0
-- How high above the surface a straight stretch of an AI route runs: about where a car's reference node records a
-- driven line.
M.LINE_LIFT = 0.5

M.MAX_NAME_BYTES = 32

local ID_SEGMENT = "/custom/"
local KINDS = {circuit = true, sprint = true}
local AI_ROUTES = {road = true, line = true}

-- ===== ids and names ============================================================================================

-- The race id of a track. The server composes the same string from the same rule (server/main.lua
-- custom_tracks.race_id) to find a deleted track's grids; nothing parses it.
function M.id(map, name)
    return map .. ID_SEGMENT .. name
end

function M.is_custom_id(race_id)
    return type(race_id) == "string" and race_id:find(ID_SEGMENT, 1, true) ~= nil
end

-- The track name inside a custom race id, or nil for any other id.
function M.name_of(race_id)
    if not M.is_custom_id(race_id) then
        return nil
    end
    return race_id:match("/custom/([^/]+)$")
end

-- Why `name` cannot name a track, or nil. The same rule as the server's custom_tracks.valid_name: one chat
-- token for /race, safe in every list and log line.
function M.name_problem(name)
    if type(name) ~= "string" or name == "" then
        return "Give the track a name."
    end
    if #name > M.MAX_NAME_BYTES or not name:match("^[%w_%-]+$") then
        return "A track name has up to 32 letters, digits, hyphens and underscores, and no spaces."
    end
    return nil
end

-- ===== geometry helpers =========================================================================================

local function round(value, step)
    return math.floor(value / step + 0.5) * step
end

-- The horizontal unit vector a heading in degrees points along (0 = +Y, 90 = +X).
function M.heading_vector(heading)
    local radians = math.rad(heading)
    return {x = math.sin(radians), y = math.cos(radians), z = 0}
end

-- The heading in degrees [0, 360) of a horizontal direction, or nil when it has none.
function M.heading_of(dx, dy)
    if math.abs(dx) < 1e-9 and math.abs(dy) < 1e-9 then
        return nil
    end
    return math.deg(math.atan2(dx, dy)) % 360
end

-- The quaternion about vertical whose +Y the engine turns onto `heading` (race/dragstrip.lua rotation_onto, the
-- same formula). Only carried on the start pose: the grid orients from CP0's normal (ADR-0023 amendment
-- 2026-10-24), which points the same way.
local function rotation_of(heading)
    local half = math.rad(heading) / 2
    return {x = 0, y = 0, z = math.sin(half), w = math.cos(half)}
end

local function horizontal_distance(a, b)
    local dx, dy = a.x - b.x, a.y - b.y
    return math.sqrt(dx * dx + dy * dy)
end

-- A gate as it is stored: position to the centimetre, heading to a tenth of a degree, width to a tenth of a metre.
function M.round_gate(gate)
    return {
        x = round(gate.x, 0.01),
        y = round(gate.y, 0.01),
        z = round(gate.z, 0.01),
        h = round(gate.h % 360, 0.1),
        w = round(math.max(M.MIN_WIDTH, math.min(M.MAX_WIDTH, gate.w)), 0.1),
    }
end

function M.round_point(point)
    return {x = round(point.x, 0.01), y = round(point.y, 0.01), z = round(point.z, 0.01)}
end

local function is_gate(gate)
    return type(gate) == "table" and type(gate.x) == "number" and type(gate.y) == "number"
        and type(gate.z) == "number" and type(gate.h) == "number" and type(gate.w) == "number"
end

-- ===== the course ===============================================================================================

-- What the gate at `position` of a course of `count` gates is (ADR-0069 amendment 2026-12-05): the first is the start,
-- on a sprint the last is the finish (from two gates on), every other gate is a checkpoint, numbered from 1 after the
-- start. The one rule the editor's list, its labels and the mouse mode's names read. Returns the role ("start",
-- "checkpoint" or "finish") and a checkpoint's number.
function M.gate_role(position, count, kind)
    if position == 1 then
        return "start"
    end
    if kind == "sprint" and position == count then
        return "finish"
    end
    return "checkpoint", position - 1
end

-- How the gate at `position` of `count` is named in an undo step, a log line and the mouse mode's hover: "the start",
-- "CP n" or "the finish" (M.gate_role).
function M.gate_name(position, count, kind)
    local role, number = M.gate_role(position, count, kind)
    return (role == "start" and "the start") or (role == "finish" and "the finish") or ("CP " .. number)
end

-- The gates of a record in race order, each {gate, label}: the start, the gates, a sprint's finish. nil plus the
-- reason when the record cannot be raced at all: no start, a gate that is not one, a circuit without a gate
-- besides the start, a sprint without a finish. Spacing is the editor's rule and lives in M.course_problems.
function M.course(record)
    if type(record) ~= "table" then
        return nil, "The track is empty."
    end
    if not is_gate(record.start) then
        return nil, "Place the start."
    end
    local course = {{gate = record.start, label = "the start", name = "start"}}
    for index, gate in ipairs(type(record.gates) == "table" and record.gates or {}) do
        if not is_gate(gate) then
            return nil, "Checkpoint " .. index .. " is damaged."
        end
        course[#course + 1] = {gate = gate, label = "CP " .. index, name = "CP " .. index}
    end
    local is_circuit = record.kind ~= "sprint"
    if is_circuit then
        if #course < 2 then
            return nil, "A circuit needs at least one checkpoint after the start."
        end
        return course
    end
    if not is_gate(record.finish) then
        return nil, "A sprint needs a finish. On a sprint the last gate is the finish."
    end
    course[#course + 1] = {gate = record.finish, label = "the finish", name = "finish"}
    return course
end

-- Every reason the course of `record` cannot be saved (its laps, its gates, their spacing), as sentences; empty
-- when it can. The name is judged apart (M.name_problem): the editor judges the name typed into its Save field,
-- which is not the session's until it is saved.
function M.course_problems(record)
    local problems = {}
    if type(record) == "table" and record.kind == "circuit" then
        local laps = tonumber(record.laps)
        if not laps or laps ~= math.floor(laps) or laps < M.MIN_LAPS or laps > M.MAX_LAPS then
            problems[#problems + 1] = "Laps must be a whole number from 1 to 99."
        end
    end
    local course, reason = M.course(record)
    if not course then
        problems[#problems + 1] = reason
        return problems
    end
    local pairs_to_check = #course - 1
    if record.kind ~= "sprint" then
        pairs_to_check = #course
    end
    for i = 1, pairs_to_check do
        local from, to = course[i], course[i % #course + 1]
        local distance = horizontal_distance(from.gate, to.gate)
        if distance < M.MIN_GATE_SPACING then
            local where = string.format("%s is %.0f m from %s.", to.label, distance, from.label)
            problems[#problems + 1] = where:sub(1, 1):upper() .. where:sub(2)
                .. " Gates need at least 10 m between them."
        end
    end
    return problems
end

-- Every reason `record` cannot be saved under `name`: the name's first, then the course's.
function M.problems(record, name)
    local problems = M.course_problems(record)
    local name_problem = M.name_problem(name)
    if name_problem then
        table.insert(problems, 1, name_problem)
    end
    return problems
end

-- ===== the race model ===========================================================================================

-- One checkpoint of the race model, in the parser's shape (ADR-0005).
local function checkpoint_of(entry, index)
    local gate = entry.gate
    local normal = M.heading_vector(gate.h)
    return {
        index = index,
        name = entry.name,
        pos = {x = gate.x, y = gate.y, z = gate.z},
        radius = math.max(M.MIN_WIDTH, math.min(M.MAX_WIDTH, gate.w)) / 2,
        useAsSplit = false,
        normal = normal,
    }
end

-- The race model of a record, the parser's contract (ADR-0005), or nil plus the reason. `name` is the track's
-- name, its display name everywhere.
function M.build(record, name)
    local course, reason = M.course(record)
    if not course then
        return nil, reason
    end
    local is_circuit = record.kind ~= "sprint"
    local laps = math.floor(tonumber(record.laps) or M.DEFAULT_LAPS)
    local checkpoints = {}
    for i, entry in ipairs(course) do
        checkpoints[i] = checkpoint_of(entry, i - 1)
    end
    local start = record.start
    return {
        meta = {
            name = name,
            defaultLaps = is_circuit and math.max(M.MIN_LAPS, math.min(M.MAX_LAPS, laps)) or 1,
            closed = is_circuit,
            branching = false,
            -- No authored reverse start: start_pose synthesizes one exactly as for a forced reverse (ADR-0019),
            -- so Reverse needs no Force on a track its own admin built.
            reversible = true,
        },
        startPositions = {
            list = {{id = "start", name = "start", pos = {x = start.x, y = start.y, z = start.z},
                rot = rotation_of(start.h)}},
            selectors = {default = "start"},
        },
        checkpoints = checkpoints,
        props = {prefabFiles = {}, coneFiles = {}},
        -- Outside `props`, which stays on the issuer's machine: this field travels with the relayed race, and every
        -- client makes its own objects from it (race/start.lua scenery_files). Nil for a track without parts.
        parts = trackparts.compact(trackparts.read(record)),
    }
end

-- The horizontal length of one pass of the course, closed back to the start on a circuit: what
-- race/start.lua M.route_length measures on the built model (it has no routePoints, so it walks the gates).
function M.route_length(record)
    local course = M.course(record)
    if not course then
        return 0
    end
    local length = 0
    for i = 2, #course do
        length = length + horizontal_distance(course[i - 1].gate, course[i].gate)
    end
    if record.kind ~= "sprint" then
        length = length + horizontal_distance(course[#course].gate, course[1].gate)
    end
    return length
end

-- What the race lists say about a track, computed when it is saved and copied into the server's list verbatim:
-- the only part of a record the server reads (ADR-0069).
function M.facts(record)
    local course = M.course(record) or {}
    local is_circuit = record.kind ~= "sprint"
    return {
        kind = is_circuit and "circuit" or "sprint",
        laps = is_circuit and math.floor(tonumber(record.laps) or M.DEFAULT_LAPS) or nil,
        cp = #course,
        length = round(M.route_length(record), 1),
        hasLine = type(record.line) == "table" and #record.line >= 2,
        aiRoute = AI_ROUTES[record.aiRoute] and record.aiRoute or "road",
    }
end

-- A list entry's facts, read defensively: they come from another client through the server.
function M.listed_facts(facts)
    facts = type(facts) == "table" and facts or {}
    return {
        kind = KINDS[facts.kind] and facts.kind or "sprint",
        laps = tonumber(facts.laps),
        cp = tonumber(facts.cp) or 0,
        length = tonumber(facts.length) or 0,
        hasLine = facts.hasLine == true,
        aiRoute = AI_ROUTES[facts.aiRoute] and facts.aiRoute or "road",
    }
end

-- ===== the driven line ==========================================================================================

-- The distance of `point` from the segment a..b, in three dimensions.
local function distance_to_segment(point, a, b)
    local abx, aby, abz = b.x - a.x, b.y - a.y, b.z - a.z
    local length_sq = abx * abx + aby * aby + abz * abz
    local t = 0
    if length_sq > 1e-12 then
        t = ((point.x - a.x) * abx + (point.y - a.y) * aby + (point.z - a.z) * abz) / length_sq
        t = math.max(0, math.min(1, t))
    end
    local dx = point.x - (a.x + abx * t)
    local dy = point.y - (a.y + aby * t)
    local dz = point.z - (a.z + abz * t)
    return math.sqrt(dx * dx + dy * dy + dz * dz)
end

-- Douglas-Peucker over an explicit stack (a long recording would run a recursive one out of C stack).
local function simplify(points, tolerance)
    local count = #points
    if count <= 2 then
        local copy = {}
        for i = 1, count do
            copy[i] = points[i]
        end
        return copy
    end
    local keep = {[1] = true, [count] = true}
    local stack = {{1, count}}
    while #stack > 0 do
        local span = table.remove(stack)
        local first, last = span[1], span[2]
        local worst, worst_index = 0, nil
        for i = first + 1, last - 1 do
            local distance = distance_to_segment(points[i], points[first], points[last])
            if distance > worst then
                worst, worst_index = distance, i
            end
        end
        if worst_index and worst > tolerance then
            keep[worst_index] = true
            stack[#stack + 1] = {first, worst_index}
            stack[#stack + 1] = {worst_index, last}
        end
    end
    local kept = {}
    for i = 1, count do
        if keep[i] then
            kept[#kept + 1] = points[i]
        end
    end
    return kept
end

-- The driven line as it is stored: thinned to the tolerance, then at a doubled one until it holds at most
-- LINE_MAX_POINTS points, and rounded. The first and the last point always stay.
function M.thin_line(points)
    if type(points) ~= "table" or #points < 2 then
        return nil
    end
    local tolerance = M.LINE_TOLERANCE
    local thinned = simplify(points, tolerance)
    while #thinned > M.LINE_MAX_POINTS do
        tolerance = tolerance * 2
        thinned = simplify(points, tolerance)
    end
    local rounded = {}
    for i, point in ipairs(thinned) do
        rounded[i] = M.round_point(point)
    end
    return rounded
end

-- A straight stretch of an AI route from `a` to `b` ({x, y, z}, ADR-0069 amendment 2026-12-05): the line a car
-- driving straight from one to the other would have recorded, one sample every LINE_SAMPLE_SPACING metres, LINE_LIFT
-- above the surface `ground(x, y, z)` reads there (the straight height between the two ends where it reads nothing),
-- thinned like a driven line. Both ends stay as they are.
function M.straight_line(a, b, ground)
    local dx, dy, dz = b.x - a.x, b.y - a.y, b.z - a.z
    local count = math.max(1, math.ceil(math.sqrt(dx * dx + dy * dy) / M.LINE_SAMPLE_SPACING))
    local points = {{x = a.x, y = a.y, z = a.z}}
    for i = 1, count - 1 do
        local t = i / count
        local x, y, z = a.x + dx * t, a.y + dy * t, a.z + dz * t
        local surface = ground and ground(x, y, z) or nil
        points[#points + 1] = {x = x, y = y, z = surface and (surface + M.LINE_LIFT) or z}
    end
    points[#points + 1] = {x = b.x, y = b.y, z = b.z}
    return simplify(points, M.LINE_TOLERANCE)
end

-- `points` ({x, y, z} and whatever else each carries) thinned the way a driven line is, the first and the last kept.
function M.thin_like_line(points)
    return simplify(points, M.LINE_TOLERANCE)
end

-- The driven line as AI route points (race/ai.lua), in the race's direction.
function M.line_route(record, direction)
    local line = type(record) == "table" and record.line or nil
    if type(line) ~= "table" or #line < 2 then
        return nil
    end
    local points = {}
    for i, point in ipairs(line) do
        points[i] = {pos = {x = point.x, y = point.y, z = point.z}, radius = M.LINE_RADIUS}
    end
    if direction == "reverse" then
        local reversed = {}
        for i = #points, 1, -1 do
            reversed[#reversed + 1] = points[i]
        end
        return reversed
    end
    return points
end

-- ===== discovery ================================================================================================

-- A discovery locator (ADR-0024 shape) for one entry of the server's list, or nil for an entry that cannot be one.
-- `custom` carries the entry's facts for the race lists, `rev` the revision the server stamped.
function M.locator(map, entry)
    if type(entry) ~= "table" or M.name_problem(entry.name) then
        return nil
    end
    local id = M.id(map, entry.name)
    return {
        id = id,
        displayName = entry.name,
        map = map,
        source = M.SOURCE,
        format = M.FORMAT,
        raceFile = id,
        rev = tonumber(entry.rev),
        custom = M.listed_facts(entry.facts),
    }
end

-- ===== the session cache ========================================================================================

-- race id -> {rev, record}: the records this client fetched. Every lookup that needs the current revision names it
-- (M.cached with the list's rev), so a re-saved track is fetched again rather than raced or edited stale; the copy
-- itself stays until the fetch replaces it, because the owner's AI route reads the one the race was validated with.
local fetched = {}

function M.store(race_id, record)
    fetched[race_id] = {rev = tonumber(record.rev), record = record}
end

-- The fetched record of `race_id`, when it is the revision `rev` (any revision when `rev` is nil), else nil.
function M.cached(race_id, rev)
    local entry = fetched[race_id]
    if not entry or (rev ~= nil and entry.rev ~= rev) then
        return nil
    end
    return entry.record
end

-- Drop every fetched record of a track on `map` the latest list no longer names: it was deleted. `locators` is that
-- list. A copy of an older revision stays (see `fetched` above).
function M.prune(map, locators)
    local listed = {}
    for _, locator in ipairs(locators) do
        listed[locator.id] = true
    end
    local prefix = map .. ID_SEGMENT
    for race_id in pairs(fetched) do
        if race_id:sub(1, #prefix) == prefix and not listed[race_id] then
            fetched[race_id] = nil
            log("I", LOG_TAG, "fetched copy of '" .. race_id .. "' dropped: the track was deleted")
        end
    end
end

function M.forget()
    fetched = {}
end

-- Parse a custom locator into the race model from the fetched record, or nil plus the reason: a client that has
-- not fetched this track (any client but the one that needs it) fails here cleanly and races from the relay.
function M.parse(locator)
    local record = M.cached(locator.id, locator.rev)
    if not record then
        return nil, "custom track '" .. tostring(locator.displayName) .. "' is not loaded on this client"
    end
    local race, reason = M.build(record, locator.displayName)
    if not race then
        log("W", LOG_TAG, "custom track '" .. tostring(locator.id) .. "' cannot be raced: " .. tostring(reason))
        return nil, reason
    end
    log("I", LOG_TAG, string.format("parsed custom track '%s' (rev %s): %d checkpoint(s), %s, %d part(s)", locator.id,
        tostring(locator.rev), #race.checkpoints, race.meta.closed and "circuit" or "sprint",
        race.parts and #race.parts.items or 0))
    return race
end

return M
