-- BeamComp -- the track editor's parts (ADR-0069 amendment 2026-12-22): choosing one, placing it alone or as a row,
-- moving, turning and deleting it.
--
-- Lives at lua/ge/extensions/beamcomp/race/parteditor.lua inside the client mod zip. Target: client GE (LuaJIT 5.1).
-- The parts themselves belong to the session (race/trackeditor.lua, state.parts and state.part), so save, load, undo and
-- the unsaved flag cover them. This module changes them, always by putting a new list there. It makes no engine call:
-- init.lua installs M.measure, M.ground, M.surface and M.encode, race/partscene.lua shows what state.parts holds.
--
-- A part that follows the ground's slope is measured again by every edit that moves or turns it (trackparts.measured),
-- also while it is dragged. What was measured is stored in the part.
--
-- The mouse mode (ADR-0070) edits gates or parts, never both: M.state.what says which. A press in parts mode picks an
-- end of the selected row (its grab handle), then any part, then free ground.

local M = {}

local trackparts = require("beamcomp/race/trackparts")
local trackeditor = require("beamcomp/race/trackeditor")
local trackmouse = require("beamcomp/race/trackmouse")

M.GATES = "gates"
M.PARTS = "parts"
M.FORM_SINGLE = "single"
M.FORM_ROW = "row"

-- The server's limit for a stored track (server/main.lua, custom_tracks.MAX_TRACK_BYTES; there is no shared source),
-- and how much of it stays free, so a part is refused here before the server refuses the save.
M.MAX_TRACK_BYTES = 65536
M.RESERVED_BYTES = 1024
-- From this share of either limit the panel says that the track is nearly full.
M.NEAR_SHARE = 0.85

-- How close to a part's box a press picks it, in metres: the gates' growth with the distance from the camera, from a
-- smaller base, because a box is a body and not a thin post and parts stand close together.
M.PICK_TOLERANCE = {base = 0.15, slope = 0.015, max = 6.0}

-- A row shorter than this is not drawn yet, in metres.
local MIN_ROW_LENGTH = 0.3
-- The ground at a moved part is searched from this far above the cursor's ground, plus half the way to it, in metres.
local GROUND_WINDOW = 3.0

local COLORS = {
    selected = {r = 1.0, g = 0.85, b = 0.2, a = 0.95},
    hover = {r = 1.0, g = 1.0, b = 1.0, a = 0.95},
    label_bg = {r = 0, g = 0, b = 0, a = 255},
}
local EDGE_RADIUS = 0.03
local HOVER_EDGE_RADIUS = 0.05
local HANDLE_RADIUS = 0.6
local HOVER_HANDLE_RADIUS = 0.85
local END_POST_RADIUS = 0.12
local END_BELOW = 0.6
local END_ABOVE = 2.6

-- (file) -> a shape entry or nil, (x, y, hint, window) -> the ground's height or nil, the same without the terrain where
-- nothing was met (a slope is measured with it), (table) -> JSON text.
M.measure = nil
M.ground = nil
M.surface = nil
M.encode = nil

-- What the next press does. It outlives New and Load: it is the admin's choice, not the track's.
M.state = {
    what = M.GATES,
    form = M.FORM_SINGLE,
    file = nil,       -- the chosen shape's file
    heading = nil,    -- the heading of the last part placed or turned; a new one starts with it
}

-- The heading knob turns a row from where the run of turns began, so rounding the ends does not add up.
local turning = {result = nil, origin = nil}

local function session()
    return trackeditor.state
end

function M.is_on()
    return M.state.what == M.PARTS
end

-- ===== the choices ==============================================================================================

function M.set_what(what)
    if what ~= M.GATES and what ~= M.PARTS then
        return nil, "Choose gates or parts."
    end
    M.state.what = what
    return true
end

function M.set_form(form)
    if form ~= M.FORM_SINGLE and form ~= M.FORM_ROW then
        return nil, "Choose a single part or a row."
    end
    M.state.form = form
    return true
end

-- Choose the shape the next press places. It is measured now, so the first press does not wait for it.
function M.choose(file)
    if type(file) ~= "string" or file == "" then
        return nil, "Choose a part in the list first."
    end
    if not (M.measure and M.measure(file)) then
        return nil, "This part cannot be used: its size cannot be read."
    end
    M.state.file = file
    M.state.what = M.PARTS
    return true
