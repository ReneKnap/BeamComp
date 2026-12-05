-- BeamComp -- the track editor's mouse mode: what a press picks, what a hold or a drag does, and what the world shows
-- for it (ADR-0070).
--
-- Lives at lua/ge/extensions/beamcomp/race/trackmouse.lua inside the client mod zip. Target: client GE (LuaJIT 5.1).
-- Pure: plain {x, y, z} tables in, plain numbers and tables out, no engine calls. race/trackinput.lua reads the world,
-- race/trackeditor.lua owns the course, init.lua's M.tracks.mouse joins the three.
--
-- A press picks in the brief's order: a post of the selected gate (its grab handle), then any gate, then the line
-- between two consecutive gates, then free ground. Each test is the distance between the press's ray and a segment of
-- what is drawn, against a tolerance that grows with the distance from the camera, so a far gate can still be hit.

local M = {}

local customtrack = require("beamcomp/race/customtrack")

-- Picking tolerances in meters at the closest point: base + slope * (meters from the camera), at most max.
M.TOLERANCE = {
    post = {base = 0.75, slope = 0.02, max = 8.0},
    gate = {base = 0.6, slope = 0.015, max = 6.0},
    line = {base = 0.6, slope = 0.01, max = 4.0},
}
-- A post's tolerance never reaches past this share of its gate's width, so the middle half of the selected gate is
-- always the gate (a drag that moves it) and never its posts, however far away the camera is.
M.POST_SHARE = 0.25

-- A press that moves less than this, in pixels, is a click; past it, it is a hold or a drag.
M.DRAG_THRESHOLD = 5.0
-- Holding on a new gate: degrees it turns per pixel to the right, meters it widens per pixel up.
M.TURN_PER_PIXEL = 0.5
M.WIDTH_PER_PIXEL = 0.05
-- Without a cursor position the ray's own angles stand in for it, at this many pixels per degree.
M.FALLBACK_PIXELS_PER_DEGREE = 30.0
-- How high above the surface a new gate stands: about where a car's reference node puts a gate placed from the car,
-- so the race detects both kinds alike.
M.GATE_LIFT = 0.5
-- The gate before a new one gives its heading only from at least this far away.
M.MIN_LEAD = 0.5
-- The ray as a segment, for the distance tests.
M.RAY_LENGTH = 3000.0

local EPSILON = 1e-9

local COLORS = {
    hover = {r = 1.0, g = 1.0, b = 1.0, a = 0.95},
    cross = {r = 1.0, g = 1.0, b = 1.0, a = 0.9},
    marker = {r = 1.0, g = 0.85, b = 0.2, a = 0.9},
    label = {r = 1.0, g = 1.0, b = 1.0, a = 1.0},
    label_bg = {r = 0, g = 0, b = 0, a = 255},
}
local HOVER_POST_RADIUS = 0.35
local HOVER_BAR_RADIUS = 0.14
local HOVER_HANDLE_RADIUS = 0.85
local HOVER_LINE_RADIUS = 0.16
local HOVER_LINE_LIFT = 0.3
-- The screen-centre cross: drawn this far ahead of the camera, so it sits on the screen centre whatever is behind it.
local CROSS_DISTANCE = 5.0
local CROSS_ARM = 0.07
local CROSS_RADIUS = 0.005
-- The marker on the ground: grows with the distance from the camera so it reads the same size on screen.
local MARKER_SIZE = 0.6
local MARKER_SLOPE = 0.012
local MARKER_RADIUS = 0.05

-- ===== vectors ==================================================================================================

local function sub(a, b)
    return {x = a.x - b.x, y = a.y - b.y, z = a.z - b.z}
end

local function add(a, b)
    return {x = a.x + b.x, y = a.y + b.y, z = a.z + b.z}
end

local function scale(a, k)
    return {x = a.x * k, y = a.y * k, z = a.z * k}
end

local function dot(a, b)
    return a.x * b.x + a.y * b.y + a.z * b.z
end

