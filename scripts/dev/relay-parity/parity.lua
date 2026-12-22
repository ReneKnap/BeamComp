-- The relay parity check, Lua side (check.py loads env.lua, then this, then calls P.run).
--
-- For every race: the issuer parses it and builds its verdict (race/start.lua M.validate), the relayed definition
-- goes through the game's jsonEncode and an exact JSON decode, and M.prepare runs twice per case of the matrix:
-- once on a client that has the race (local parse) and once on a client that does not (discovery finds nothing,
-- the relay is all it has). The parsed model against the relayed one, and the two race states against each other,
-- are compared field by field, recursively. A difference is a failure unless its field is named below with the
-- reason it differs and the rule it is held to instead -- which is what makes the rule hold for a field added later.

P = {}

-- A number that went over the wire carries 14 significant digits (BeamNG's jsonEncode writes LuaJIT's %.14g), so a
-- relayed value differs from its local twin by about 1e-12 of its size. A millionth of the unit (a micrometre, a
-- microsecond) is far above that and far below any real difference (CLAUDE.md "JSON at boundaries").
P.TOLERANCE = 1e-6

-- Top-level fields of the parsed MODEL that do not travel, by design.
P.MODEL_BY_DESIGN = {
    props = "the issuer's prefab and cone file paths; a client without the race rebuilds them from the scenery "
        .. "it pulls (ADR-0046)",
    raceFile = "a path on the issuer's disk, read by nothing after the parse",
    folder = "a path on the issuer's disk, read by nothing after the parse",
}

-- Top-level fields of the prepared RACE STATE that differ by design, each held to its own rule (STATE_RULES).
P.STATE_BY_DESIGN = {
    relayed = "nil when the race was parsed here, truthy when it was built from the relay",
    prefabFiles = "local scenery paths against the pulled copies: empty before the pull, afterwards every local "
        .. "file that has statics, in order (a cones-only prefab has nothing to pull, ADR-0020); the file a custom "
        .. "track's parts are written into is there on both from the start",
    coneFiles = "the host's quickrace cone source (ADR-0025); a client without the race is never the host",
}

local start = require("beamcomp/race/start")
local parser = require("beamcomp/race/parser")
local discovery = require("beamcomp/race/discovery")
local customtrack = require("beamcomp/race/customtrack")
local prefab = require("beamcomp/race/prefab")
local partscene = require("beamcomp/race/partscene")

-- A client without the race: its discovery finds nothing.
P.file_less = false
local real_resolve = discovery.resolve
discovery.resolve = function(...)
    if P.file_less then
        return nil, {code = "not_found"}
    end
    return real_resolve(...)
end

-- ===== the matrix =============================================================================================