end

-- The map is left: the chosen shape may be one of that map's.
function M.forget_choice()
    M.state.file = nil
    M.state.heading = nil
end

-- ===== the list =================================================================================================

local function set_parts(shapes, items, selected)
    local state = session()
    state.parts = {shapes = shapes, items = items}
    state.part = selected
    trackeditor.touch()
end

local function with_item(items, index, item)
    local list = {}
    for i, known in ipairs(items) do
        list[i] = known
    end
    list[index] = item
    return list
end

local function selected_item()
    local state = session()
    local item = state.part and state.parts.items[state.part]
    return item, item and state.parts.shapes[item.i]
end

function M.item_name(item)
    local shape = item and session().parts.shapes[item.i]
    local name = type(shape) == "table" and trackparts.shape_name(shape.f) or "part"
    return item and item.k == trackparts.ROW and "row of " .. name or name
end

function M.select(index)
    local item = session().parts.items[index]
    session().part = item and trackparts.is_known(item) and index or nil
end

local function encoded_size(value)
    if not M.encode then
        return 0
    end
    local ok, text = pcall(M.encode, value)
    return ok and type(text) == "string" and #text or 0
end

function M.track_bytes()
    return encoded_size(trackeditor.preview_record())
end

-- What stops `item` from joining the track, as a sentence, or nil. `room` is what is left without it:
-- {pieces, bytes, replaced}, from room_without. An item no larger than the one it replaces always fits.
local function refusal(item, room)
    local pieces = trackparts.piece_count(item)
    if pieces > room.pieces then
        return string.format("A track has room for %d pieces.", trackparts.MAX_PIECES)
    end
    local size = encoded_size(item) + 1
    if size > room.bytes and size > room.replaced then
        return "The track is full. Delete a part or clear the driven line to make room."
    end
    return nil
end

-- The room for one item, without `replaced` (the item it stands in for) and with `new_shape` when the track does not
-- have that shape yet.
local function room_without(replaced, new_shape)
    local parts = session().parts
    local pieces = trackparts.MAX_PIECES - trackparts.count_pieces(parts)
    local bytes = M.MAX_TRACK_BYTES - M.RESERVED_BYTES - M.track_bytes()
    local replaced_bytes = 0
    if replaced then
        pieces = pieces + trackparts.piece_count(replaced)
        replaced_bytes = encoded_size(replaced) + 1
        bytes = bytes + replaced_bytes
    end
    if new_shape then
        bytes = bytes - encoded_size(new_shape) - 1
    end
    return {pieces = pieces, bytes = bytes, replaced = replaced_bytes}
end

-- `item` with the slope of the ground where it stands now.
local function measured(item, shape)
    return trackparts.measured(item, shape, M.surface)
end

-- ===== placing ==================================================================================================

-- The chosen shape in the track's shape list: the list, its index, the shape, and the room for a new item of it.
local function chosen_shape()
    local file = M.state.file
    if not file then
        return nil, "Choose a part in the list first."
    end
    local shape = M.measure and M.measure(file)
    if not shape then
        return nil, "This part cannot be used: its size cannot be read."
    end
    local known = session().parts.shapes
    local shapes, index = trackparts.with_shape(known, shape)
    return {shapes = shapes, index = index, shape = shapes[index],
        room = room_without(nil, shapes ~= known and shape or nil)}
end