local function cross(a, b)
    return {x = a.y * b.z - a.z * b.y, y = a.z * b.x - a.x * b.z, z = a.x * b.y - a.y * b.x}
end

local function length(a)
    return math.sqrt(dot(a, a))
end

local function normalized(a)
    local size = length(a)
    return size > EPSILON and scale(a, 1 / size) or nil
end

local function clamp(value, low, high)
    return math.max(low, math.min(high, value))
end

local function horizontal_distance(a, b)
    local dx, dy = a.x - b.x, a.y - b.y
    return math.sqrt(dx * dx + dy * dy)
end

-- The closest points of the segments p1..q1 and p2..q2 (Ericson, Real-Time Collision Detection, 5.1.9): the distance
-- between them, the parameter s along the first and t along the second (both 0..1), and the point on the second.
local function segment_segment(p1, q1, p2, q2)
    local d1 = sub(q1, p1)
    local d2 = sub(q2, p2)
    local r = sub(p1, p2)
    local a = dot(d1, d1)
    local e = dot(d2, d2)
    local f = dot(d2, r)
    local s, t
    if a <= EPSILON and e <= EPSILON then
        s, t = 0, 0
    elseif a <= EPSILON then
        s, t = 0, clamp(f / e, 0, 1)
    else
        local c = dot(d1, r)
        if e <= EPSILON then
            s, t = clamp(-c / a, 0, 1), 0
        else
            local b = dot(d1, d2)
            local denominator = a * e - b * b
            s = denominator > EPSILON and clamp((b * f - c * e) / denominator, 0, 1) or 0
            t = (b * s + f) / e
            if t < 0 then
                s, t = clamp(-c / a, 0, 1), 0
            elseif t > 1 then
                s, t = clamp((b - c) / a, 0, 1), 1
            end
        end
    end
    local on_first = add(p1, scale(d1, s))
    local on_second = add(p2, scale(d2, t))
    return length(sub(on_first, on_second)), s, t, on_second
end

-- ===== picking ==================================================================================================

-- The tolerance of a `kind` ("post", "gate", "line") test `distance` meters from the camera.
function M.tolerance(kind, distance)
    local rule = M.TOLERANCE[kind]
    return math.min(rule.max, rule.base + rule.slope * math.max(0, distance))
end

-- How close the ray {pos, dir} passes the segment a..b: the distance, how far from the camera along the ray, and the
-- closest point on the segment.
function M.ray_segment(ray, a, b)
    local far = add(ray.pos, scale(ray.dir, M.RAY_LENGTH))
    local distance, s, _, point = segment_segment(ray.pos, far, a, b)
    return distance, s * M.RAY_LENGTH, point
end

-- The segments a gate is picked by: its two posts, its top bar, its span at its own height and its arrow.
local function gate_segments(geometry)
    return {
        {geometry.left_bottom, geometry.left_top},
        {geometry.right_bottom, geometry.right_top},
        {geometry.left_top, geometry.right_top},
        {geometry.left, geometry.right},
        {geometry.center, geometry.arrow_tip},
    }
end