local function roster(count)
    local list = {}
    for slot = 0, count - 1 do
        list[#list + 1] = {slot = slot}
    end
    return list
end

local SPARSE = {{slot = 0}, {slot = 2}, {slot = 5}}

-- A saved grid with all three blocks, a breakpoint segment in the forward one.
local GRID = {
    forward = {offsetForward = 12, offsetLateral = 1.5, rowGap = 9, colGap = 5, columns = 3, headingDeg = 4,
        segments = {{startSlot = 3, params = {rowGap = 7, colGap = 4.5, columns = 2, offsetHeight = 0.2}}}},
    reverse = {offsetForward = 10, rowGap = 8, colGap = 4, rows = 2, mirror = true},
    drag = {offsetForward = 0, rowGap = 0, colGap = 6, columns = 3},
}

P.CASES = {
    {label = "forward", payload = {slot = 0, grid = roster(4)}},
    {label = "forward, slot 3, saved grid", payload = {slot = 3, grid = roster(4), gridParams = GRID}},
    {label = "reverse", payload = {direction = "reverse", force = true, slot = 1, grid = roster(4)}},
    {label = "reverse, saved grid", payload = {direction = "reverse", force = true, slot = 2, grid = roster(4),
        gridParams = GRID}},
    {label = "sprint", payload = {mode = "sprint", force = true, slot = 0, grid = roster(4)}},
    {label = "circuit, 3 laps", payload = {mode = "circuit", force = true, laps = 3, slot = 1, grid = roster(4)}},
    {label = "auto mode, 5 laps", payload = {laps = 5, slot = 0, grid = roster(4)}},
    {label = "sparse slots", payload = {slot = 5, grid = SPARSE, gridParams = GRID}},
    {label = "circuit quali", payload = {mode = "circuit", force = true, quali = {duration = 300}, slot = 2,
        grid = roster(4)}},
    {label = "staged sprint quali", payload = {mode = "sprint", force = true, quali = {duration = 300}, slot = 3,
        grid = roster(4)}},
    {label = "reverse staged sprint quali", payload = {direction = "reverse", mode = "sprint", force = true,
        quali = {duration = 240}, slot = 0, grid = roster(4), gridParams = GRID}},
    {label = "drag", payload = {drag = {heatSize = 2, seeding = "random"}, slot = 0, grid = roster(4)}},
    {label = "drag, saved grid, limit", payload = {drag = {heatSize = 3, seeding = "quali", limit = 90},
        gridParams = GRID, slot = 4, grid = roster(6)}},
    {label = "F1 start, assists", payload = {startMode = "f1", jumpPenaltySeconds = 10, recoverEnabled = true,
        recoverHoldSeconds = 3, repairEnabled = true, slot = 0, grid = roster(4)}},
}

-- The cases run again once the scenery is pulled.
P.AFTER_PULL = {1, 3}

-- The cases run under the relay test switch (init.lua M.relay_test), on a client that has the race.
P.SWITCH_CASES = {1, 3, 10, 12}

-- One in-place change of the staged race (M.apply_update), applied to both states after every case.
P.UPDATE = {laps = 7, recoverEnabled = true, recoverHoldSeconds = 4, startMode = "f1", jumpPenaltySeconds = 5,
    quali = {duration = 420}}

-- Custom tracks: none ship, so four are made up on one map (ADR-0069), a circuit, a sprint, a sprint with a driven
-- line and a sprint with parts: an upright one, one tilted by hand on a slope, a row that leans with uneven ground, and
-- one whose shape no client has. `pieces` and `missing` say what a client makes of those parts.
local function gate(x, y, z, h, w)
    return {x = x, y = y, z = z, h = h, w = w}
end
P.CUSTOM_MAP = "hirochi_raceway"
P.CUSTOM = {
    {name = "ParityLoop", record = {kind = "circuit", laps = 3, aiRoute = "road",
        start = gate(-402.29, 244.47, 24.99, 302.0, 12),
        gates = {gate(-210.4, 330.1, 27.8, 60.5, 10), gate(46.7, 256.08, 28.1, 110.0, 14),
            gate(88.7, -218.12, 25.8, 200.0, 12.5), gate(-300.2, -40.5, 26.0, 290.0, 9)}}},
    {name = "ParitySprint", record = {kind = "sprint", aiRoute = "road",
        start = gate(374.43, 149.02, 27.14, 180.0, 12),
        gates = {gate(440.89, -6.97, 28.55, 160.0, 11), gate(300.1, -150.7, 26.2, 230.0, 13)},
        finish = gate(120.3, -260.4, 25.1, 250.0, 16)}},
    {name = "ParityLine", record = {kind = "sprint", aiRoute = "line",
        start = gate(-412.56, 466.62, 34.23, 90.0, 12),
        gates = {gate(-250.0, 470.3, 33.0, 95.0, 12)},
        finish = gate(-60.2, 455.9, 31.4, 100.0, 12),
        line = {{x = -412.56, y = 466.62, z = 34.7}, {x = -330.1, y = 468.9, z = 34.1},
            {x = -250.0, y = 470.3, z = 33.5}, {x = -150.4, y = 462.2, z = 32.4}, {x = -60.2, y = 455.9, z = 31.9}}}},
    {name = "ParityParts", pieces = 5, missing = 1, record = {kind = "sprint", aiRoute = "road",
        start = gate(374.43, 149.02, 27.14, 180.0, 12),
        gates = {gate(440.89, -6.97, 28.55, 160.0, 11)},
        finish = gate(120.3, -260.4, 25.1, 250.0, 16),
        parts = {
            shapes = {{f = "/levels/hirochi_raceway/art/shapes/objects/barrier_concrete1.dae",
                    b = {-200, -30, 0, 200, 30, 100}},
                {f = "/levels/hirochi_raceway/art/shapes/objects/no_such_shape.dae", b = {-50, -50, 0, 50, 50, 100},
                    v = 1}},
            items = {{k = "s", i = 1, x = 37000, y = 14000, z = 2714, h = 455, u = 20},
                {k = "s", i = 1, x = 37500, y = 13500, z = 2714, h = 300, t = 1, s = {-57, 102}, p = 125, r = -900},
                {k = "r", i = 1, a = {38000, 13000, 2714}, b = {38000, 12000, 2794}, n = 3, g = {15, -10}, t = 1,
                    s = {52, 48, -12}},
                {k = "s", i = 2, x = 37000, y = 13000, z = 2714, h = 0}}}}},
}

-- ===== comparison =============================================================================================

local function describe(value)
    local kind = type(value)
    if kind == "number" then
        return string.format("%.17g", value)
    end
    if kind == "string" then
        return string.format("%q", value)
    end
    if kind == "table" then
        local count = 0
        for _ in pairs(value) do
            count = count + 1
        end
        return string.format("table(%d)", count)
    end
    return tostring(value)
end

local function child_path(path, key)
    if type(key) == "number" then
        return path .. "[" .. key .. "]"
    end
    return path .. "." .. tostring(key)
end

local function plain(value)
    if type(value) == "cdata" then
        return {x = value.x, y = value.y, z = value.z, w = value.w}
    end
    return value
end

-- Every difference between `mine` (built locally) and `theirs` (built from the relay) below `path`, appended to
-- `out` as {path, mine, theirs}. Numbers within P.TOLERANCE are equal; a table key must match in TYPE too, so an
-- array that came back as an object with string keys is a difference.
local function compare(mine, theirs, path, out)
    mine, theirs = plain(mine), plain(theirs)
    if mine == theirs then
        return
    end
    local kind = type(mine)
    if kind == "number" and type(theirs) == "number" then
        if math.abs(mine - theirs) > P.TOLERANCE then
            out[#out + 1] = {path, describe(mine), describe(theirs)}
        end
        return
    end
    if kind ~= "table" or type(theirs) ~= "table" then
        out[#out + 1] = {path, describe(mine), describe(theirs)}
        return
    end
    for key, value in pairs(mine) do
        compare(value, theirs[key], child_path(path, key), out)
    end
    for key, value in pairs(theirs) do
        if mine[key] == nil then
            out[#out + 1] = {child_path(path, key), "nil", describe(value)}
        end
    end
end

local function basename(path)
    return tostring(path):match("[^/]+$") or tostring(path)
end

-- A state's prefab files without the one its custom track's parts are written into, and that one.
local function split_parts_file(files)
    local rest, parts_file = {}, nil
    for _, file in ipairs(files) do
        if basename(file) == "beamcomp_track_parts.prefab.json" then
            parts_file = file
        else
            rest[#rest + 1] = file
        end
    end
    return rest, parts_file
end

-- STATE_BY_DESIGN's rules. Each returns nil when the field holds to it, else what is wrong.
local STATE_RULES = {
    relayed = function(mine, theirs)
        if mine ~= nil then
            return "the local build says relayed = " .. describe(mine)
        end
        if not theirs then
            return "the relayed build does not say it was relayed"
        end
    end,
    coneFiles = function(_, theirs)
        if type(theirs) ~= "table" or #theirs > 0 then
            return "a client without the race got a cone source: " .. describe(theirs)
        end
    end,
    prefabFiles = function(mine, theirs, phase)
        local my_parts, their_parts
        mine, my_parts = split_parts_file(mine)
        theirs, their_parts = split_parts_file(theirs)
        if my_parts ~= their_parts then
            return "the parts file is " .. describe(my_parts) .. " here and " .. describe(their_parts) .. " there"
        end
        if phase == "before pull" then
            if #theirs > 0 then
                return "scenery before the pull: " .. describe(theirs)
            end
            return nil
        end
        local cursor = 1
        for _, file in ipairs(mine) do
            local pulled = theirs[cursor]
            if pulled and basename(pulled):sub(-#basename(file)) == basename(file) then
                cursor = cursor + 1
            elseif prefab.statics_content(file) then
                return "the pulled scenery lacks " .. file
            end
        end
        if cursor <= #theirs then
            return "the pulled scenery has more than the local race: " .. tostring(theirs[cursor])
        end
    end,
}

local function compare_states(mine, theirs, phase, out)
    for field, rule in pairs(STATE_RULES) do
        local wrong = rule(mine[field], theirs[field], phase)
        if wrong then
            out[#out + 1] = {"state." .. field, "rule", wrong}
        end
    end
    local plain_mine, plain_theirs = {}, {}
    for key, value in pairs(mine) do
        if not P.STATE_BY_DESIGN[key] then
            plain_mine[key] = value
        end
    end
    for key, value in pairs(theirs) do
        if not P.STATE_BY_DESIGN[key] then
            plain_theirs[key] = value
        end
    end
    compare(plain_mine, plain_theirs, "state", out)
end

local function compare_models(model, relayed, out)
    local kept = {}
    for key, value in pairs(model) do
        if not P.MODEL_BY_DESIGN[key] then
            kept[key] = value
        end
    end
    compare(kept, relayed, "model", out)
end

-- ===== one race ===============================================================================================

local function copy_into(target, source)
    for key, value in pairs(source) do
        target[key] = type(value) == "table" and deepcopy(value) or value
    end
    return target
end

-- The raceStart payload of `case` for `locator`: the same on both clients, plus the relayed definition (a fresh
-- decode per payload, as every raceStart is) for whoever is meant to get it.
local function payload_for(locator, case, encoded)
    local payload = copy_into({race = locator.id, all = true}, case.payload)
    if encoded then
        payload.raceData = py_decode(encoded)
    end
    return payload
end

local function is_custom(locator)
    return locator.source == customtrack.SOURCE
end

local function new_result(locator)
    return {id = locator.id, source = locator.source, diffs = {}, cases = 0}
end

local function note(result, label, list)
    for _, diff in ipairs(list) do
        result.diffs[#result.diffs + 1] = {label, diff[1], diff[2], diff[3]}
    end
end

-- M.prepare and M.apply_update, a throw caught and turned into a refusal that names it: a relayed model that makes
-- the race start throw is a difference like any other, and the run goes on to the next race.
local function prepare(payload, options)
    local ok, race, err = pcall(start.prepare, payload, options)
    if not ok then
        return nil, "threw: " .. tostring(race)
    end
    return race, err
end

local function apply_update(race, update)
    local ok, changes = pcall(start.apply_update, race, update)
    return ok and changes or {threw = tostring(changes)}
end

-- M.prepare on both clients for one case, the states compared, then the same in-place update on both.
local function run_case(locator, case, encoded, phase, result)
    -- The local client of a custom track parses the record it fetched: without the relay, since a custom race
    -- takes the relay first on every client (ADR-0069).
    local local_encoded = (not is_custom(locator)) and encoded or nil
    P.file_less = false
    local mine, mine_err = prepare(payload_for(locator, case, local_encoded))
    P.file_less = true
    local theirs, theirs_err = prepare(payload_for(locator, case, encoded))
    P.file_less = false
    result.cases = result.cases + 1
    local label = case.label .. " (" .. phase .. ")"
    if not mine or not theirs then
        if (mine == nil) ~= (theirs == nil) or mine_err ~= theirs_err then
            note(result, label, {{"prepare", describe(mine_err or "ok"), describe(theirs_err or "ok")}})
        end
        return
    end
    local out = {}
    compare_states(mine, theirs, phase, out)
    local cause = is_custom(locator) and start.RELAYED.CUSTOM or start.RELAYED.MISSING
    if theirs.relayed ~= cause then
        out[#out + 1] = {"state.relayed (cause)", describe(cause), describe(theirs.relayed)}
    end
    local mine_changes = apply_update(mine, deepcopy(P.UPDATE))
    local theirs_changes = apply_update(theirs, deepcopy(P.UPDATE))
    compare(mine_changes, theirs_changes, "update", out)
    compare_states(mine, theirs, phase, out)
    note(result, label, out)
end

-- What the probe answers (M.needs_track): a client with the race never pulls, one without pulls until it has the
-- scenery, a custom track never.
local function check_needs_track(locator, expect_without, phase, result)
    P.file_less = false
    local with = start.needs_track(locator.id)
    P.file_less = true
    local without = start.needs_track(locator.id)
    P.file_less = false
    if with then
        note(result, "needs_track", {{phase .. ", race installed", "false", "true"}})
    end
    if without ~= expect_without then
        note(result, "needs_track", {{phase .. ", race not installed", tostring(expect_without), tostring(without)}})
    end
end

-- The relay test switch (init.lua M.relay_test): a client that HAS the race builds it as one without it does,
-- names the switch as the cause, keeps the host's prop vehicles when it is the host, and pulls the scenery.
local function check_switch(locator, encoded, result)
    local cause = is_custom(locator) and start.RELAYED.CUSTOM or start.RELAYED.TEST
    local local_encoded = (not is_custom(locator)) and encoded or nil
    P.file_less = false
    for _, index in ipairs(P.SWITCH_CASES) do
        local case = P.CASES[index]
        local mine = prepare(payload_for(locator, case, local_encoded))
        local theirs, err = prepare(payload_for(locator, case, encoded), {relay_test = true})
        local host_payload = payload_for(locator, case, encoded)
        host_payload.propOwner = true
        local host = prepare(host_payload, {relay_test = true})
        result.cases = result.cases + 1
        local out = {}
        if not mine or not theirs or not host then
            if (mine == nil) ~= (theirs == nil) or (mine == nil) ~= (host == nil) then
                out[#out + 1] = {"prepare", mine and "ok" or "refused", describe(err or "ok")}
            end
        else
            compare_states(mine, theirs, "before pull", out)
            if theirs.relayed ~= cause then
                out[#out + 1] = {"state.relayed (cause)", describe(cause), describe(theirs.relayed)}
            end
            -- The host spawns what a normal host spawns of prop vehicles: its mission prefabs' cones and its
            -- quickrace cone source, from its own files.
            local sources = {}
            for _, file in ipairs((split_parts_file(mine.prefabFiles))) do
                if file:find("%.prefab%.json$") then
                    sources[#sources + 1] = file
                end
            end
            for _, file in ipairs(mine.coneFiles) do
                sources[#sources + 1] = file
            end
            compare(sources, host.coneFiles, "state.coneFiles (host)", out)
        end
        note(result, case.label .. " (relay test switch)", out)
    end
    local wants = start.needs_track(locator.id, true)
    if wants ~= not is_custom(locator) then
        note(result, "needs_track", {{"relay test switch, before pull", tostring(not is_custom(locator)),
            tostring(wants)}})
    end
end

-- A client on another map refuses the relayed race instead of placing cars at another map's coordinates.
local function check_map_guard(locator, encoded, result)
    local map = H.level
    H.level = "relay_parity_elsewhere"
    P.file_less = true
    local race, err = prepare(payload_for(locator, P.CASES[1], encoded))
    P.file_less = false
    H.level = map
    if race or not tostring(err):find("race is on map", 1, true) then
        note(result, "map guard", {{"prepare on another map", "refused", describe(err or "prepared")}})
    end
end

-- The issuer serializes the scenery, the client without the race materializes it. Returns what each written file
-- must hold, so the end of the run can prove no later race overwrote it.
local function pull_scenery(locator, result)
    P.file_less = false
    local content = start.track_content(locator.id) or {}
    local encoded = jsonEncode(content)
    P.file_less = true
    local paths = start.absorb_track(locator.id, py_decode(encoded))
    P.file_less = false
    local written = {}
    for index, path in ipairs(paths) do
        written[#written + 1] = {path = path, content = content[index] and content[index].content}
    end
    return written, #encoded
end

-- A custom track's parts need nothing but the relay: a client writes the pieces whose shape it has into a prefab of its
-- own and counts the others. Every client races a custom track from the relay, the one that has it too, so the prefab is
-- held against the one written from the track itself.
local function check_parts(locator, encoded, result)
    for _, track in ipairs(P.CUSTOM) do
        if track.pieces and customtrack.id(P.CUSTOM_MAP, track.name) == locator.id then
            local own_file = partscene.prefab_file(track.record)
            local own_text = own_file and readFile(own_file) or ""
            P.file_less = true
            local race = prepare(payload_for(locator, P.CASES[1], encoded))
            P.file_less = false
            local _, file = split_parts_file(race and race.prefabFiles or {})
            local text = file and readFile(file) or ""
            local _, written = text:gsub('"class":"TSStatic"', "")
            local out = {}
            compare({written = track.pieces, missing = track.missing, prefab = own_text},
                {written = written, missing = race and race.missingPieces, prefab = text}, "parts", out)
            note(result, "parts", out)
        end
    end
end

local function check_race(locator, run)
    local result = new_result(locator)
    H.level = locator.map
    P.file_less = false
    local model, parse_err = parser.parse(locator)
    if not model then
        run.refused[#run.refused + 1] = locator.id .. ": " .. tostring(parse_err)
        return nil
    end
    local verdict = start.validate({race = locator.id, all = true, force = true})
    if not verdict.ok then
        run.refused[#run.refused + 1] = locator.id .. ": verdict " .. tostring(verdict.reason)
        return nil
    end
    local encoded = jsonEncode(verdict.raceData)
    run.sizes[#run.sizes + 1] = {id = locator.id, bytes = #encoded}

    local relayed = py_decode(encoded)
    local out = {}
    compare_models(model, relayed.race, out)
    compare({id = locator.id, displayName = locator.displayName, map = locator.map}, relayed.locator, "locator", out)
    note(result, "relayed model", out)

    check_needs_track(locator, not is_custom(locator), "before pull", result)
    for _, case in ipairs(P.CASES) do
        run_case(locator, case, encoded, "before pull", result)
    end
    check_map_guard(locator, encoded, result)
    check_switch(locator, encoded, result)
    check_parts(locator, encoded, result)

    local written, scenery_bytes = pull_scenery(locator, result)
    run.pulled[locator.id] = written
    run.scenery[#run.scenery + 1] = {id = locator.id, bytes = scenery_bytes}
    check_needs_track(locator, false, "after pull", result)
    for _, index in ipairs(P.AFTER_PULL) do
        run_case(locator, P.CASES[index], encoded, "after pull", result)
    end
    return result
end

-- Every pulled file still holds its own race's scenery once every race has pulled its own: a later race must not
-- overwrite an earlier one's copy, or racing the earlier one again spawns the wrong barriers.
local function check_pulled_files(run, results)
    for id, written in pairs(run.pulled) do
        for _, file in ipairs(written) do
            if readFile(file.path) ~= file.content then
                local result = results[id]
                note(result, "scenery", {{file.path, "this race's statics", "another race's statics"}})
            end
        end
    end
end

-- ===== the run ================================================================================================

local function register_custom_tracks()
    local entries = {}
    for _, track in ipairs(P.CUSTOM) do
        local record = deepcopy(track.record)
        record.rev = 1
        customtrack.store(customtrack.id(P.CUSTOM_MAP, track.name), record)
        entries[#entries + 1] = {name = track.name, rev = 1, facts = customtrack.facts(record)}
    end
    discovery.set_custom(P.CUSTOM_MAP, entries)
end

local function percentile_lines(title, list, lines)
    table.sort(list, function(a, b) return a.bytes > b.bytes end)
    if #list == 0 then
        return
    end
    local sorted = {}
    for _, entry in ipairs(list) do
        sorted[#sorted + 1] = entry.bytes
    end
    table.sort(sorted)
    local median = sorted[math.floor((#sorted + 1) / 2)]
    lines[#lines + 1] = string.format("%s over %d races: max %d B, median %d B; the five largest:", title, #list,
        list[1].bytes, median)
    for index = 1, math.min(5, #list) do
        lines[#lines + 1] = string.format("  %6d B  %s", list[index].bytes, list[index].id)
    end
end

-- The field a difference names, with list indices folded, so one gap reads as one line however many races and
-- checkpoints show it.
local function pattern_of(path)
    return (path:gsub("%[%d+%]", "[n]"))
end

function P.run(filter, verbose)
    register_custom_tracks()
    local run = {refused = {}, sizes = {}, scenery = {}, pulled = {}}
    local lines = {}
    local locators = discovery.list()
    local by_source, checked, results, ordered = {}, 0, {}, {}
    for _, locator in ipairs(locators) do
        if filter == "" or locator.id:find(filter, 1, true) then
            by_source[locator.source] = (by_source[locator.source] or 0) + 1
            local result = check_race(locator, run)
            if result then
                checked = checked + 1
                results[locator.id] = result
                ordered[#ordered + 1] = result
            end
        end
    end
    check_pulled_files(run, results)

    local sources = {}
    for source, count in pairs(by_source) do
        sources[#sources + 1] = source .. " " .. count
    end
    table.sort(sources)
    lines[#lines + 1] = string.format("races: %d found (%s), %d checked, %d refused", #locators,
        table.concat(sources, ", "), checked, #run.refused)
    for _, reason in ipairs(run.refused) do
        lines[#lines + 1] = "  refused " .. reason
    end

    local cases, failing, patterns = 0, 0, {}
    for _, result in ipairs(ordered) do
        cases = cases + result.cases
        if #result.diffs > 0 then
            failing = failing + 1
            local shown = 0
            for _, diff in ipairs(result.diffs) do
                local key = pattern_of(diff[2])
                local entry = patterns[key]
                if not entry then
                    entry = {races = {}, count = 0, example = result.id .. ", " .. diff[1] .. ": " .. diff[2]
                        .. " local " .. diff[3] .. ", relayed " .. diff[4]}
                    patterns[key] = entry
                end
                entry.count = entry.count + 1
                entry.races[result.id] = true
                if verbose or shown == 0 then
                    lines[#lines + 1] = string.format("DIFF %s | %s | %s: local %s, relayed %s", result.id, diff[1],
                        diff[2], diff[3], diff[4])
                    shown = shown + 1
                end
            end
        end
    end
    lines[#lines + 1] = string.format("cases: %d compared race starts over %d races (per race %d matrix cases, %d "
        .. "under the relay test switch, %d after the pull; plus the model, the probe, the map guard and the pulled "
        .. "files)", cases, checked, #P.CASES, #P.SWITCH_CASES, #P.AFTER_PULL)
    local keys = {}
    for key in pairs(patterns) do
        keys[#keys + 1] = key
    end
    table.sort(keys)
    for _, key in ipairs(keys) do
        local entry = patterns[key]
        local races = 0
        for _ in pairs(entry.races) do
            races = races + 1
        end
        lines[#lines + 1] = string.format("GAP %s: %d difference(s) in %d race(s), e.g. %s", key, entry.count, races,
            entry.example)
    end
    percentile_lines("raceData (the relayed definition, as the issuer encodes it)", run.sizes, lines)
    percentile_lines("scenery (pulled on demand, ADR-0046)", run.scenery, lines)
    lines[#lines + 1] = "by design (not compared, held to their own rule):"
    for _, design in ipairs({P.MODEL_BY_DESIGN, P.STATE_BY_DESIGN}) do
        local fields = {}
        for field in pairs(design) do
            fields[#fields + 1] = field
        end
        table.sort(fields)
        for _, field in ipairs(fields) do
            lines[#lines + 1] = string.format("  %s.%s: %s", design == P.MODEL_BY_DESIGN and "model" or "state", field,
                design[field])
        end
    end
    local ok = failing == 0 and checked > 0
    lines[#lines + 1] = ok and string.format("PASS: %d races, no difference outside the list above", checked)
        or string.format("FAIL: %d of %d races differ", failing, checked)
    return table.concat(lines, "\n"), ok
end
