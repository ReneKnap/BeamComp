-- BeamComp -- a custom track's parts (ADR-0069 amendment 2026-12-22): barriers, signs, fences and rows of them.
--
-- Lives at lua/ge/extensions/beamcomp/race/trackparts.lua inside the client mod zip. Target: client GE (LuaJIT 5.1).
-- Stateless, no engine calls: race/partscene.lua measures shapes and owns the engine objects, race/parteditor.lua edits
-- a session's parts, race/start.lua hands the generated prefab to the race and the grid editor.
--
-- A track's `parts` are {shapes = {...}, items = {...}}. A shape is {f = path, b = {min x, y, z, max x, y, z}, v = 1?}:
-- the file, its box measured in the editor, and v when the shape has no collision mesh of its own. An item carries its
-- kind `k` and the index `i` of its shape:
--   * a single part {k = "s", i, x, y, z, h, u?}: the bottom centre of its box on the ground, the heading, the height
--     above the ground;
--   * a row {k = "r", i, a = {x, y, z}, b = {x, y, z}, n, g?, u?}: its two ends on the ground, the number of pieces and
--     how far the ground at each of the n - 1 joints lies above the straight line from a to b (left out when nowhere).
-- An item of any other kind is skipped with a log line and kept as it is when the track is saved again.
--
-- Every number is an integer: centimetres, and tenths of a degree for the heading (0 = +Y, 90 = +X). So a record has the
-- same size on every machine, and M.expand gives every client the same pieces without reading the ground again.
-- Items and shapes are never changed in place: an edit makes a new item, so an undo step can share the old ones.

local M = {}

M.SINGLE = "s"
M.ROW = "r"

-- The most pieces a track may have, rows counted piece by piece: the statics of the largest time trial prefab the game
-- ships (driver_training 001-ardenteExperience, measured 2026-12-22).
M.MAX_PIECES = 697

-- A row's end dragged closer than this to an end of another row lands exactly on it, in metres.
M.SNAP_DISTANCE = 2.0

-- The height knob's bounds, in metres above the ground.
M.MIN_HEIGHT = -5.0
M.MAX_HEIGHT = 20.0

-- The shortest long side a row counts with, in centimetres: a row of thinner shapes would need a piece every few cm.
M.MIN_ROW_SIDE = 10

-- How many piece counts a row tries before it takes one that leaves a gap (a drop higher than a piece is long).
local MAX_FILL_TRIES = 12
-- After the joints are closed at the bottom, how many more pieces a row may spend to close them at the top of a crest.
local MAX_CREST_TRIES = 3
-- The ground under the next joint is searched from this far above the last one, plus half the way walked, in metres.
local GROUND_WINDOW = 3.0
-- Rounding slack when a side is compared with the distance it has to span, in centimetres.
local SLACK = 0.5

local COLLISION_MESH = "Collision Mesh"
local COLLISION_VISIBLE = "Visible Mesh Final"

local GROUP_NAME = "beamcomp_track_parts_group"

local function round(value)
    return math.floor(value + 0.5)
end

local function to_cm(value)
    return round(value * 100)
end

local function is_number(value)
    return type(value) == "number" and value == value and math.abs(value) < 1e9
end

local function are_numbers(list, count)
    if type(list) ~= "table" then
        return false
    end
    for i = 1, count do
        if not is_number(list[i]) then
            return false
        end
    end
    return true
end

-- ===== shapes ===================================================================================================

-- A shape file's path without its extension: the game ships .dae, .DAE and .cdae, and finds a file in any case.
function M.stem(file)
    return (file:gsub("%.[cC]?[dD][aA][eE]$", ""))
end

-- The name a shape goes by: its file name without folder and extension.
function M.shape_name(file)
    local base = tostring(file):match("([^/\\]+)$") or tostring(file)
    return (base:gsub("%.[^.]+$", ""))
end

-- A shape entry from its file, its measured box {min x, y, z, max x, y, z} in metres and whether it has a collision mesh.
function M.new_shape(file, box, has_collision)
    local cm = {}
    for i = 1, 6 do
        cm[i] = to_cm(box[i])
    end
    return {f = file, b = cm, v = not has_collision and 1 or nil}
end

local function is_shape(shape)
    return type(shape) == "table" and type(shape.f) == "string" and shape.f ~= "" and are_numbers(shape.b, 6)
end

-- The box's sizes along x, y and z in centimetres.
local function sizes(shape)
    local box = shape.b
    return box[4] - box[1], box[5] - box[2], box[6] - box[3]
