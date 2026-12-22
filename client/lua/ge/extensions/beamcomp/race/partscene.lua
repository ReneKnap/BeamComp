-- BeamComp -- a custom track's parts in the engine (ADR-0069 amendment 2026-12-22): what a shape measures, the real
-- objects the track editor shows, and the ground under them.
--
-- Lives at lua/ge/extensions/beamcomp/race/partscene.lua inside the client mod zip. Target: client GE (LuaJIT 5.1).
-- race/trackparts.lua turns a track's parts into pieces, this module puts them into the world. The editor's objects
-- exist only on the editing client and stand in one group of their own, so M.clear finds them by name whatever this
-- module still remembers. The race and the grid editor do not use them: they spawn M.prefab_file through race/props.lua.
--
-- Collision: a static object made at runtime is solid only after be:reloadCollision, and the old hull stays where it
-- was until the next one. So an object that moves has no collision, and M.settle makes everything solid with one
-- rebuild when a gesture ends (the engine's own spline tools do the same, editor/toolUtilities/splineLock.lua).
--
-- Every engine call is probed (ADR-0017): a missing one is logged once, and the editor goes on without its parts.

local M = {}

local trackparts = require("beamcomp/race/trackparts")
local placement = require("beamcomp/race/placement")

local LOG_TAG = "beamcomp.parts"
local GROUP_NAME = "beamcomp_track_parts"
local PREFAB_FILE = "/temp/beamcomp_track_parts.prefab.json"

local NO_COLLISION = "None"
-- A .dae larger than this is not searched for a collision mesh, it is taken to have one (bytes).
local MAX_SCANNED_FILE = 32 * 1024 * 1024
-- How far around a piece's box a ray hit still counts as that piece, in metres.
local HULL_MARGIN = 0.1
-- A piece whose bottom is closer than this to the terrain stands on it, and so does a hit, in metres.
local TERRAIN_TOLERANCE = 0.15
-- How many of the editor's own pieces one ray looks behind.
local MAX_PASSES = 64
local PASS_STEP = 0.02
local MAX_DROP = 200.0

local scene = {
    standing = {},  -- item -> {objects, pieces}; items are never changed in place (race/trackparts.lua)
    hulls = {},     -- the pieces that were solid at the last collision rebuild
    unsettled = false,
}
local measured = {}   -- file -> shape entry, or false when it could not be measured
local reported = {}   -- the engine calls already logged as missing or failing

local function report_once(what, why)
    if not reported[what] then
        reported[what] = true
        log("W", LOG_TAG, what .. " failed: " .. tostring(why))
    end
end

-- Call an engine function, true plus its answer, or false after one log line per `what`.
local function try(what, fn)
    local ok, answer = pcall(fn)
    if not ok then
        report_once(what, answer)
        return false
    end
    return true, answer
end

-- ===== shapes ===================================================================================================

local function file_exists(file)
    local ok, exists = try("FS:fileExists", function() return FS:fileExists(file) end)
    return ok and exists == true
end

-- Whether this client has the shape, in either of its two file forms.
function M.has_shape(file)
    local stem = trackparts.stem(file)
    return file_exists(file) or file_exists(stem .. ".dae") or file_exists(stem .. ".cdae")
end

-- Whether a .dae names a collision mesh: a node like "Colmesh-1". True when it cannot be read, the usual case.
local function has_collision_mesh(file)
    local source = file:lower():find("%.dae$") and file or trackparts.stem(file) .. ".dae"
    if not file_exists(source) then
        return true
    end
    local sized, size = try("FS:fileSize", function() return FS:fileSize(source) end)
    if sized and type(size) == "number" and size > MAX_SCANNED_FILE then
        return true
    end
    local ok, content = try("readFile", function() return readFile(source) end)
    if not ok or type(content) ~= "string" then
        return true
    end
    for _, pattern in ipairs({'[nN]ame="([^"]-%-%d+)"', '[iI]d="([^"]-%-%d+)"'}) do
        for name in content:gmatch(pattern) do
            if name:lower():find("col", 1, true) then
                return true
            end
        end
    end
    return false
end

-- The shape's box in its own axes, {min x, y, z, max x, y, z} in metres, read from an object that is deleted again
-- (registering it loads the shape), or nil.
local function read_box(file)
    local object
    local ok, box = try("measuring a shape", function()
        object = createObject("TSStatic")
        object.canSave = false
        object:setField("shapeName", 0, file)
        object:setField("collisionType", 0, NO_COLLISION)
        object:registerObject("")
        local bounds = object:getObjBox()
        local extents, center = bounds:getExtents(), bounds:getCenter()
        return {
            center.x - extents.x / 2, center.y - extents.y / 2, center.z - extents.z / 2,
            center.x + extents.x / 2, center.y + extents.y / 2, center.z + extents.z / 2,
        }
    end)
    if object then
        pcall(function() object:delete() end)
    end
    return ok and box or nil
end

-- The shape entry of a file (race/trackparts.lua), measured once, or nil when its size cannot be read.
function M.measure(file)
    if measured[file] == nil then
        local box = M.has_shape(file) and read_box(file) or nil
        measured[file] = box and trackparts.new_shape(file, box, has_collision_mesh(file)) or false
        local shape = measured[file]
        if shape then
            local _, side = trackparts.long_side(shape)
            log("I", LOG_TAG, string.format("measured '%s': %.2f m long, %s", file, side / 100,
                shape.v and "no collision mesh of its own, its visible mesh is used" or "own collision mesh"))
        else
            log("W", LOG_TAG, "'" .. file .. "' could not be measured")
        end
    end
    return measured[file] or nil
end

-- ===== the editor's objects =====================================================================================

local function group()
    local found = scenetree.findObject(GROUP_NAME)
    if found then
        return found
    end
    local made = createObject("SimGroup")
    made:registerObject(GROUP_NAME)
    made.canSave = false
    if scenetree.MissionGroup then
        scenetree.MissionGroup:addObject(made.obj)
    end
    return made
end

local function create_object(file)
    local object = createObject("TSStatic")
    object:setField("shapeName", 0, file)
    object:setField("collisionType", 0, NO_COLLISION)
    object:registerObject("")
    object.canSave = false
    group():addObject(object.obj)
    return object
end

local function pose_object(object, piece)
    local rotation = quatFromDir(vec3(piece.y.x, piece.y.y, piece.y.z), vec3(piece.z.x, piece.z.y, piece.z.z))
    object:setPosRot(piece.pos.x, piece.pos.y, piece.pos.z, rotation.x, rotation.y, rotation.z, rotation.w)
end

-- Take the objects of an item that is gone back into `spare`, by file, for the items that are new.
local function release(entry, spare)
    for i, object in ipairs(entry.objects) do
        local file = entry.pieces[i].file
        spare[file] = spare[file] or {}
        table.insert(spare[file], object)
    end
end

local function place_item(pieces, spare)
    local entry = {objects = {}, pieces = {}, solid = false}
    for _, piece in ipairs(pieces) do
        local list = spare[piece.file]
        local object = list and table.remove(list)
        if object then
            object:setField("collisionType", 0, NO_COLLISION)
        elseif M.has_shape(piece.file) then
            object = create_object(piece.file)
        end
        if object then
            pose_object(object, piece)
            entry.objects[#entry.objects + 1] = object
            entry.pieces[#entry.pieces + 1] = piece
        end
    end
    return entry
end

-- Show exactly the pieces of `parts` ({shapes, items}). Only what changed since the last call is touched, and it has no
-- collision until M.settle.
function M.sync(parts)
    local present, spare, fresh = {}, {}, {}
    for _, item in ipairs(parts.items) do
        present[item] = true
        if not scene.standing[item] and trackparts.is_known(item) then
            fresh[#fresh + 1] = item
        end
    end
    local gone = {}
    for item in pairs(scene.standing) do
        if not present[item] then
            gone[#gone + 1] = item
        end
    end
    if #fresh == 0 and #gone == 0 then
        return
    end
    scene.unsettled = true
    try("showing the parts", function()
        for _, item in ipairs(gone) do
            release(scene.standing[item], spare)
            scene.standing[item] = nil
        end
        for _, item in ipairs(fresh) do
            local pieces = trackparts.pieces(item, parts.shapes[item.i]) or {}
            scene.standing[item] = place_item(pieces, spare)
        end
        for _, list in pairs(spare) do
            for _, object in ipairs(list) do
                object:delete()
            end
        end
    end)
end

local function rebuild_collision()
    try("be:reloadCollision", function() be:reloadCollision(false, true) end)
end

-- Make everything that is shown solid, with one collision rebuild, or do nothing when nothing changed since.
function M.settle()
    if not scene.unsettled then
        return
    end
    scene.unsettled = false
    scene.hulls = {}
    try("making the parts solid", function()
        for _, entry in pairs(scene.standing) do
            for i, object in ipairs(entry.objects) do
                if not entry.solid then
                    object:setField("collisionType", 0, trackparts.collision_type(entry.pieces[i]))
                end
                scene.hulls[#scene.hulls + 1] = entry.pieces[i]
            end
            entry.solid = true
        end
    end)
    rebuild_collision()
    log("I", LOG_TAG, string.format("%d piece(s) shown and solid", #scene.hulls))
end

-- Delete every object the editor shows, those of an earlier Lua state included. Returns how many there were.
function M.clear()
    local count = 0
    for _, entry in pairs(scene.standing) do
        count = count + #entry.objects
    end
    scene.standing, scene.hulls, scene.unsettled = {}, {}, false
    local removed = false
    try("removing the parts", function()
        local left = scenetree.findObject(GROUP_NAME)
        if left then
            left:deleteAllObjects()
            left:delete()
            removed = true
        end
    end)
    if removed then
        rebuild_collision()
        log("I", LOG_TAG, string.format("%d piece(s) removed", count))
    end
    return count
end

local function describe_missing(missing)
    local clauses, count = {}, 0
    for file, pieces in pairs(missing) do
        clauses[#clauses + 1] = string.format("%s (%d)", file, pieces)
        count = count + pieces
    end
    table.sort(clauses)
    return string.format("%d piece(s) left out, this game does not have their shape: %s", count, table.concat(clauses, ", "))
end

-- How many pieces of `parts` this client cannot show because it does not have their shape; the log names the shapes.
function M.count_missing(parts)
    local missing, count = {}, 0
    for _, item in ipairs(parts.items) do
        local shape = trackparts.is_known(item) and parts.shapes[item.i]
        if type(shape) == "table" and type(shape.f) == "string" and not M.has_shape(shape.f) then
            local pieces = trackparts.piece_count(item)
            missing[shape.f] = (missing[shape.f] or 0) + pieces
            count = count + pieces
        end
    end
    if count > 0 then
        log("W", LOG_TAG, describe_missing(missing))
    end
    return count
end

-- ===== the generated prefab =====================================================================================

-- Write a race's parts as a prefab race/props.lua can spawn. Returns the file, or nil when there is nothing to spawn,
-- plus how many pieces were left out because this client does not have their shape.
function M.prefab_file(record)
    local parts = trackparts.read(record)
    if #parts.items == 0 then
        return nil, 0
    end
    local pieces, skipped = trackparts.expand(parts)
    local left_out = trackparts.describe_skipped(skipped)
    if left_out then
        log("W", LOG_TAG, "parts left out: " .. left_out)
    end
    local has, missing, present = {}, {}, {}
    for _, piece in ipairs(pieces) do
        if has[piece.file] == nil then
            has[piece.file] = M.has_shape(piece.file)
        end
        if has[piece.file] then
            present[#present + 1] = piece
        else
            missing[piece.file] = (missing[piece.file] or 0) + 1
        end
    end
    if #present < #pieces then
        log("W", LOG_TAG, describe_missing(missing))
    end
    if #present == 0 then
        return nil, #pieces
    end
    local ok, written = try("writing the parts prefab", function()
        return writeFile(PREFAB_FILE, trackparts.prefab_text(present))
    end)
    if not ok or not written then
        log("W", LOG_TAG, "the parts prefab could not be written, the track comes without its parts")
        return nil, #pieces - #present
    end
    log("I", LOG_TAG, string.format("%d piece(s) from %d part(s) written for the track", #present, #parts.items))
    return PREFAB_FILE, #pieces - #present
end

-- ===== the ground without the editor's own pieces ===============================================================

local function dot(a, b)
    return a.x * b.x + a.y * b.y + a.z * b.z
end

local function along(point, dir, distance)
    return {x = point.x + dir.x * distance, y = point.y + dir.y * distance, z = point.z + dir.z * distance}
end

local function terrain_z(x, y)
    if type(core_terrain) ~= "table" or type(core_terrain.getTerrainHeight) ~= "function" then
        return nil
    end
    local ok, height = pcall(core_terrain.getTerrainHeight, vec3(x, y, 0))
    return ok and type(height) == "number" and height or nil
end

local function near_terrain(point)
    local height = terrain_z(point.x, point.y)
    return height ~= nil and math.abs(height - point.z) <= TERRAIN_TOLERANCE, height
end

-- A point relative to a piece's own axes and origin, in metres.
local function to_local(piece, point)
    local offset = {x = point.x - piece.pos.x, y = point.y - piece.pos.y, z = point.z - piece.pos.z}
    return dot(offset, piece.x), dot(offset, piece.y), dot(offset, piece.z)
end

local function inside(piece, point)
    local box = piece.box
    local x, y, z = to_local(piece, point)
    return x >= box[1] / 100 - HULL_MARGIN and x <= box[4] / 100 + HULL_MARGIN
        and y >= box[2] / 100 - HULL_MARGIN and y <= box[5] / 100 + HULL_MARGIN
        and z >= box[3] / 100 - HULL_MARGIN and z <= box[6] / 100 + HULL_MARGIN
end

local function hull_at(point)
    for _, piece in ipairs(scene.hulls) do
        if inside(piece, point) then
            return piece
        end
    end
    return nil
end

-- How far along the ray a point inside the piece's box leaves it.
local function exit_distance(piece, point, dir)
    local box = piece.box
    local place = {to_local(piece, point)}
    local direction = {dot(dir, piece.x), dot(dir, piece.y), dot(dir, piece.z)}
    local nearest = math.huge
    for axis = 1, 3 do
        local step = direction[axis]
        if math.abs(step) > 1e-9 then
            local wall = step > 0 and box[axis + 3] / 100 + HULL_MARGIN or box[axis] / 100 - HULL_MARGIN
            nearest = math.min(nearest, (wall - place[axis]) / step)
        end
    end
    return math.max(0, nearest)
end

-- Where a ray inside a standing piece meets the ground that piece stands on, within `reach`, or nil. The plane it was put
-- on is that ground, and on the terrain the terrain's own height is the better answer.
local function ground_inside(piece, point, dir, reach)
    if piece.lift > TERRAIN_TOLERANCE then
        return nil
    end
    local base = {x = piece.base.x, y = piece.base.y, z = piece.base.z - piece.lift}
    local fall = dot(dir, piece.up)
    if fall > -1e-6 then
        return nil
    end
    local distance = dot({x = base.x - point.x, y = base.y - point.y, z = base.z - point.z}, piece.up) / fall
    if distance > reach then
        return nil
    end
    local ground = along(point, dir, math.max(0, distance))
    if near_terrain(base) then
        ground.z = terrain_z(ground.x, ground.y) or ground.z
    end
    return ground
end

-- Where `ray` {pos, dir} first meets the static world within `reach` metres. The editor's own pieces do not count: the
-- ray goes on behind them, and a ray that ends in the ground under one gets that ground. Returns the point, or nil.
function M.cast(ray, reach)
    if type(castRayStatic) ~= "function" or type(vec3) ~= "function" then
        return nil, "this game version has no castRayStatic"
    end
    local from, left = ray.pos, reach
    local dir = vec3(ray.dir.x, ray.dir.y, ray.dir.z)
    for _ = 1, MAX_PASSES do
        local ok, distance = pcall(castRayStatic, vec3(from.x, from.y, from.z), dir, left)
        if not ok or type(distance) ~= "number" or distance < 0 or distance >= left then
            return nil, string.format("nothing within %.0f m", reach)
        end
        local hit = along(from, ray.dir, distance)
        local piece = #scene.hulls > 0 and hull_at(hit) or nil
        if not piece or near_terrain(hit) then
            return hit
        end
        local exit = exit_distance(piece, hit, ray.dir) + PASS_STEP
        local ground = ground_inside(piece, hit, ray.dir, exit)
        if ground then
            return ground
        end
        from = along(hit, ray.dir, exit)
        left = left - distance - exit
        if left <= 0 then
            break
        end
    end
    return nil, "only parts of this track there"
end

-- The piece of the editor `point` lies in and its object, leaving out the pieces in `hidden`.
local function standing_at(point, hidden)
    for _, entry in pairs(scene.standing) do
        for i, piece in ipairs(entry.pieces) do
            if not hidden[piece] and inside(piece, point) then
                return piece, entry.objects[i]
            end
        end
    end
    return nil
end

-- The surface height below `start` as if the editor's pieces were not there: true plus the height or nil for none, or
-- false when the engine cannot say. This is the slower ray of the engine's own editor. Unlike castRayStatic it obeys
-- disableCollision at once, so a piece can stand aside for one look (editor/api/gizmo.lua does the same).
local function look_behind_pieces(start)
    local hidden, aside = {}, {}
    local ok, height = try("looking behind the parts", function()
        local from, to = vec3(start.x, start.y, start.z), vec3(start.x, start.y, start.z - MAX_DROP)
        for _ = 1, MAX_PASSES do
            local hit = Engine.castRay(from, to, true, false)
            local piece, object
            if hit then
                piece, object = standing_at(hit.pt, hidden)
            end
            if not piece then
                return hit and hit.pt.z or nil
            end
            object:disableCollision()
            hidden[piece] = true
            aside[#aside + 1] = object
        end
        return nil
    end)
    for _, object in ipairs(aside) do
        try("enableCollision", function() object:enableCollision() end)
    end
    return ok, height
end

-- The height of the surface met from `window` metres above `hint_z` downwards, or nil where there is none: no terrain
-- height stands in for a miss, so a point beyond the edge of a bridge is not taken for ground. The editor's own pieces do
-- not count. Under one of them the ground is looked at itself: the bottom of its box would only repeat how it stands now.
function M.surface_z(x, y, hint_z, window)
    if type(castRayStatic) ~= "function" or type(vec3) ~= "function" then
        return nil
    end
    local start = {x = x, y = y, z = hint_z + window}
    local ok, distance = pcall(castRayStatic, vec3(x, y, start.z), vec3(0, 0, -1), MAX_DROP)
    if not ok or type(distance) ~= "number" or distance < 0 or distance >= MAX_DROP then
        return nil
    end
    local z = start.z - distance
    if not hull_at({x = x, y = y, z = z}) then
        return z
    end
    local looked, height = look_behind_pieces(start)
    if looked then
        return height
    end
    local ground = M.cast({pos = start, dir = {x = 0, y = 0, z = -1}}, MAX_DROP)
    return ground and ground.z or nil
end

-- The surface height under (x, y), searched from `window` metres above `hint_z`: placement.ground_z without the
-- editor's own pieces.
function M.ground_z(x, y, hint_z, window)
    if #scene.hulls == 0 then
        return placement.ground_z(x, y, hint_z, window)
    end
    return M.surface_z(x, y, hint_z, window) or terrain_z(x, y)
end

return M
