-- BeamComp -- GE-side race discovery and name resolution.
--
-- Lives at lua/ge/extensions/beamcomp/race/discovery.lua inside the client mod zip.
-- Require it and call M.list() / M.resolve(name). One piece of module state: M.list remembers its scan
-- until M.invalidate is called (the level change in init.lua M.onClientEndMission).
--
-- Discovers installed races by scanning the BeamNG virtual filesystem, from two roots: the freeroam
-- mission set under /gameplay/missions/<map>/<type>/, whose race-source mission types are timeTrial
-- (source "mission", ADR-0005), aiRace (source "aiRace", ADR-0035), and rallyStage + crawl (their own
-- sources; both point-to-point stages the parser normalizes to Sprint) -- plus the Time Trial menu's
-- level quickrace tracks (/levels/<map>/quickrace/, source "quickrace", ADR-0024) and the level drag
-- strips (/levels/<map>/dragstrips/, source "strip", ADR-0067, race/dragstrip.lua). The scan is robust
-- against the missions subsystem not being initialized in a multiplayer session. Each locator carries a
-- source and format ("racePath"/"quickrace"), and a map-qualified id ("<map>/<slug>" for timeTrial,
-- "<map>/<type>/<slug>" for the other mission types, "<map>/quickrace/<slug>" for quickrace) so names
-- never collide; a drag strip is "<map>/strip/<id>". M.resolve maps a requested name (optionally
-- "map:"/"ai:"/"rally:"/"crawl:"/"menu:"/"strip:"-prefixed to pick a source) to a single locator, or reports
-- a miss / ambiguity.
--
-- A fifth source lives beside the scan: the current map's custom tracks (ADR-0069, race/customtrack.lua), as
-- the server last listed them (M.set_custom). They are not files, so the scan never finds them; M.list adds them
-- to what it found. Their id is "<map>/custom/<name>", their prefix "custom:".

local M = {}

local maps = require("beamcomp/race/maps")
local dragstrip = require("beamcomp/race/dragstrip")
local customtrack = require("beamcomp/race/customtrack")

local LOG_TAG = "beamcomp.race"

-- The deprecated race source (ADR-0026): the level quickrace ("menu:") set. Deprecated tracks are
-- hidden from /races and /race by default; an "all" opt-in or an explicit "menu:" prefix includes them.
local DEPRECATED_SOURCE = "quickrace"

local MISSIONS_ROOT = "/gameplay/missions/"
local LEVELS_ROOT = "/levels/"
local RACE_FILENAME = "race.race.json"
-- The three trailing segments before race.race.json are "<map>/<type>/<slug>" under the missions root.
-- Left unanchored so it matches whether FS:findFiles returns absolute or root-relative paths, and so
-- vendored/mod races mounted under the same convention are picked up too (ADR-0005).
local MISSION_PATTERN = "([^/]+)/([^/]+)/([^/]+)/race%.race%.json$"
-- The mission types treated as race sources, mapping each to its locator source. Other types (drift,
-- ...) are not races and are skipped. timeTrial is the original mission source (ADR-0024); aiRace is the
-- first-class third source (ADR-0035); rallyStage and crawl are point-to-point stages the parser
-- normalizes to Sprint (feature: parse-rally-and-crawl-stages). Each non-timeTrial type keeps its own
-- source string so ids and prefixes stay distinct.
local MISSION_SOURCES = {
    timeTrial = "mission",
    aiRace = "aiRace",
    rallyStage = "rallyStage",
    crawl = "crawl",
}
-- The map is the segment before /quickrace/, the file the one after (flat folder):
-- ".../<map>/quickrace/<file>". Unanchored for the same reason as the time-trial pattern (ADR-0024).
local QUICKRACE_PATTERN = "([^/]+)/quickrace/([^/]+)$"