end

-- A row's pieces stand along this axis of the shape, its longer horizontal side: "x" or "y", and the side's length.
function M.long_side(shape)
    local along_x, along_y = sizes(shape)
    if along_x >= along_y then
        return "x", along_x
    end
    return "y", along_y
end

-- `shapes` with `shape` in it, and its index. The list comes back as it is when the file is there already.
function M.with_shape(shapes, shape)
    for i, known in ipairs(shapes) do
        if known.f == shape.f then
            return shapes, i
        end
    end
    local list = {}
    for i, known in ipairs(shapes) do
        list[i] = known
    end
    list[#list + 1] = shape
    return list, #list
end

-- ===== the pieces of one item ===================================================================================

-- A piece whose box stands with its bottom centre at `base` (metres), `lift` cm above the ground, along the unit axes
-- x, y and z.
local function piece_at(shape, base, lift, x, y, z)
    local box = shape.b
    local center_x, center_y, bottom = (box[1] + box[4]) / 200, (box[2] + box[5]) / 200, box[3] / 100
    local function origin(axis)
        return base[axis] - x[axis] * center_x - y[axis] * center_y - z[axis] * bottom
    end
    return {
        file = shape.f,
        visible_collision = shape.v == 1,
        base = base,
        lift = lift / 100,
        pos = {x = origin("x"), y = origin("y"), z = origin("z")},
        x = x,
        y = y,
        z = z,
        box = box,
    }
end

local function heading_axes(heading)
    local angle = math.rad(heading)
    local sin, cos = math.sin(angle), math.cos(angle)
    return {x = cos, y = -sin, z = 0}, {x = sin, y = cos, z = 0}, {x = 0, y = 0, z = 1}
end

local function single_pieces(item, shape)
    if not (is_number(item.x) and is_number(item.y) and is_number(item.z) and is_number(item.h)) then
        return nil
    end
    local lift = is_number(item.u) and item.u or 0
    local x, y, z = heading_axes(item.h / 10)
    return {piece_at(shape, {x = item.x / 100, y = item.y / 100, z = (item.z + lift) / 100}, lift, x, y, z)}
end

local function is_row(item)
    return are_numbers(item.a, 3) and are_numbers(item.b, 3) and is_number(item.n) and item.n >= 1
        and item.n == math.floor(item.n) and (item.g == nil or are_numbers(item.g, item.n - 1))
end

-- The joints of a row of `count` pieces in centimetres, on the ground from a to b: those of its first `wanted` pieces, or
-- of all.
local function joints(a, b, count, deviations, wanted)
    local points = {}
    for i = 0, wanted or count do
        local share = i / count
        local deviation = deviations and i > 0 and i < count and deviations[i] or 0
        points[i + 1] = {
            x = a[1] + (b[1] - a[1]) * share,
            y = a[2] + (b[2] - a[2]) * share,
            z = a[3] + (b[3] - a[3]) * share + deviation,
        }
    end
    return points
end

local function chord(from, to)
    local dx, dy, dz = to.x - from.x, to.y - from.y, to.z - from.z
    return dx, dy, dz, math.sqrt(dx * dx + dy * dy + dz * dz)
end

-- The axes of a piece that spans `from`..`to` with its long side: pitched along the row, level across it.
local function row_axes(shape, from, to)
    local dx, dy, dz, length = chord(from, to)
    local flat = math.sqrt(dx * dx + dy * dy)
    if flat < 1e-6 then
        return heading_axes(0)
    end
    local along = {x = dx / length, y = dy / length, z = dz / length}
    local x, y
    if M.long_side(shape) == "x" then
        x, y = along, {x = -dy / flat, y = dx / flat, z = 0}
    else
        x, y = {x = dy / flat, y = -dx / flat, z = 0}, along
    end
    return x, y, {x = x.y * y.z - x.z * y.y, y = x.z * y.x - x.x * y.z, z = x.x * y.y - x.y * y.x}
end

local function row_pieces(item, shape, room)
    if not is_row(item) then
        return nil
    end
    local lift = is_number(item.u) and item.u or 0
    local count = math.min(item.n, room)
    local points = joints(item.a, item.b, item.n, item.g, count)
    local pieces = {}
    for i = 1, count do
        local from, to = points[i], points[i + 1]
        local base = {x = (from.x + to.x) / 200, y = (from.y + to.y) / 200, z = ((from.z + to.z) / 2 + lift) / 100}
        pieces[i] = piece_at(shape, base, lift, row_axes(shape, from, to))
    end
    return pieces
end

function M.is_known(item)
    return type(item) == "table" and (item.k == M.SINGLE or item.k == M.ROW)
end

-- The pieces of one item, at most `room` of them, or nil when the item cannot be read.
function M.pieces(item, shape, room)
    if not is_shape(shape) then
        return nil
    end
    if item.k == M.SINGLE then
        return single_pieces(item, shape)
    end
    return row_pieces(item, shape, room or M.MAX_PIECES)
end

-- How many pieces an item stands for.
function M.piece_count(item)
    if not M.is_known(item) then
        return 0
    end
    return item.k == M.ROW and is_number(item.n) and item.n or 1
end

-- ===== the whole track ==========================================================================================

-- A record's parts, read defensively: {shapes, items}, both empty for a track without any.
function M.read(record)
    local parts = type(record) == "table" and record.parts or nil
    local read = {shapes = {}, items = {}}
    if type(parts) ~= "table" then
        return read
    end
    for i, shape in ipairs(type(parts.shapes) == "table" and parts.shapes or {}) do
        read.shapes[i] = shape
    end
    for i, item in ipairs(type(parts.items) == "table" and parts.items or {}) do
        read.items[i] = item
    end
    return read
end

-- The parts as a record stores them, or nil for none. A shape no item uses any more goes, unless an item of an unknown
-- kind is there: what its fields point at is not known here.
function M.compact(parts)
    if #parts.items == 0 then
        return nil
    end
    for _, item in ipairs(parts.items) do
        if not M.is_known(item) then
            return {shapes = parts.shapes, items = parts.items}
        end
    end
    local shapes, items, index_of = {}, {}, {}
    for i, item in ipairs(parts.items) do
        if not index_of[item.i] then
            shapes[#shapes + 1] = parts.shapes[item.i]
            index_of[item.i] = #shapes
        end
        items[i] = M.with(item, {i = index_of[item.i]})
    end
    return {shapes = shapes, items = items}
end

function M.count_pieces(parts)
    local count = 0
    for _, item in ipairs(parts.items) do
        count = count + M.piece_count(item)
    end
    return count
end

-- Every piece of `parts` in order, and what was left out: {unknown = {[kind] = items}, unreadable = items, over = pieces
-- past MAX_PIECES}.
function M.expand(parts)
    local pieces = {}
    local skipped = {unknown = {}, unreadable = 0, over = 0}
    for _, item in ipairs(parts.items) do
        if not M.is_known(item) then
            local kind = type(item) == "table" and tostring(item.k) or type(item)
            skipped.unknown[kind] = (skipped.unknown[kind] or 0) + 1
        else
            local room = M.MAX_PIECES - #pieces
            local own = room > 0 and M.pieces(item, parts.shapes[item.i], room) or nil
            if own then
                for _, piece in ipairs(own) do
                    pieces[#pieces + 1] = piece
                end
                skipped.over = skipped.over + M.piece_count(item) - #own
            elseif room > 0 then
                skipped.unreadable = skipped.unreadable + 1
            else
                skipped.over = skipped.over + M.piece_count(item)
            end
        end
    end
    return pieces, skipped
end

-- What M.expand left out, as the sentences of a log line, or nil for nothing.
function M.describe_skipped(skipped)
    local clauses = {}
    for kind, count in pairs(skipped.unknown) do
        clauses[#clauses + 1] = string.format("%d of the unknown kind '%s'", count, kind)
    end
    table.sort(clauses)
    if skipped.unreadable > 0 then
        clauses[#clauses + 1] = string.format("%d that cannot be read", skipped.unreadable)
    end
    if skipped.over > 0 then
        clauses[#clauses + 1] = string.format("%d piece(s) past the limit of %d", skipped.over, M.MAX_PIECES)
    end
    return #clauses > 0 and table.concat(clauses, ", ") or nil
end

-- ===== making and changing items ================================================================================

-- A copy of `item` with `fields` set.
function M.with(item, fields)
    local copy = {}
    for key, value in pairs(item) do
        copy[key] = value
    end
    for key, value in pairs(fields) do
        copy[key] = value
    end
    return copy
end

-- A heading in degrees as an item stores it.
function M.stored_heading(degrees)
    return round((degrees % 360) * 10) % 3600
end

function M.new_single(shape_index, point, heading)
    return {k = M.SINGLE, i = shape_index, x = to_cm(point.x), y = to_cm(point.y), z = to_cm(point.z),
        h = M.stored_heading(heading)}
end

-- The ground under the joints of a row of `count` pieces, as deviations from the straight line (centimetres), or nil when
-- there are none. It walks from a to b and looks for each joint from the height of the last one, so a row over a hill
-- follows the hill and one under a bridge stays under it. `ground` (x, y, hint, window) -> z in metres, or nil.
local function sample_deviations(a, b, count, ground)
    if count < 2 or not ground then
        return nil
    end
    local deviations, any = {}, false
    local flat = math.sqrt((b[1] - a[1]) ^ 2 + (b[2] - a[2]) ^ 2) / 100
    local window = GROUND_WINDOW + flat / count / 2
    local last = a[3] / 100
    for i = 1, count - 1 do
        local share = i / count
        local x, y = a[1] + (b[1] - a[1]) * share, a[2] + (b[2] - a[2]) * share
        local z = ground(x / 100, y / 100, last, window) or last
        last = z
        deviations[i] = to_cm(z) - round(a[3] + (b[3] - a[3]) * share)
        any = any or deviations[i] ~= 0
    end
    return any and deviations or nil
end

-- How long a piece has to be for the row's longest stretch: at the bottom, and with what a crest opens at the top.
local function needed_lengths(points, height)
    local bottom, top = 0, 0
    local previous_pitch
    local wedges = {}
    local lengths = {}
    for i = 1, #points - 1 do
        local dx, dy, dz, length = chord(points[i], points[i + 1])
        local pitch = math.atan2(dz, math.sqrt(dx * dx + dy * dy))
        lengths[i] = length
        -- The tops of two pieces part where the row bends down: each gives way by the height times half the bend.
        wedges[i] = previous_pitch and height * math.tan(math.max(0, previous_pitch - pitch) / 2) or 0
        previous_pitch = pitch
        bottom = math.max(bottom, length)
    end
    for i, length in ipairs(lengths) do
        top = math.max(top, length + 2 * math.max(wedges[i], wedges[i + 1] or 0))
    end
    return bottom, top
end

-- How many pieces close the row from a to b (centimetres), and the ground under their joints: the fewest whose long side
-- spans every stretch between two joints. Where the length does not divide evenly the pieces overlap. A few more are
-- spent when the tops would part on a crest.
function M.fill(shape, a, b, ground)
    local _, side = M.long_side(shape)
    side = math.max(M.MIN_ROW_SIDE, side)
    local _, _, height = sizes(shape)
    local _, _, _, length = chord({x = a[1], y = a[2], z = a[3]}, {x = b[1], y = b[2], z = b[3]})
    local count = math.max(1, math.ceil((length - SLACK) / side))
    local closed_count, closed_deviations
    for _ = 1, MAX_FILL_TRIES + MAX_CREST_TRIES do
        if count > M.MAX_PIECES then
            break
        end
        local deviations = sample_deviations(a, b, count, ground)
        local bottom, top = needed_lengths(joints(a, b, count, deviations), height)
        if top <= side + SLACK then
            return count, deviations
        end
        if bottom <= side + SLACK then
            closed_count, closed_deviations = closed_count or count, closed_count and closed_deviations or deviations
            if count >= closed_count + MAX_CREST_TRIES then
                break
            end
            count = count + 1
        else
            count = math.max(count + 1, math.min(math.ceil(count * bottom / side), count * 2))
        end
    end
    if closed_count then
        return closed_count, closed_deviations
    end
    count = math.min(count, M.MAX_PIECES + 1)
    return count, sample_deviations(a, b, count, ground)
end

-- `row` between the ends a and b (centimetres), refilled.
local function filled(row, shape, a, b, ground)
    local count, deviations = M.fill(shape, a, b, ground)
    local item = M.with(row, {a = a, b = b, n = count})
    item.g = deviations
    return item
end

local function stored_point(point)
    return {to_cm(point.x), to_cm(point.y), to_cm(point.z)}
end

function M.new_row(shape_index, shape, from, to, ground)
    return filled({k = M.ROW, i = shape_index}, shape, stored_point(from), stored_point(to), ground)
end

-- The row with its end `side` ("a" or "b") at `point`.
function M.move_end(row, shape, side, point, ground)
    local moved = stored_point(point)
    return filled(row, shape, side == "a" and moved or row.a, side == "b" and moved or row.b, ground)
end

-- `item` moved so its anchor stands at `point` on the ground: a single part's own spot, a row's end a. A row keeps its
-- length and direction; both ends and every joint take the ground's height at their new place.
function M.move_to(item, shape, point, ground)
    if item.k == M.SINGLE then
        return M.with(item, {x = to_cm(point.x), y = to_cm(point.y), z = to_cm(point.z)})
    end
    local a = stored_point(point)
    local b = {a[1] + item.b[1] - item.a[1], a[2] + item.b[2] - item.a[2], a[3] + item.b[3] - item.a[3]}
    local reach = GROUND_WINDOW + math.sqrt((b[1] - a[1]) ^ 2 + (b[2] - a[2]) ^ 2) / 200
    local z = ground and ground(b[1] / 100, b[2] / 100, b[3] / 100, reach)
    if z then
        b[3] = to_cm(z)
    end
    return filled(item, shape, a, b, ground)
end

-- Where the item's anchor stands, in metres.
function M.anchor(item)
    if item.k == M.SINGLE then
        return {x = item.x / 100, y = item.y / 100, z = item.z / 100}
    end
    return M.row_end(item, "a")
end

-- A row's end `side` ("a" or "b") on the ground, in metres.
function M.row_end(row, side)
    local stored = row[side]
    return {x = stored[1] / 100, y = stored[2] / 100, z = stored[3] / 100}
end

-- The row's heading in degrees and its length on the ground plane in metres.
function M.row_line(row)
    local dx, dy = row.b[1] - row.a[1], row.b[2] - row.a[2]
    return math.deg(math.atan2(dx, dy)) % 360, math.sqrt(dx * dx + dy * dy) / 100
end

-- The row turned about its middle to `heading` degrees.
function M.turn_row(row, shape, heading, ground)
    local _, length = M.row_line(row)
    local angle = math.rad(heading)
    local half_x, half_y = math.sin(angle) * length * 50, math.cos(angle) * length * 50
    local middle_x, middle_y = (row.a[1] + row.b[1]) / 2, (row.a[2] + row.b[2]) / 2
    local reach = GROUND_WINDOW + length / 2
    local function end_at(x, y, old_z)
        local z = ground and ground(x / 100, y / 100, (row.a[3] + row.b[3]) / 200, reach)
        return {round(x), round(y), z and to_cm(z) or old_z}
    end
    return filled(row, shape, end_at(middle_x - half_x, middle_y - half_y, row.a[3]),
        end_at(middle_x + half_x, middle_y + half_y, row.b[3]), ground)
end

-- The end of a row other than `except` (an item index) closest to `point` within SNAP_DISTANCE, or nil.
function M.snap(items, point, except)
    local best, best_distance
    for index, item in ipairs(items) do
        if index ~= except and item.k == M.ROW and is_row(item) then
            for _, side in ipairs({"a", "b"}) do
                local candidate = M.row_end(item, side)
                local dx, dy, dz = candidate.x - point.x, candidate.y - point.y, candidate.z - point.z
                local distance = math.sqrt(dx * dx + dy * dy + dz * dz)
                if distance <= M.SNAP_DISTANCE and (not best or distance < best_distance) then
                    best, best_distance = candidate, distance
                end
            end
        end
    end
    return best
end

-- ===== the generated prefab =====================================================================================

local function number_list(...)
    local texts = {}
    for i, value in ipairs({...}) do
        texts[i] = string.format("%.6f", value)
    end
    return "[" .. table.concat(texts, ",") .. "]"
end

function M.collision_type(piece)
    return piece.visible_collision and COLLISION_VISIBLE or COLLISION_MESH
end

-- The pieces as the text of a `.prefab.json`: one JSON object per line, the group first, like the game's own mission
-- prefabs. `rotationMatrix` is the x, y and z axis of the object, three numbers each.
function M.prefab_text(pieces)
    local lines = {string.format('{"name":"%s","class":"SimGroup","groupPosition":"0 0 0"}', GROUP_NAME)}
    for _, piece in ipairs(pieces) do
        local pos, x, y, z = piece.pos, piece.x, piece.y, piece.z
        lines[#lines + 1] = string.format('{"class":"TSStatic","__parent":"%s","position":%s,"rotationMatrix":%s,'
                .. '"shapeName":%s,"collisionType":"%s","useInstanceRenderData":true}',
            GROUP_NAME, number_list(pos.x, pos.y, pos.z),
            number_list(x.x, x.y, x.z, y.x, y.y, y.z, z.x, z.y, z.z),
            '"' .. piece.file:gsub('[%c"\\]', "") .. '"', M.collision_type(piece))
    end
    return table.concat(lines, "\n")
end

return M