-- Append a single part of the chosen shape at `point` on the ground, selected. `look` is the camera's direction, the
-- heading of the first part. The caller opened the undo step. Returns true, or nil plus why not.
local function append_single(point, look)
    local chosen, why = chosen_shape()
    if not chosen then
        return nil, why
    end
    local heading = M.state.heading or trackmouse.start_heading(nil, point, look)
    local item = measured(trackparts.new_single(chosen.index, point, heading), chosen.shape)
    why = refusal(item, chosen.room)
    if why then
        return nil, why
    end
    local items = session().parts.items
    set_parts(chosen.shapes, with_item(items, #items + 1, item), #items + 1)
    M.state.heading = heading
    return true
end

-- Enter: a single part at the screen-centre cross. A row needs two points, so it is drawn with the mouse only.
function M.place_at_cross(point, look)
    if M.state.form == M.FORM_ROW then
        return nil, "Draw a row with the mouse: press at its start, drag to its end."
    end
    trackeditor.begin_edit("place " .. trackparts.shape_name(M.state.file or "part"))
    local ok, why = append_single(point, look)
    if not ok then
        trackeditor.cancel_edit()
        return nil, why
    end
    trackeditor.commit_edit()
    return true
end

-- ===== the selected part ========================================================================================

local function height_field(metres)
    local value = math.max(trackparts.MIN_HEIGHT, math.min(trackparts.MAX_HEIGHT, metres))
    return math.floor(value * 100 + 0.5)
end

local function turned(item, shape, degrees)
    if item.k == trackparts.SINGLE then
        return measured(trackparts.with(item, {h = trackparts.stored_heading(degrees)}), shape)
    end
    local origin = turning.result == item and turning.origin or item
    local row = measured(trackparts.turn_row(origin, shape, degrees, M.ground), shape)
    turning = {result = row, origin = origin}
    return row
end

-- `item` with one of its fields set, or without it for nil and 0: a field at its default is not stored.
local function with_optional(item, field, value)
    local result = trackparts.with(item, {})
    result[field] = value ~= 0 and value or nil
    return result
end

local KNOBS = {
    heading = {name = "heading", change = turned},
    height = {name = "height", change = function(item, _, metres)
        return with_optional(item, "u", height_field(metres))
    end},
    tiltForward = {name = "tilt forward", single_only = true, change = function(item, _, degrees)
        return with_optional(item, "p", trackparts.stored_tilt(degrees))
    end},
    tiltSideways = {name = "tilt sideways", single_only = true, change = function(item, _, degrees)
        return with_optional(item, "r", trackparts.stored_tilt(degrees))
    end},
    followSlope = {name = "slope", is_switch = true, change = function(item, shape, value)
        return trackparts.set_follows_slope(item, value ~= 0, shape, M.surface)
    end},
}

-- The panel's settings of the selected part: "heading", "tiltForward" and "tiltSideways" in degrees, "height" in metres
-- above the ground, "followSlope" 1 for on and 0 for off. A row takes its pitch from the ground, so it has no tilt.
function M.set_knob(knob, value)
    local item, shape = selected_item()
    if not item then
        return nil, "Select a part first."
    end
    if type(value) ~= "number" or value ~= value then
        return nil, "That is not a number."
    end
    local setting = KNOBS[knob]
    if not setting or (setting.single_only and item.k == trackparts.ROW) then
        return nil, "This part has no such setting."
    end
    if setting.is_switch and trackparts.follows_slope(item) == (value ~= 0) then
        return true
    end
    local change = setting.change(item, shape, value)
    local why = refusal(change, room_without(item))
    if why then
        return nil, why
    end
    -- Turns of a knob in a row are one undo step, a switch is one each time: on and off again would undo to nothing.
    local step = setting.is_switch and knob .. (value ~= 0 and " on" or " off") or knob
    trackeditor.record_part_knob(setting.name .. " of " .. M.item_name(item), step, item, change)
    local parts = session().parts
    set_parts(parts.shapes, with_item(parts.items, session().part, change), session().part)
    if knob == "heading" and item.k == trackparts.SINGLE then
        M.state.heading = change.h / 10
    end
    return true
end

-- The selected part in one line, for the log.
function M.selected_text()
    local item = selected_item()
    return item and string.format("%s: %s", M.item_name(item), trackparts.describe_tilt(item)) or "no part selected"
end

function M.delete_selected()
    local item = selected_item()
    if not item then
        return nil, "Select a part first."
    end
    trackeditor.begin_edit("delete " .. M.item_name(item))
    local parts, gone = session().parts, session().part
    local items = {}
    for i, known in ipairs(parts.items) do
        if i ~= gone then
            items[#items + 1] = known
        end
    end
    set_parts(parts.shapes, items, nil)
    trackeditor.commit_edit()
    return true
end

-- ===== picking ==================================================================================================

local function dot(a, b)
    return a.x * b.x + a.y * b.y + a.z * b.z
end

local AXES = {"x", "y", "z"}

-- How far along `ray` it enters the piece's box grown by `margin` metres, or nil when it misses.
local function enter_box(ray, piece, margin)
    local offset = {x = ray.pos.x - piece.pos.x, y = ray.pos.y - piece.pos.y, z = ray.pos.z - piece.pos.z}
    local near, far = 0, math.huge
    for axis, name in ipairs(AXES) do
        local place, step = dot(offset, piece[name]), dot(ray.dir, piece[name])
        local low, high = piece.box[axis] / 100 - margin, piece.box[axis + 3] / 100 + margin
        if math.abs(step) < 1e-9 then
            if place < low or place > high then
                return nil
            end
        else
            local first, second = (low - place) / step, (high - place) / step
            near = math.max(near, math.min(first, second))
            far = math.min(far, math.max(first, second))
        end
    end
    return near <= far and near or nil
end

local pieces_of = setmetatable({}, {__mode = "k"})   -- item -> its pieces; items are never changed in place

local function item_pieces(item)
    local pieces = pieces_of[item]
    if not pieces then
        pieces = trackparts.is_known(item) and trackparts.pieces(item, session().parts.shapes[item.i]) or {}
        pieces_of[item] = pieces
    end
    return pieces
end

-- The post a row's end is grabbed at: from below the ground to above the pieces.
local function end_post(row, side)
    local point = trackparts.row_end(row, side)
    return {x = point.x, y = point.y, z = point.z - END_BELOW}, {x = point.x, y = point.y, z = point.z + END_ABOVE}, point
end

local function pick_end(ray)
    local item = selected_item()
    if not item or item.k ~= trackparts.ROW then
        return nil
    end
    local _, length = trackparts.row_line(item)
    local best
    for _, side in ipairs({"a", "b"}) do
        local bottom, top = end_post(item, side)
        local distance, along = trackmouse.ray_segment(ray, bottom, top)
        local tolerance = math.min(trackmouse.tolerance("post", along), length * trackmouse.POST_SHARE)
        if distance <= tolerance and (not best or distance < best.distance) then
            best = {kind = "end", index = session().part, side = side, distance = distance}
        end
    end
    return best
end

-- The part the ray meets first; one it only passes closely counts when it meets none. A part behind the ground under the
-- cursor is hidden and never picked.
local function pick_part(ray, ground)
    local limit = math.huge
    if ground then
        local dx, dy, dz = ground.x - ray.pos.x, ground.y - ray.pos.y, ground.z - ray.pos.z
        limit = math.sqrt(dx * dx + dy * dy + dz * dz)
    end
    local rule = M.PICK_TOLERANCE
    local hit, close
    for index, item in ipairs(session().parts.items) do
        for _, piece in ipairs(item_pieces(item)) do
            local distance = enter_box(ray, piece, 0)
            if distance then
                if distance <= limit + rule.base and (not hit or distance < hit.distance) then
                    hit = {kind = "part", index = index, distance = distance}
                end
            elseif not hit then
                local away = dot({x = piece.base.x - ray.pos.x, y = piece.base.y - ray.pos.y,
                    z = piece.base.z - ray.pos.z}, ray.dir)
                local margin = math.min(rule.max, rule.base + rule.slope * math.max(0, away))
                distance = enter_box(ray, piece, margin)
                if distance and distance <= limit + margin and (not close or distance < close.distance) then
                    close = {kind = "part", index = index, distance = distance}
                end
            end
        end
    end
    return hit or close
end

-- What a press at `ray` picks; `ground` is its point on the ground, or nil. Returns {kind = "end", index, side} |
-- {kind = "part", index} | {kind = "ground", point} | {kind = "none"}.
function M.pick(ray, ground)
    return pick_end(ray) or pick_part(ray, ground) or (ground and {kind = "ground", point = ground}) or {kind = "none"}
end

-- ===== a press and what follows it ==============================================================================

function M.picked_name(pick)
    if pick.kind == "end" then
        return "an end of the " .. M.item_name(session().parts.items[pick.index])
    end
    if pick.kind == "part" then
        return "part " .. pick.index .. " (" .. M.item_name(session().parts.items[pick.index]) .. ")"
    end
    return "free ground"
end

-- The left button went down on `pick`. A part is selected, free ground gets a single part at once; a row and every move
-- begin when the mouse moves (M.follow). Returns the gesture for M.follow and M.finish, or nil plus why not.
function M.press(pick, ground, look)
    local state = session()
    if pick.kind == "end" or pick.kind == "part" then
        local item = state.parts.items[pick.index]
        M.select(pick.index)
        local held = pick.kind == "end" and trackparts.row_end(item, pick.side) or trackparts.anchor(item)
        return {kind = pick.kind, index = pick.index, side = pick.side, item = item, shape = state.parts.shapes[item.i],
            name = M.item_name(item), offset = trackmouse.grab_offset(held, ground)}
    end
    local name = trackparts.shape_name(M.state.file or "part")
    if M.state.form == M.FORM_ROW then
        local chosen, why = chosen_shape()
        if not chosen then
            return nil, why
        end
        return {kind = "row", name = "row of " .. name, chosen = chosen, items = state.parts.items,
            from = trackparts.snap(state.parts.items, pick.point) or pick.point}
    end
    trackeditor.begin_edit("place " .. name)
    local ok, why = append_single(pick.point, look)
    if not ok then
        trackeditor.cancel_edit()
        return nil, why
    end
    return {kind = "single", name = name, index = state.part, item = state.parts.items[state.part], editing = true}
end

local EDIT_NAMES = {row = "draw ", ["end"] = "pull ", part = "move "}

-- Put `item` where the gesture works, measured there, unless it does not fit: then the last one that did stays, and the
-- reason is told when the button is released.
local function apply(gesture, item, shapes, items)
    item = measured(item, shapes[item.i])
    gesture.room = gesture.room or (gesture.chosen and gesture.chosen.room) or room_without(gesture.item)
    gesture.refused = refusal(item, gesture.room)
    if gesture.refused then
        return
    end
    if not gesture.editing then
        trackeditor.begin_edit(EDIT_NAMES[gesture.kind] .. gesture.name)
        gesture.editing = true
    end
    set_parts(shapes, with_item(items, gesture.index, item), gesture.index)
end

local function ground_at(x, y, near)
    local dx, dy = x - near.x, y - near.y
    local window = GROUND_WINDOW + math.sqrt(dx * dx + dy * dy) / 2
    return {x = x, y = y, z = M.ground and M.ground(x, y, near.z, window) or near.z}
end

local function follow_row(gesture, ground)
    local target = trackparts.snap(gesture.items, ground) or ground
    local dx, dy = target.x - gesture.from.x, target.y - gesture.from.y
    if math.sqrt(dx * dx + dy * dy) < MIN_ROW_LENGTH then
        return
    end
    gesture.index = #gesture.items + 1
    local chosen = gesture.chosen
    apply(gesture, trackparts.new_row(chosen.index, chosen.shape, gesture.from, target, M.ground), chosen.shapes,
        gesture.items)
end

local function follow_end(gesture, ground)
    local parts = session().parts
    local target = ground_at(ground.x + gesture.offset.x, ground.y + gesture.offset.y, ground)
    target = trackparts.snap(parts.items, target, gesture.index) or target
    local other = trackparts.row_end(gesture.item, gesture.side == "a" and "b" or "a")
    local dx, dy = target.x - other.x, target.y - other.y
    if math.sqrt(dx * dx + dy * dy) < MIN_ROW_LENGTH then
        return
    end
    apply(gesture, trackparts.move_end(gesture.item, gesture.shape, gesture.side, target, M.ground), parts.shapes,
        parts.items)
end

local function follow_move(gesture, ground)
    local parts = session().parts
    local target = ground_at(ground.x + gesture.offset.x, ground.y + gesture.offset.y, ground)
    apply(gesture, trackparts.move_to(gesture.item, gesture.shape, target, M.ground), parts.shapes, parts.items)
end

-- The press moved past the drag threshold: a new part turns with the motion `dx` (pixels to the right), everything else
-- follows the ground under the cursor.
function M.follow(gesture, ground, dx)
    if gesture.kind == "single" then
        local heading = (gesture.item.h / 10 + dx * trackmouse.TURN_PER_PIXEL) % 360
        local parts = session().parts
        local item = trackparts.with(gesture.item, {h = trackparts.stored_heading(heading)})
        item = measured(item, parts.shapes[item.i])
        set_parts(parts.shapes, with_item(parts.items, gesture.index, item), gesture.index)
        M.state.heading = heading
        return
    end
    if not ground or (gesture.last and gesture.last.x == ground.x and gesture.last.y == ground.y) then
        return
    end
    gesture.last = ground
    if gesture.kind == "row" then
        follow_row(gesture, ground)
    elseif gesture.kind == "end" then
        follow_end(gesture, ground)
    else
        follow_move(gesture, ground)
    end
end

local function outcome(gesture)
    local item = session().parts.items[gesture.index or 0]
    if not item then
        return "nothing placed"
    end
    if not gesture.editing then
        return "selected " .. gesture.name
    end
    if item.k == trackparts.ROW then
        local heading, length = trackparts.row_line(item)
        return string.format("%s%s: %.1f m at heading %.0f, %d piece(s), %s", EDIT_NAMES[gesture.kind] or "",
            gesture.name, length, heading, trackparts.piece_count(item), trackparts.describe_tilt(item))
    end
    local at = trackparts.anchor(item)
    return string.format("%s%s at (%.1f, %.1f, %.1f), heading %.0f, %s", gesture.kind == "single" and "place " or "move ",
        gesture.name, at.x, at.y, at.z, item.h / 10, trackparts.describe_tilt(item))
end

-- The press ended. Its change becomes one undo step, or is put back when `cancelled`. Returns what it did, for the log,
-- and a sentence for the player when there is something to tell.
function M.finish(gesture, cancelled)
    if cancelled then
        if gesture.editing then
            trackeditor.cancel_edit()
        end
        return gesture.editing and "put back" or "nothing changed"
    end
    local text = outcome(gesture)
    if gesture.editing then
        trackeditor.commit_edit()
    end
    if gesture.refused then
        return text .. " (stopped: " .. gesture.refused .. ")", gesture.refused
    end
    if gesture.kind == "row" and not gesture.editing then
        return text, "Hold the mouse button at the start of the row and drag to its end."
    end
    return text
end

-- ===== what the panel and the world show ========================================================================

local function selected_summary()
    local item = selected_item()
    if not item then
        return nil
    end
    local is_row = item.k == trackparts.ROW
    local heading, length
    if is_row then
        heading, length = trackparts.row_line(item)
    end
    return {
        name = M.item_name(item),
        row = is_row,
        heading = heading or item.h / 10,
        height = trackparts.optional(item, "u") / 100,
        tiltForward = not is_row and trackparts.optional(item, "p") / 10 or nil,
        tiltSideways = not is_row and trackparts.optional(item, "r") / 10 or nil,
        followSlope = trackparts.follows_slope(item),
        length = length,
        pieces = trackparts.piece_count(item),
    }
end

local size_cache = {}   -- the record's size at one version of one session

local function cached_bytes()
    local state = session()
    if size_cache.version ~= state.version or size_cache.session ~= state.session then
        size_cache = {version = state.version, session = state.session, bytes = M.track_bytes()}
    end
    return size_cache.bytes
end

-- The parts section's own state, plain data. `fill` is the fuller of the two limits, 0..1.
function M.summary()
    local state = session()
    local pieces = trackparts.count_pieces(state.parts)
    local fill = 0
    if state.active then
        fill = math.max(pieces / trackparts.MAX_PIECES, cached_bytes() / (M.MAX_TRACK_BYTES - M.RESERVED_BYTES))
    end
    return {
        what = M.state.what,
        form = M.state.form,
        file = M.state.file,
        name = M.state.file and trackparts.shape_name(M.state.file) or nil,
        selected = selected_summary(),
        count = #state.parts.items,
        pieces = pieces,
        maxPieces = trackparts.MAX_PIECES,
        fill = fill,
        nearlyFull = fill >= M.NEAR_SHARE,
    }
end

local function cylinder(items, a, b, radius, color)
    items.cylinders[#items.cylinders + 1] = {a = a, b = b, radius = radius, color = color}
end

local function corner(piece, x, y, z)
    local pos, box = piece.pos, piece.box
    local along_x, along_y, along_z = box[x] / 100, box[y] / 100, box[z] / 100
    return {
        x = pos.x + piece.x.x * along_x + piece.y.x * along_y + piece.z.x * along_z,
        y = pos.y + piece.x.y * along_x + piece.y.y * along_y + piece.z.y * along_z,
        z = pos.z + piece.x.z * along_x + piece.y.z * along_y + piece.z.z * along_z,
    }
end

-- The outline of an item: the box of a single part, the top edges of a row's pieces.
local function outline(item, radius, color, items)
    local whole = item.k == trackparts.SINGLE
    for _, piece in ipairs(item_pieces(item)) do
        local tops = {corner(piece, 1, 2, 6), corner(piece, 4, 2, 6), corner(piece, 4, 5, 6), corner(piece, 1, 5, 6)}
        local bottoms = whole and {corner(piece, 1, 2, 3), corner(piece, 4, 2, 3), corner(piece, 4, 5, 3),
            corner(piece, 1, 5, 3)}
        for i = 1, 4 do
            cylinder(items, tops[i], tops[i % 4 + 1], radius, color)
            if bottoms then
                cylinder(items, bottoms[i], bottoms[i % 4 + 1], radius, color)
                cylinder(items, bottoms[i], tops[i], radius, color)
            end
        end
    end
end

local function end_handle(row, side, radius, color, items)
    local bottom, top, point = end_post(row, side)
    cylinder(items, bottom, top, END_POST_RADIUS, color)
    cylinder(items, {x = point.x, y = point.y, z = point.z - 0.05}, {x = point.x, y = point.y, z = point.z + 0.25},
        radius, color)
end

local function label(item, text, color, items)
    local at = trackparts.anchor(item)
    local top = at.z
    local first = item_pieces(item)[1]
    if first then
        for _, x in ipairs({1, 4}) do
            for _, y in ipairs({2, 5}) do
                top = math.max(top, corner(first, x, y, 3).z, corner(first, x, y, 6).z)
            end
        end
    end
    items.texts[#items.texts + 1] = {pos = {x = at.x, y = at.y, z = top + 1.0}, text = text, color = color,
        background = COLORS.label_bg}
end

-- The name a hover shows for `pick`.
function M.hover_label(pick)
    if pick.kind == "end" then
        return "end of the row"
    end
    if pick.kind == "part" then
        return M.item_name(session().parts.items[pick.index])
    end
    if not M.state.file then
        return "choose a part in the list"
    end
    return (M.state.form == M.FORM_ROW and "new row of " or "new ") .. trackparts.shape_name(M.state.file)
end

-- What the world shows in parts mode: the selected part's outline, a selected row's two end handles, and what a press
-- would grab (`hover`, a pick).
function M.draw(hover, items)
    local selected = selected_item()
    if selected then
        outline(selected, EDGE_RADIUS, COLORS.selected, items)
        if selected.k == trackparts.ROW then
            end_handle(selected, "a", HANDLE_RADIUS, COLORS.selected, items)
            end_handle(selected, "b", HANDLE_RADIUS, COLORS.selected, items)
        end
    end
    local hovered = hover and hover.index and session().parts.items[hover.index]
    if hovered and hover.kind == "end" then
        end_handle(hovered, hover.side, HOVER_HANDLE_RADIUS, COLORS.hover, items)
    elseif hovered then
        outline(hovered, HOVER_EDGE_RADIUS, COLORS.hover, items)
        label(hovered, M.hover_label(hover), COLORS.hover, items)
    end
end

-- The live line beside a part under a hold or a drag.
function M.gesture_items(items)
    local item = selected_item()
    if not item then
        return
    end
    if item.k == trackparts.ROW then
        local _, length = trackparts.row_line(item)
        label(item, string.format("%.1f m, %d piece(s)", length, trackparts.piece_count(item)), COLORS.selected, items)
    else
        label(item, string.format("heading %.0f", item.h / 10), COLORS.selected, items)
    end
end

return M