-- Build a locator from a missions race.race.json VFS path, or nil if its mission type is not a race
-- source (MISSION_SOURCES). format = "racePath" (path:onDeserialized loadable) for every race-source
-- mission type. timeTrial keeps the legacy id "<map>/<slug>" (ADR-0023 grid defaults are keyed on it);
-- every other type is type-qualified "<map>/<type>/<slug>" (aiRace ADR-0035, rallyStage, crawl) so the
-- namespaces never collide.
local function locator_from_race_file(race_file)
    local map, mission_type, slug = race_file:match(MISSION_PATTERN)
    local source = map and MISSION_SOURCES[mission_type]
    if not source then
        return nil
    end
    local id = (source == "mission") and (map .. "/" .. slug)
        or (map .. "/" .. mission_type .. "/" .. slug)
    return {
        id = id,
        displayName = slug,
        map = map,
        source = source,
        format = "racePath",
        folder = race_file:match("^(.*/)[^/]*$"),
        raceFile = race_file,
    }
end

-- Build a locator from a level quickrace file VFS path, or nil if it is not a track definition
-- (ADR-0024). source = "quickrace" (the Time Trial menu set). A "<name>.race.json" is the new path
-- format (loaded like a mission); a plain "<name>.json" is the legacy quickrace format (loaded via
-- race/quickrace). Prefab files that also end in .json (e.g. "arrowFlags.prefab.json") are skipped.
local function locator_from_quickrace_file(race_file)
    local map, filename = race_file:match(QUICKRACE_PATTERN)
    if not map or filename:find("%.prefab%.json$") then
        return nil
    end

    local track_name, format
    local race_slug = filename:match("^(.+)%.race%.json$")
    if race_slug then
        track_name, format = race_slug, "racePath"
    else
        track_name = filename:match("^(.+)%.json$")
        format = "quickrace"
    end
    if not track_name then
        return nil
    end

    return {
        id = map .. "/quickrace/" .. track_name,
        displayName = track_name,
        map = map,
        source = "quickrace",
        format = format,
        folder = race_file:match("^(.*/)[^/]*$"),
        trackName = track_name,
        raceFile = race_file,
    }
end