-- The lines between consecutive gates of `course`, and a circuit's closing one: {a, b} course entries.
function M.lines(course, closed)
    local lines = {}
    for i = 1, #course - 1 do
        lines[#lines + 1] = {a = course[i], b = course[i + 1]}
    end
    if closed and #course >= 3 then
        lines[#lines + 1] = {a = course[#course], b = course[1]}
    end
    return lines
end

-- The best hit of `kind` among `segments` ({{a, b, fields}}), within the kind's tolerance and at most `cap`, or nil.
local function closest_hit(ray, kind, segments, cap)
    local best
    for _, segment in ipairs(segments) do
        local distance, along, point = M.ray_segment(ray, segment[1], segment[2])
        local tolerance = math.min(M.tolerance(kind, along), cap or math.huge)
        if distance <= tolerance and (not best or distance < best.distance) then
            local fields = segment.fields
            best = {kind = kind, distance = distance, point = point, position = fields.position, side = fields.side,
                from = fields.from, to = fields.to}
        end
    end
    return best
end

-- What a press at `ray` would pick. `course` is trackeditor.course_poses(), `selected` the selected course position,
-- `closed` whether the course closes onto its start (a circuit), `ground` the ray's point on the ground or nil.
-- Returns {kind = "post", position, side} | {kind = "gate", position} | {kind = "ground", point} | {kind = "none"} |
-- {kind = "line", from, to, point, on_ground}, where a line's point is where a new gate goes: the ground under the
-- cursor, or the closest point of the line when the cursor has no ground under it.
function M.pick(ray, ground, course, selected, closed)
    local entry = selected and course[selected]
    if entry then
        local geometry = entry.geometry
        local hit = closest_hit(ray, "post", {
            {geometry.left_bottom, geometry.left_top, fields = {position = entry.position, side = "left"}},
            {geometry.right_bottom, geometry.right_top, fields = {position = entry.position, side = "right"}},
        }, entry.pose.w * M.POST_SHARE)
        if hit then
            return hit
        end
    end
    local gates = {}
    for _, item in ipairs(course) do
        for _, segment in ipairs(gate_segments(item.geometry)) do
            gates[#gates + 1] = {segment[1], segment[2], fields = {position = item.position}}
        end
    end
    local hit = closest_hit(ray, "gate", gates)
    if hit then
        return hit
    end
    local lines = {}
    for _, line in ipairs(M.lines(course, closed)) do
        lines[#lines + 1] = {line.a.geometry.center, line.b.geometry.center,
            fields = {from = line.a.position, to = line.b.position}}
    end
    hit = closest_hit(ray, "line", lines)
    if hit then
        hit.on_ground = ground ~= nil
        hit.point = ground or hit.point
        return hit
    end
    if ground then
        return {kind = "ground", point = ground}
    end
    return {kind = "none"}
end

-- ===== a new gate ===============================================================================================

local function last_of(course, kinds)
    for i = #course, 1, -1 do
        if kinds[course[i].kind] then
            return course[i]
        end
    end
    return nil
end

-- Where a press on `pick` ("ground" or "line") puts a new gate, with `armed` ("start", "finish" or nil):
-- {what = "start" | "checkpoint" | "finish", index (checkpoints), previous (the course entry before it, or nil),
-- name (the gate's name once placed)}. Free ground goes after the last checkpoint, which on a sprint with a finish is
-- before the finish; a track without a start gets its start; a line inserts between its two gates (a circuit's
-- closing line appends); a circuit's start comes after its last checkpoint.
function M.slot(pick, armed, course, closed)
    local gates = 0
    for _, entry in ipairs(course) do
        if entry.kind == "gate" then
            gates = gates + 1
        end
    end
    local has_start = course[1] ~= nil and course[1].kind == "start"
    if armed == "start" or not has_start then
        local previous = closed and last_of(course, {gate = true}) or nil
        return {what = "start", previous = previous, name = "the start"}
    end
    if armed == "finish" then
        return {what = "finish", previous = last_of(course, {start = true, gate = true}), name = "the finish"}
    end
    if pick.kind == "line" then
        local before = course[pick.from]
        local index = before.kind == "start" and 1 or before.index + 1
        return {what = "checkpoint", index = index, previous = before, name = "CP " .. index}
    end
    return {what = "checkpoint", index = gates + 1, previous = last_of(course, {start = true, gate = true}),
        name = "CP " .. (gates + 1)}
end

-- The heading a new gate starts with: from the gate before it to the new point; with none, or with one closer than
-- MIN_LEAD, the camera's horizontal look direction `look`; north when even that has none.
function M.start_heading(previous_pose, point, look)
    if previous_pose and horizontal_distance(previous_pose, point) >= M.MIN_LEAD then
        return customtrack.heading_of(point.x - previous_pose.x, point.y - previous_pose.y)
    end
    return look and customtrack.heading_of(look.x, look.y) or 0
end

-- ===== holds and drags ==========================================================================================

-- The motion since the press in pixels (dx to the right, dy down), and whether it passed the drag threshold.
function M.motion(from, to)
    local dx, dy = to.x - from.x, to.y - from.y
    return dx, dy, math.sqrt(dx * dx + dy * dy) >= M.DRAG_THRESHOLD
end

-- A screen position in pixels made from the ray direction `dir` alone, for a game without a cursor position: the yaw
-- to the right and the pitch downward since `reference` (the press's direction), at FALLBACK_PIXELS_PER_DEGREE.
-- Relative to the press, so a yaw across north does not jump.
function M.virtual_xy(dir, reference)
    local yaw = math.deg(math.atan2(dir.x, dir.y) - math.atan2(reference.x, reference.y))
    yaw = (yaw + 180) % 360 - 180
    local pitch = math.deg(math.asin(clamp(dir.z, -1, 1)) - math.asin(clamp(reference.z, -1, 1)))
    return {x = yaw * M.FALLBACK_PIXELS_PER_DEGREE, y = -pitch * M.FALLBACK_PIXELS_PER_DEGREE}
end

-- A new gate under a hold: the start value `start` {h, w} turned by the motion to the right and widened by the motion
-- up, the width inside part 1's bounds. Returns heading, width.
function M.hold_shape(start, dx, dy)
    local width = clamp(start.w - dy * M.WIDTH_PER_PIXEL, customtrack.MIN_WIDTH, customtrack.MAX_WIDTH)
    return (start.h + dx * M.TURN_PER_PIXEL) % 360, width
end

-- A post of the gate centred at `center` dragged to `point` on the ground: the centre stays, the line through both
-- posts is the gate. Returns the heading (the dragged post stays on its own `side`) and the width, twice the distance
-- from the centre, inside part 1's bounds; nil when the point is on the centre.
function M.post_shape(center, side, point)
    local dx, dy = point.x - center.x, point.y - center.y
    local distance = math.sqrt(dx * dx + dy * dy)
    if distance < 1e-6 then
        return nil
    end
    local right_x, right_y = dx / distance, dy / distance
    if side == "left" then
        right_x, right_y = -right_x, -right_y
    end
    -- The right of a heading is (forward.y, -forward.x), so the heading's forward is (-right.y, right.x).
    local heading = customtrack.heading_of(-right_y, right_x)
    return heading, clamp(2 * distance, customtrack.MIN_WIDTH, customtrack.MAX_WIDTH)
end

-- The offset a gate is grabbed at, from the press's point on the ground to its centre; none without a ground point.
function M.grab_offset(center, point)
    if not point then
        return {x = 0, y = 0}
    end
    return {x = center.x - point.x, y = center.y - point.y}
end

-- ===== what the world shows =====================================================================================

local function cylinder(items, a, b, radius, color)
    items.cylinders[#items.cylinders + 1] = {a = a, b = b, radius = radius, color = color}
end

local function text(items, pos, label, color)
    items.texts[#items.texts + 1] = {pos = pos, text = label, color = color or COLORS.label, background = COLORS.label_bg}
end

-- A cross lying on the ground at `point`, its size growing with `distance` from the camera.
local function ground_marker(items, point, distance, color)
    local size = MARKER_SIZE + MARKER_SLOPE * distance
    local z = point.z + 0.05
    cylinder(items, {x = point.x - size, y = point.y, z = z}, {x = point.x + size, y = point.y, z = z}, MARKER_RADIUS,
        color)
    cylinder(items, {x = point.x, y = point.y - size, z = z}, {x = point.x, y = point.y + size, z = z}, MARKER_RADIUS,
        color)
    cylinder(items, {x = point.x, y = point.y, z = z}, {x = point.x, y = point.y, z = z + size}, MARKER_RADIUS, color)
end

-- The name a hover shows for `pick`: the gate or post under the cursor, or where the next gate would go (`slot`).
function M.hover_label(pick, slot, course)
    if pick.kind == "post" then
        return "post of " .. course[pick.position].label
    end
    if pick.kind == "gate" then
        return course[pick.position].label
    end
    if not slot then
        return nil
    end
    if slot.what == "start" then
        return "start here"
    end
    if slot.what == "finish" then
        return "finish here"
    end
    if pick.kind == "line" then
        return "insert " .. slot.name
    end
    return "new " .. slot.name
end

-- What a press would grab, drawn highlighted: the post with a bigger handle, the gate in white, the line thicker, the
-- ground point marked; with `label` beside it. `camera` {pos} sizes the ground marker.
function M.hover_items(pick, course, label, camera, items)
    local entry = pick.position and course[pick.position]
    local anchor
    if pick.kind == "post" then
        local geometry = entry.geometry
        local base = geometry[pick.side]
        cylinder(items, geometry[pick.side .. "_bottom"], geometry[pick.side .. "_top"], HOVER_POST_RADIUS,
            COLORS.hover)
        cylinder(items, {x = base.x, y = base.y, z = base.z - 0.05}, {x = base.x, y = base.y, z = base.z + 0.3},
            HOVER_HANDLE_RADIUS, COLORS.hover)
        anchor = geometry[pick.side .. "_top"]
    elseif pick.kind == "gate" then
        local geometry = entry.geometry
        cylinder(items, geometry.left_bottom, geometry.left_top, HOVER_POST_RADIUS, COLORS.hover)
        cylinder(items, geometry.right_bottom, geometry.right_top, HOVER_POST_RADIUS, COLORS.hover)
        cylinder(items, geometry.left_top, geometry.right_top, HOVER_BAR_RADIUS, COLORS.hover)
        anchor = geometry.label
    elseif pick.kind == "line" then
        local a, b = course[pick.from].geometry.center, course[pick.to].geometry.center
        cylinder(items, {x = a.x, y = a.y, z = a.z + HOVER_LINE_LIFT}, {x = b.x, y = b.y, z = b.z + HOVER_LINE_LIFT},
            HOVER_LINE_RADIUS, COLORS.hover)
        ground_marker(items, pick.point, camera and length(sub(pick.point, camera.pos)) or 0, COLORS.marker)
        anchor = pick.point
    elseif pick.kind == "ground" then
        ground_marker(items, pick.point, camera and length(sub(pick.point, camera.pos)) or 0, COLORS.marker)
        anchor = pick.point
    end
    if anchor and label then
        text(items, {x = anchor.x, y = anchor.y, z = anchor.z + 1.0}, label)
    end
end

-- The crosshair: a cross on the screen centre, drawn CROSS_DISTANCE ahead of the camera {pos, dir} along its own
-- right and up, and a marker where the centre ray lands (`point`, nil for the sky).
function M.crosshair_items(camera, point, items)
    local forward = camera.dir
    local right = normalized({x = forward.y, y = -forward.x, z = 0}) or {x = 1, y = 0, z = 0}
    local up = cross(right, forward)
    local center = add(camera.pos, scale(forward, CROSS_DISTANCE))
    cylinder(items, sub(center, scale(right, CROSS_ARM)), add(center, scale(right, CROSS_ARM)), CROSS_RADIUS,
        COLORS.cross)
    cylinder(items, sub(center, scale(up, CROSS_ARM)), add(center, scale(up, CROSS_ARM)), CROSS_RADIUS, COLORS.cross)
    if point then
        ground_marker(items, point, length(sub(point, camera.pos)), COLORS.cross)
    end
end

-- The live line beside a gate under a hold or a drag: its name, width and heading.
function M.gesture_label(entry, items)
    local pose = entry.pose
    text(items, {x = entry.geometry.label.x, y = entry.geometry.label.y, z = entry.geometry.label.z + 1.0},
        string.format("%s: %.1f m wide, heading %.0f", entry.label, pose.w, pose.h), COLORS.marker)
end

return M
