-- Headless GE environment for the relay parity check (check.py loads it into a LuaJIT 2.1 state).
--
-- Real, from the install (read-only): lua/common (luaCore, mathlib with vec3 / quat / quatFromDir, utils with the
-- game's own jsonEncode and deepcopy) and the engine's race loaders (gameplay/race/path and its modules), loaded
-- through the same absolute require names the parser uses. Real, from this repo: every BeamComp module the race
-- start reads. Stubbed, named here:
--   FS / readFile / jsonReadFile -- the install's VFS (check.py: the mission tree on disk, the level zips);
--   writeFile                    -- a table in memory (the scenery a client materializes, never read back here);
--   jsonDecode                   -- Python's json (exact numbers, like the game's C decoder, which this LuaJIT
--                                   build does not have);
--   getCurrentLevelIdentifier    -- H.level, the map the check stands on;
--   castRayStatic                -- a smooth made-up surface about 3 m under every ray, so the grid's ground
--                                   pass and slope measurement run their real code on deterministic answers;
--   scenetree / spawnPrefab      -- the legacy quickrace parse's scene (path.lua fromTrack spawns the track
--                                   prefab, reads its waypoints and spawn spheres, deletes it): the level's own
--                                   waypoints plus the waypoints and spawn spheres of every prefab spawned and not
--                                   yet deleted, read from the game's files (check.py Scene). Nothing else of a
--                                   prefab is modelled.

H = {logs = {}, level = nil, temp = {}, name_counter = 0}

package.path = GAME .. "/lua/common/?.lua;" .. REPO .. "/client/lua/ge/extensions/?.lua;" .. package.path

-- The engine requires its own modules by absolute VFS name ("/lua/ge/extensions/gameplay/race/path").
table.insert(package.loaders, 2, function(name)
    if name:sub(1, 5) ~= "/lua/" then
        return nil
    end
    local path = GAME .. name .. ".lua"
    local chunk, err = loadfile(path)
    if not chunk then
        return "\n\tno engine file " .. path .. " (" .. tostring(err) .. ")"
    end
    return chunk
end)

require("luaCore")
require("mathlib")
require("utils")

function log(level, tag, msg)
    H.logs[#H.logs + 1] = {level = level, tag = tag, msg = tostring(msg)}
end

function H.mark()
    return #H.logs
end

function H.lines_since(mark, needle)
    local out = {}
    for index = mark + 1, #H.logs do
        local entry = H.logs[index]
        if not needle or entry.msg:find(needle, 1, true) then
            out[#out + 1] = entry
        end
    end
    return out
end

-- ===== files ===================================================================================================

local function temp_key(path)
    return ("/" .. tostring(path):gsub("\\", "/"):gsub("^/+", "")):lower()
end

FS = {}
function FS:findFiles(root, pattern, depth)
    return py_find(root, pattern, depth or -1)
end
function FS:fileExists(path)
    return H.temp[temp_key(path)] ~= nil or py_exists(path)
end

function readFile(path)
    return H.temp[temp_key(path)] or py_read(path)
end

function writeFile(path, content)
    H.temp[temp_key(path)] = content
    return true
end

function jsonReadFile(path)
    local text = readFile(path)
    if not text then
        return nil
    end
    return py_decode_file(text)
end

function jsonDecode(text)
    return py_decode(text)
end

-- ===== the world ===============================================================================================

function getCurrentLevelIdentifier()
    return H.level
end

-- Downward rays hit a surface a little under 3 m below their start, varying smoothly with x and y; everything
-- else hits nothing.
function castRayStatic(origin, dir, max_dist)
    if dir.z > -0.5 then
        return max_dist
    end
    return 2.8 + 0.25 * math.sin(origin.x * 0.05) + 0.15 * math.cos(origin.y * 0.07)
end

-- A quaternion from a stored 3x3 rotation matrix (rows as written in the level file), through the same
-- axes-to-quaternion step mathlib's setFromDir ends in. Whether the game reads the rows or the columns as axes is
-- not verified: the check needs a pose of the real shape, not the exact one.
local function quat_from_rows(m)
    local r = {[0] = {[0] = m[1], m[2], m[3]}, {[0] = m[4], m[5], m[6]}, {[0] = m[7], m[8], m[9]}}
    local trace = r[0][0] + r[1][1] + r[2][2]
    local q
    if trace > 0 then
        local s = math.sqrt(trace + 1)
        local w = s * 0.5
        s = 0.5 / s
        q = quat((r[2][1] - r[1][2]) * s, (r[0][2] - r[2][0]) * s, (r[1][0] - r[0][1]) * s, w)
    else
        local i = 0
        if r[1][1] > r[0][0] then i = 1 end
        if r[2][2] > r[i][i] then i = 2 end
        local j, k = (i + 1) % 3, (i + 2) % 3
        local v = {[0] = 0, 0, 0}
        local s = math.sqrt((r[i][i] - r[j][j]) - (r[k][k] - 1))
        v[i] = s * 0.5
        s = 0.5 / s
        v[j] = (r[j][i] + r[i][j]) * s
        v[k] = (r[k][i] + r[i][k]) * s
        q = quat(v[0], v[1], v[2], (r[k][j] - r[j][k]) * s)
    end
    return q:normalized()
end

local function scene_object(item)
    return {
        getPosition = function() return vec3(item.pos[1], item.pos[2], item.pos[3]) end,
        getScale = function() return vec3(item.scale[1], item.scale[2], item.scale[3]) end,
        getRotation = function() return quat_from_rows(item.rot) end,
        getField = function(_, field) return (field == "directionalWaypoint" and item.directional) and "1" or "0" end,
    }
end

-- The prefabs spawned and not yet deleted, in spawn order: each holds the waypoints and spawn spheres it brought. A
-- name two of them carry (a track's forward and reverse prefab) resolves to the one spawned first, so a parse is
-- the same every time.
H.spawned = {}

scenetree = {
    findObject = function(name)
        for _, spawned in ipairs(H.spawned) do
            if spawned.objects[name] then
                return scene_object(spawned.objects[name])
            end
        end
        local item = py_level_object(H.level, name)
        return item and scene_object(item) or nil
    end,
}

function spawnPrefab(_, file)
    local spawned = {objects = py_prefab_objects(file)}
    H.spawned[#H.spawned + 1] = spawned
    return {
        delete = function()
            for index, entry in ipairs(H.spawned) do
                if entry == spawned then
                    table.remove(H.spawned, index)
                    return
                end
            end
        end,
    }
end

function generateObjectNameForClass(_, prefix)
    H.name_counter = H.name_counter + 1
    return tostring(prefix) .. H.name_counter
end

function getSceneWaypointRadius(object)
    local scale = object:getScale()
    return math.max(scale.x, scale.y, scale.z)
end