-- The level folder names that hold content (each may carry a /quickrace/ set). Mirrors
-- quickRaceLoader.getLevelList: scan one level deep for info.json.
local function level_names()
    local names = {}
    local seen = {}
    for _, info_file in ipairs(FS:findFiles(LEVELS_ROOT, "info.json", 1, true, false)) do
        local map = info_file:match("levels/([^/]+)/")
        if map and not seen[map] then
            seen[map] = true
            names[#names + 1] = map
        end
    end
    return names
end

-- Walk the VFS for every installed race across all sources, as locators, sorted by id: the freeroam
-- mission set (timeTrial + aiRace + rallyStage + crawl, ADR-0024/0035), the level quickrace set (the
-- Time Trial menu, ADR-0024) and the level drag strips (ADR-0067). One mission-tree walk plus two folder
-- walks per level, and it is why M.list caches.
local function scan()
    local locators = {}

    for _, race_file in ipairs(FS:findFiles(MISSIONS_ROOT, RACE_FILENAME, -1, false, true)) do
        local locator = locator_from_race_file(race_file)
        if locator then
            locators[#locators + 1] = locator
        end
    end

    for _, map in ipairs(level_names()) do
        local quickrace_dir = LEVELS_ROOT .. map .. "/quickrace/"
        for _, race_file in ipairs(FS:findFiles(quickrace_dir, "*.json", -1, true, false)) do
            local locator = locator_from_quickrace_file(race_file)
            if locator then
                locators[#locators + 1] = locator
            end
        end
        for _, locator in ipairs(dragstrip.locators(map)) do
            locators[#locators + 1] = locator
        end
    end

    table.sort(locators, function(a, b) return a.id < b.id end)
    log("I", LOG_TAG, "discovered " .. #locators .. " race(s)")
    return locators
end

-- The last scan's locators, until M.invalidate drops them. Module state, so EVERY reader of M.list gets
-- the saving and not just the path that asked for it -- there are three (the race-setup panel's and the
-- grid editor's option lists through racelist.options, the /races chat list through racelist.build, and
-- every name resolve through M.resolve).
--
-- It was worth having before and became worth fixing when the results screen grew a button that reopens
-- the setup panel: opening that panel calls racelist.options THREE times (the setupOpen push, the app's
-- own link-time pull, and the stored-form restore), and each one walked the whole tree.
--
-- NOT keyed on anything. M.list answers "every race installed", the same answer on every map -- the map
-- filter and the deprecated filter both run on the result -- so keying it per map would re-scan on each
-- map change for an identical list, and keying it per include-deprecated flag would re-scan for a filter
-- that never touches disk.
local cache = nil

-- The custom tracks of one map as the server last listed them (ADR-0069): {map, locators, signature}, or nil
-- while no list has arrived. Replaced whole by every list (M.set_custom), dropped with the scan on a level change.
local custom = nil

-- Every installed race, as locators sorted by id. Scans the VFS on the first read after a level change
-- and hands out the remembered list after that. The current map's custom tracks follow the scanned races.
--
-- The returned ARRAY is fresh per call, exactly as it was before the cache existed, so a caller that
-- sorts or appends to what it gets cannot poison the next reader. The locator TABLES inside it are
-- shared: no reader writes a field of one (checked across every caller of M.list and M.resolve,
-- 2026-09-26), and copying 257 of them per call to defend against a caller that does not exist would
-- cost more than the scan this cache removes.
--
-- An EMPTY result is not remembered. "No races found" is either true -- in which case the re-scan is two
-- findFiles calls that find nothing -- or a VFS that was not ready, and pinning that answer for the rest
-- of the level would leave every list in the mod empty with no way back.
function M.list()
    if not cache or #cache == 0 then
        cache = scan()
    end
    local out = {}
    for index = 1, #cache do
        out[index] = cache[index]
    end
    for _, locator in ipairs(custom and custom.locators or {}) do
        out[#out + 1] = locator
    end
    return out
end

-- Forget the scanned list, so the next M.list walks the tree again. Called on a level change
-- (init.lua M.onClientEndMission), which is the one moment the installed set can plausibly differ from
-- what we remember -- a mod mounted while the player was on the previous map. The custom tracks go too: they
-- belong to the map that is being left.
--
-- A GE Lua reload needs no call: it rebuilds this module's state along with everything else (ADR-0052).
-- Silent when there is nothing cached, so the common case adds no line to a log that goes blind after
-- 15k of them (memory beamng-client-log-blind-after-15k-lines).
function M.invalidate()
    custom = nil
    if cache then
        cache = nil
        log("I", LOG_TAG, "race list forgotten; the next read rescans")
    end
end

-- Take the server's list of `map`'s custom tracks (ADR-0069) as the custom source, replacing the last one.
-- Returns the locators and whether anything a list shows changed (a name, a revision, its facts), so the caller
-- refreshes the open panels only then.
function M.set_custom(map, entries)
    local locators, keys = {}, {}
    for _, entry in ipairs(type(entries) == "table" and entries or {}) do
        local locator = customtrack.locator(map, entry)
        if locator then
            locators[#locators + 1] = locator
        end
    end
    -- In id order like the scanned races, whatever order a list arrives in.
    table.sort(locators, function(a, b) return a.id < b.id end)
    for _, locator in ipairs(locators) do
        local facts = locator.custom
        keys[#keys + 1] = table.concat({locator.id, tostring(locator.rev), facts.kind, tostring(facts.laps),
            tostring(facts.cp), tostring(facts.length), tostring(facts.hasLine), facts.aiRoute}, "|")
    end
    local signature = map .. "\n" .. table.concat(keys, "\n")
    local changed = not custom or custom.signature ~= signature
    custom = {map = map, locators = locators, signature = signature}
    return locators, changed
end

-- Whether the server's list of `map`'s custom tracks has arrived.
function M.custom_known(map)
    return custom ~= nil and map ~= nil and custom.map == map
end

-- Whether a locator belongs to the deprecated source (ADR-0026): the level quickrace ("menu:") set.
function M.is_deprecated(locator)
    return locator.source == DEPRECATED_SOURCE
end

-- Collapse a list of matched locators into a resolve result: the single race if exactly one
-- matched, else the {code = "ambiguous", candidates = {ids}} reason table. Shared by the slug
-- and substring tiers so both report ambiguity identically.
local function single_or_ambiguous(name, matches)
    if #matches == 1 then
        log("I", LOG_TAG, "resolved '" .. name .. "' to " .. matches[1].id)
        return matches[1]
    end

    local ids = {}
    for _, race in ipairs(matches) do
        ids[#ids + 1] = race.id
    end
    log("W", LOG_TAG, "ambiguous race name '" .. name .. "': " .. table.concat(ids, ", "))
    return nil, {code = "ambiguous", candidates = ids}
end

-- An optional source prefix on a /race name (ADR-0024/0035): "map:" restricts the match to the freeroam
-- timeTrial set, "ai:" to the aiRace set, "rally:" to the rallyStage set, "crawl:" to the crawl set,
-- "menu:" to the level quickrace set, "strip:" to the drag strips (ADR-0067), "custom:" to the custom tracks
-- (ADR-0069) -- so same-named variants across the sources can be picked deterministically. Returns the source
-- ("mission"/"aiRace"/"rallyStage"/"crawl"/"quickrace"/"strip"/"custom") or nil,
-- plus the name with the prefix stripped. Case-insensitive on the prefix. The prefixes only match with
-- their trailing colon, so a slug like "crawl_long" is a plain name, not a "crawl:" pick.
local function split_source_prefix(name)
    local rest = name:match("^[Mm][Aa][Pp]:(.*)$")
    if rest then
        return "mission", rest
    end
    rest = name:match("^[Aa][Ii]:(.*)$")
    if rest then
        return "aiRace", rest
    end
    rest = name:match("^[Rr][Aa][Ll][Ll][Yy]:(.*)$")
    if rest then
        return "rallyStage", rest
    end
    rest = name:match("^[Cc][Rr][Aa][Ww][Ll]:(.*)$")
    if rest then
        return "crawl", rest
    end
    rest = name:match("^[Mm][Ee][Nn][Uu]:(.*)$")
    if rest then
        return "quickrace", rest
    end
    rest = name:match("^[Ss][Tt][Rr][Ii][Pp]:(.*)$")
    if rest then
        return dragstrip.SOURCE, rest
    end
    rest = name:match("^[Cc][Uu][Ss][Tt][Oo][Mm]:(.*)$")
    if rest then
        return customtrack.SOURCE, rest
    end
    return nil, name
end

-- Resolve a requested race name to a single locator. An optional "map:"/"ai:"/"rally:"/"crawl:"/"menu:"
-- prefix first restricts to that source (ADR-0024/0035). Tiers, exact-first: map-qualified id
-- ("<map>/<slug>", "<map>/<type>/<slug>", "<map>/quickrace/<slug>"), then bare slug ("<slug>"), then a
-- unique case-insensitive substring of a slug ("med" -> "004-mediumcourse") -- all case-insensitive. An
-- exact name can never be diverted to a different race by the substring tier, since the exact tiers run
-- first.
--
-- When loaded_map is given the match set is restricted to races startable on that map (a race
-- only starts on its own map anyway), which keeps the set small so shorter substrings stay
-- unambiguous; with no map context every installed race is considered. On failure returns nil
-- plus a reason table: {code = "ambiguous", candidates = {...}} or {code = "not_found"}.
--
-- Deprecated races (the quickrace "menu:" source, ADR-0026) are excluded unless include_deprecated is
-- truthy OR the name carries an explicit "menu:"/"map:" source prefix -- an explicit prefix is its own
-- opt-in, so /race menu:<name> resolves without "all".
function M.resolve(name, loaded_map, include_deprecated)
    if not name or name == "" then
        return nil, {code = "not_found"}
    end

    local source, bare = split_source_prefix(name)
    if bare == "" then
        return nil, {code = "not_found"}
    end
    local wanted = bare:lower()
    local candidates = M.list()

    if loaded_map then
        local on_map = {}
        for _, race in ipairs(candidates) do
            if race.map and maps.matches(loaded_map, race.map) then
                on_map[#on_map + 1] = race
            end
        end
        candidates = on_map
    end

    if source then
        local in_source = {}
        for _, race in ipairs(candidates) do
            if race.source == source then
                in_source[#in_source + 1] = race
            end
        end
        candidates = in_source
    elseif not include_deprecated then
        -- No explicit source prefix and no "all": drop the deprecated source from the match set.
        local kept = {}
        for _, race in ipairs(candidates) do
            if not M.is_deprecated(race) then
                kept[#kept + 1] = race
            end
        end
        candidates = kept
    end

    for _, race in ipairs(candidates) do
        if race.id:lower() == wanted then
            log("I", LOG_TAG, "resolved '" .. name .. "' to " .. race.id)
            return race
        end
    end

    local exact = {}
    for _, race in ipairs(candidates) do
        if race.displayName:lower() == wanted then
            exact[#exact + 1] = race
        end
    end
    if #exact > 0 then
        return single_or_ambiguous(name, exact)
    end

    -- Substring fallback (match against the slug only, not the map-qualified id, so a stray
    -- map-name fragment can't pull in an off-map race). Plain find -- the input is literal text. A custom track
    -- (ADR-0069) takes part only behind its "custom:" prefix: the shortnames /races shows for the game's races are
    -- unique among the game's races, and an admin's track name must not make one of them ambiguous.
    local partial = {}
    for _, race in ipairs(candidates) do
        if (source or race.source ~= customtrack.SOURCE) and race.displayName:lower():find(wanted, 1, true) then
            partial[#partial + 1] = race
        end
    end
    if #partial > 0 then
        return single_or_ambiguous(name, partial)
    end

    log("W", LOG_TAG, "no race matches '" .. name .. "'")
    return nil, {code = "not_found"}
end

-- Shortname candidates for a slug, shortest first: prefixes of each alphanumeric token, so the
-- forms stay readable ("004", "med") rather than arbitrary fragments. "004-mediumcourse" yields
-- "0","00","004","m","me","med",... -- then sorted by length, ties keeping token order so the
-- leading number is preferred at equal length.
local function shortname_candidates(slug)
    local candidates = {}
    local order = 0
    for token in slug:lower():gmatch("[%w]+") do
        order = order + 1
        for len = 1, #token do
            candidates[#candidates + 1] = {text = token:sub(1, len), order = order, len = len}
        end
    end
    table.sort(candidates, function(a, b)
        if a.len ~= b.len then
            return a.len < b.len
        end
        return a.order < b.order
    end)
    return candidates
end

-- The shortest readable shortname for each locator that still resolves uniquely to it: the
-- shortest token-prefix candidate contained in exactly one slug across the whole set (that one
-- slug is necessarily its own, so M.resolve(shortname) lands here). Falls back to the full slug
-- when nothing shorter is unique. Returns a map id -> shortname. Uniqueness is checked against
-- the full given set, so a displayed shortname always resolves to what it labels.
function M.shortnames(locators)
    local slugs = {}
    for _, race in ipairs(locators) do
        slugs[#slugs + 1] = race.displayName:lower()
    end

    local function unique_to_one(candidate)
        local hits = 0
        for _, slug in ipairs(slugs) do
            if slug:find(candidate, 1, true) then
                hits = hits + 1
                if hits > 1 then
                    return false
                end
            end
        end
        return hits == 1
    end

    local result = {}
    for _, race in ipairs(locators) do
        local short = race.displayName
        for _, candidate in ipairs(shortname_candidates(race.displayName)) do
            if unique_to_one(candidate.text) then
                short = candidate.text
                break
            end
        end
        result[race.id] = short
    end
    return result
end

return M
