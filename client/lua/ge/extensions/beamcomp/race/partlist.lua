-- BeamComp -- the shapes the track editor offers as parts (ADR-0069 amendment 2026-12-22).
--
-- Lives at lua/ge/extensions/beamcomp/race/partlist.lua inside the client mod zip. Target: client GE (LuaJIT 5.1).
-- Every shape of the game and of the current map, read from the game's virtual file system, so the shapes of active
-- mods are in it by themselves. One entry per shape: the game ships most of them twice, as .dae and as compiled .cdae.
-- M.build is pure; M.of searches the files once per map and keeps the answer.

local M = {}

local trackparts = require("beamcomp/race/trackparts")

local LOG_TAG = "beamcomp.parts"

M.RACE = "Race"

-- What the "Race" category starts with, in this order: the statics the game's own missions use most. Every shape in a
-- folder named race or race_event follows.
local RACE_FIRST = {
    "/art/shapes/race/s_concrete_race_barrier",
    "/art/shapes/race/s_concrete_arrow_barrier",
    "/art/shapes/garage_and_dealership/clutter/hr_plasticbarrier",
    "/art/shapes/garage_and_dealership/clutter/hr_plasticbarrier_red",
    "/art/shapes/objects/constructionbarrier_arrows",
    "/art/shapes/race/ut_race_mesh_barricade_",
    "/art/shapes/objects/s_metal_fence",
    "/art/shapes/objects/arrowboard_l",
    "/art/shapes/objects/arrowboard_r",
    "/art/shapes/race/cone",
}
local RACE_FOLDERS = {race = true, race_event = true}

-- Shapes nobody places: the game's own markers, the material editor's samples, the road meshes a map editor baked, and
-- collision or level-of-detail helpers. Matched against the lower case path without its extension.
local LEFT_OUT = {
    "^/art/shapes/interface/",
    "^/art/shapes/material_preview/",
    "/art/heroroad/",
    "colmesh",
    "_collision$",
    "_lod%d*$",
}

-- The folders a category name leaves out, longest first; what is left names it.
local FOLDER_PREFIXES = {"art/shapes/", "assets/meshes/", "art/"}

local function is_left_out(stem)
    for _, pattern in ipairs(LEFT_OUT) do
        if stem:find(pattern) then
            return true
        end
    end
    return false
end

local function is_source(file)
    return file:lower():find("%.dae$") ~= nil
end

local function readable(folder)
    local text = folder:gsub("_", " ")
    return text:sub(1, 1):upper() .. text:sub(2)
end

-- The folders of a path below its root, and whether it belongs to the map: "/levels/x/art/shapes/a/b/c.dae" -> {a, b}.
local function folders_of(stem)
    local inside_map = stem:match("^/levels/[^/]+/(.*)$")
    local rest = inside_map or stem:sub(2)
    for _, prefix in ipairs(FOLDER_PREFIXES) do
        if rest:sub(1, #prefix) == prefix then
            rest = rest:sub(#prefix + 1)
            break
        end
    end
    local folders = {}
    for folder in rest:gmatch("([^/]+)/") do
        folders[#folders + 1] = folder
    end
    return folders, inside_map ~= nil
end

local function category_of(stem)
    local folders, of_map = folders_of(stem)
    for _, folder in ipairs(folders) do
        if RACE_FOLDERS[folder] then
            return M.RACE
        end
    end
    local name = folders[1] and readable(folders[1]) or "Other"
    if folders[2] then
        name = name .. " / " .. folders[2]:gsub("_", " ")
    end
    return of_map and "Map: " .. name or name
end

-- One file per shape: its .dae where there is one, else its .cdae. `exists` (path) -> boolean finds a .dae the search
-- did not report. Returns {lower case path without extension = file}.
local function unique_shapes(files, exists)
    local shapes = {}
    for _, file in ipairs(files) do
        file = file:sub(1, 1) == "/" and file or "/" .. file
        local stem = trackparts.stem(file)
        local key = stem:lower()
        if not is_left_out(key) and (not shapes[key] or (is_source(file) and not is_source(shapes[key]))) then
            shapes[key] = file
        end
    end
    for key, file in pairs(shapes) do
        local source = trackparts.stem(file) .. ".dae"
        if not is_source(file) and exists and exists(source) then
            shapes[key] = source
        end
    end
    return shapes
end

local function by_name(a, b)
    local name_a, name_b = trackparts.shape_name(a):lower(), trackparts.shape_name(b):lower()
    if name_a ~= name_b then
        return name_a < name_b
    end
    return a < b
end

-- The categories of a list of shape files: {{name, files}, ...}, "Race" first, the others by name, and how many shapes
-- there are.
function M.build(files, exists)
    local shapes = unique_shapes(files, exists)
    local race, count = {}, 0
    for _, key in ipairs(RACE_FIRST) do
        if shapes[key] then
            race[#race + 1] = shapes[key]
            shapes[key] = nil
        end
    end
    count = #race
    local by_category = {}
    for key, file in pairs(shapes) do
        local name = category_of(key)
        by_category[name] = by_category[name] or {}
        table.insert(by_category[name], file)
        count = count + 1
    end
    local names = {}
    for name, list in pairs(by_category) do
        table.sort(list, by_name)
        if name ~= M.RACE then
            names[#names + 1] = name
        end
    end
    table.sort(names)
    for _, file in ipairs(by_category[M.RACE] or {}) do
        race[#race + 1] = file
    end
    local categories = {}
    if #race > 0 then
        categories[1] = {name = M.RACE, files = race}
    end
    for _, name in ipairs(names) do
        categories[#categories + 1] = {name = name, files = by_category[name]}
    end
    return categories, count
end

local function find_files(root)
    local ok, found = pcall(function() return FS:findFiles(root, "*.dae\t*.DAE\t*.cdae", -1, true, false) end)
    if ok and type(found) == "table" then
        return found
    end
    log("W", LOG_TAG, "the shapes under '" .. root .. "' could not be listed: " .. tostring(found))
    return {}
end

local cached = {map = nil, list = nil}

-- The shapes the editor offers on `map`: {map, categories, count}, searched once per map.
function M.of(map)
    if cached.map ~= map then
        local files = {}
        for _, root in ipairs({"/art/shapes/", "/assets/meshes/", "/levels/" .. map .. "/"}) do
            for _, file in ipairs(find_files(root)) do
                files[#files + 1] = file
            end
        end
        local categories, count = M.build(files, function(path) return FS:fileExists(path) end)
        log("I", LOG_TAG, string.format("%d shape(s) in %d categories to choose from on '%s'", count, #categories, map))
        cached = {map = map, list = {map = map, categories = categories, count = count}}
    end
    return cached.list
end

return M
