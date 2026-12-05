-- BeamComp -- BeamNG 0.39 UI-app layout compatibility (GE side).
--
-- Lives at lua/ge/extensions/beamcomp/race/uilayout.lua inside the client mod zip. Target: client
-- GE (LuaJIT 5.1). BeamNG 0.39 made Vue the primary UI framework and rebuilt HUD-apps management;
-- the Angular appContainer guihooks (ensureAppVisible / removeApp) that every BeamComp show/close
-- path fired have NO listener any more, so each was a silent no-op (bug beamng-039-breakage). This
-- module is the single replacement seam: all programmatic app visibility goes through
-- ensure_visible / remove below. The data path is untouched -- BeamComp* guihooks and toastrMsg
-- still reach the hosted Angular apps (the 0.39 bridge broadcasts every hook to the Angular
-- rootScope AND the Vue event bus, ui/ui-vue/src/bridge/libs/StreamHooks.js).
--
-- How the 0.39 layout system works (verified against the local 0.39 install):
--   * The rendered HUD IS the current-layout document (a .uilayout.json under
--     /settings/ui_apps/layouts/). There is no transient container add any more: showing an app
--     means putting an entry into that document, closing means taking it out. Even the store's
--     legacy appContainer:spawn hook persists through the same ui_appLayouts.addApp, so a transient
--     path does not exist to prefer -- see 2-architecture.md for the full evaluation.
--   * ui_appLayouts.addApp/removeApp resolve the layout FRESH FROM DISK by filename and write the
--     file silently (no UI notification). The in-memory getCurrentLayout() copy goes stale against
--     those writes, so it is only trusted for the *filename*; dedup and index mapping run against
--     getAvailableLayouts() (a fresh file read, synchronous in this VM -- race-free against our own
--     watchdog re-shows, unlike the async spawn hook).
--   * The Vue store re-reads + re-renders on the UiAppLayoutsChanged guihook
--     (ui_apps.notifyLayoutsChanged), which is how a silent write becomes visible on screen.
--   * removeApp is INDEX-based and expects 0-based indices (JS convention: Lua-side does +1).
--
-- Semantics preserved from the old hooks: ensure_visible dedups by appName (a manual copy is never
-- duplicated, a user-authored placement never disturbed, ADR-0012 par.3); remove takes every
-- instance of the name (also sweeps duplicates a crash may have left) and is a no-op when absent.
-- New with 0.39: an added entry lives in the user's current layout file between show and remove --
-- acceptable, and every close path sweeps the entry back out.
--
-- The pair is deliberately ASYMMETRIC (bug ui-glitches-after-ingame-menu-resize): ensure_visible adds
-- to the current layout only, remove sweeps EVERY layout on disk. "The current layout" is resolved
-- independently at each call and can change in between -- opening the radial menu switches it for as
-- long as the menu is up (core/quickAccess.lua show() -> setGameState(nil,'radial') -> GameStateUpdate
-- -> the Vue store's useLayout -> ui_appLayouts.setUsedLayout), and the HUD-apps layout browser
-- switches it on a preview. A show landing in one layout and the matching hide sweeping another leaves
-- the entry behind forever; that is how a beamCompHud entry ended up parked in the user's
-- radial.uilayout.json. Sweeping all layouts on the way out is the stateless fix -- a record of where
-- we added would go stale on a GE Lua reload and could not clean an entry that is already on disk.
-- The add is NOT widened to match: one direction closes the loop (a stray add is found by the next
-- remove), while a widened add would start deleting entries out of layouts the user is not even in.
--
-- Placement (round 2): 0.39 renders every layout-hosted app from its placement through a px
-- resolver (ui/ui-vue/src/modules/apps/placementResolve.js) that parses ONLY number/px/%/em/rem
-- values -- CSS functions (min/clamp/calc) and vw/vh yield null, the dimension collapses to 0 and
-- is clamped up to the app's min-width/min-height, a quarter-size box. The app.json css is NOT
-- applied to layout entries. ensure_visible therefore guarantees an explicit, parseable placement:
-- derived from the app's own app.json css (function expressions evaluated to px against a
-- 1920x1080 reference viewport -- the render-time clamp bounds it into the real frame, and a user
-- drag/resize rewrites it wholesale). An entry already on the layout gets its placement repaired
-- when it is missing (a stale round-1 add) or still carries css functions (the editor's own manual
-- add passes the css through verbatim); any other plain-value placement counts as user-authored and
-- is never touched (ADR-0012 par. 3).
--
-- What the editor actually writes (corrected 2026-09-08, bug ui-glitches-after-ingame-menu-resize --
-- this paragraph used to claim "pure px", which is false): placementResolve.js writes **em** for all
-- sizes and non-centre positions and "50%" for a centred axis (its own file header line 13;
-- rectPxToPlacement -> pxToEm / encodeAxis). The CLASSIFICATION is unaffected either way --
-- is_parseable_value accepts em, so such an entry reads as "custom" and we leave it alone -- only the
-- stated reason was wrong. Plain px in a layout file is still a supported LEGACY form: the overlay
-- detects it (usesOverlayUnitsOnly) and converts it at render time against a fixed 16 px base
-- (legacyPxToEm), which is why our px-derived placements render at their design size.
--
-- The ONE path that replaces a placement classified as "custom" is the player's own "Reset UI layout"
-- (M.reset_to_defaults, ADR-0012 amendment 2026-09-25). The automatic repair above never does and does
-- not start: it cannot tell our px from a drag, so it leaves both alone. The reset exists because a
-- geometry change shipped in an app.json otherwise reaches NOBODY who ever had the app on his layout --
-- the entry carries its own placement from then on, and this button is the only delivery path there is.
--
-- Consequence worth knowing but NOT ours to fix: the render-time clamp reads min-/max-width from the
-- CATALOGUE app, not from the layout entry -- readSizeConstraint(app, key, ...) with app = item.app,
-- whose lookup order is app[key] / app.placement[key] / app.css[key], and a catalogue entry has no
-- placement. So the clamp floor always comes from app.json css in px while the width it clamps came
-- through em, for every app in the game. The min-width/min-height derive_placement writes into the
-- entry are read by nothing at all (no consumer in ui/ui-vue/src/modules/apps/); they are kept
-- because they cost nothing and make an entry recognisably ours.
--
-- While BeamNG's HUD-apps UI has the layout, we do not write it -- and we no longer FORGET the call
-- either (bug ui-glitches-after-ingame-menu-resize). The editor works on an unpersisted draft and
-- replaces it wholesale from disk on any UiAppLayoutsChanged, so writing into that window clobbers
-- the user's unsaved drag; but every BeamComp caller spends a one-shot (M.close_setup removes once,
-- setup.step spends its single restore, hud.show/hide are plain calls), so a swallowed call used to
-- be lost for good. A swallowed call is now recorded as a deferred intent and replayed by M.step
-- once the UI is done -- all three actions, last intent per app wins, and a call that DID get through
-- clears the app's record so a stale intent can never undo a newer decision. Replaying our own
-- dropped call is deliberately narrower than reconciling against a desired state: it can never
-- delete an app the player added by hand, which ADR-0012 par. 3 keeps as the guaranteed baseline.
--
-- "The UI has the layout" is wider than ui_appLayouts.isEditing(). Pressing "Add app" inside the
-- editor turns editing OFF while the draft stays alive (PauseHudAppsEditLayout.vue openSelector ->
-- setEditing(false, {preserveSnapshot: true}) -> the store still reports isDraftSession), and the
-- layout browser switches the current layout on a mere preview. Both windows are guarded by also
-- refusing while the player is anywhere in the pause.hudApps route family. A route name is a string
-- the engine never validates, so if ui_router is missing or the family is ever renamed this degrades
-- to the editing flag alone -- today's behaviour, never worse -- and the deferral log names which of
-- the two sources answered. The exit side is ordered in our favour: the editor's Save runs before
-- editing is turned off (PauseHudAppsShell.vue confirmDirtyEditExit awaits save(), then navigates;
-- the view's onBeforeUnmount then calls setEditing(false)), so a replay cannot be clobbered by the
-- editor's whole-document saveLayout.
--
-- Defensive posture: both entry points are reached from onUpdate watchdog ticks, so every engine
-- call is pcall-wrapped (mirrors race/hud.lua's trigger_ui) -- a missing API or failed file write
-- logs and returns false, never breaks the caller's frame. M.step, which runs every frame, follows
-- the same rule and isolates each replayed call on its own.

local M = {}

local LOG_TAG = "beamcomp.ui"

-- Resolve the 0.39 layout authority. `extensions` auto-loads an extension on first index access
-- (lua/common/extensions.lua MT.__index -> load), so this returns nil only on a build that
-- genuinely lacks ui_appLayouts (pre-0.39); the pcall also absorbs a throwing loader.
local function layout_api()
    if type(extensions) ~= "table" then
        return nil
    end
    local ok, api = pcall(function()
        return extensions.ui_appLayouts
    end)
    if not ok or type(api) ~= "table" or type(api.getAvailableLayouts) ~= "function" then
        return nil
    end
    return api
end

-- True while the user is inside the HUD-apps layout editor proper. The editor works on an
-- unpersisted draft (the Vue store skips the Lua write during an edit session), so a programmatic
-- file write + refresh in that window would clobber the draft.
local function is_user_editing(api)
    return type(api.isEditing) == "function" and api.isEditing() == true
end

-- BeamNG's HUD-apps menu family as route names (ui/ge/extensions/ui/router/routes/pause.lua):
-- pause.hudApps (the layout browser), .editlayout, .editlayout.transform and .selector. Matched
-- lower-cased as a prefix, so a future sub-route of the family is covered without a code change.
local HUD_APPS_ROUTE_PREFIX = "pause.hudapps"

-- The router's entry for the UI route the player is on (a NavigationEntry, ui/router/models/
-- ResolvedRoute.lua), or nil plus why not. ui_router is a core startup extension and indexing
-- `extensions` auto-loads it; the pcalls absorb a missing build or a throwing loader, exactly like
-- layout_api above.
local function current_ui_entry()
    local ok, router = pcall(function()
        return extensions.ui_router
    end)
    if not ok or type(router) ~= "table" or type(router.getCurrent) ~= "function" then
        return nil, "no ui_router.getCurrent"
    end
    local got, entry = pcall(router.getCurrent)
    if not got then
        return nil, "ui_router.getCurrent failed: " .. tostring(entry)
    end
    if type(entry) ~= "table" then
        return nil, "the router has no current route"
    end
    return entry
end

-- The name of a router entry, or nil.
local function entry_route_name(entry)
    local name = type(entry.request) == "table" and entry.request.name or nil
    if type(name) ~= "string" then
        name = type(entry.resolved) == "table" and entry.resolved.name or nil
    end
    return type(name) == "string" and name or nil
end

-- The UI route the player is on, or nil when the router cannot answer.
local function current_ui_route()
    local entry = current_ui_entry()
    return entry and entry_route_name(entry) or nil
end

-- Why a layout write must not happen right now, or nil when it may -- the wider window described in
-- the header. The reason doubles as the log line's source marker: which of the two sources answered
-- matters more than the fact that one did, because the route name is unvalidated by the engine.
local function layout_ui_blocked_by(api)
    if is_user_editing(api) then
        return "HUD layout editor is open"
    end
    local route = current_ui_route()
    if route and route:lower():sub(1, #HUD_APPS_ROUTE_PREFIX) == HUD_APPS_ROUTE_PREFIX then
        return "HUD-apps menu is open (route " .. route .. ")"
    end
    return nil
end

-- The calls the HUD-apps UI swallowed: app name -> the LAST intent for it, "add", "remove" or "reset".
-- nil while nothing is pending, which is the normal state and makes M.step a single nil check.
--
-- ADR-0052: this is NOT an edge-detection cache on engine state -- no previous value of isEditing is
-- ever stored or compared. An entry can only be written from inside the guard, so a non-empty book
-- already means "the UI had the layout when we tried", and the replay just waits for the guard to
-- read clear. A GE Lua reload does drop the book (a module local; extensions.lua serializes only a
-- module's `state` field, and only for a module defining onSerialize/onDeserialize/onDeserialized --
-- this one defines none), and that costs a replay, never a wrong branch: the layout keeps a stale
-- entry or misses one exactly as it did before this file existed, and the same reload runs
-- init.lua's teardown_race_world -> hud.hide() while the next /raceui re-asserts the panel.
local deferred = nil

-- Logged only when the recorded intent actually changes: the HUD watchdog re-asserts on a backoff,
-- so an unchanged repeat says nothing new and a long editor session should not fill the log.
local function defer(app_name, action, reason)
    deferred = deferred or {}
    if deferred[app_name] ~= action then
        log("I", LOG_TAG, "deferring " .. action .. " of '" .. app_name .. "': " .. reason)
    end
    deferred[app_name] = action
end

-- A call that got past the guard settles the question for that app, so an older deferred intent can
-- never be replayed over a newer decision. Cleared on the way IN, i.e. whatever the call's outcome:
-- a call that then fails for an unrelated reason (no current layout selected yet, addApp refused)
-- drops the intent exactly as it did before this book existed. Deliberate -- keeping a failure
-- pending would make M.step retry it every single frame, and each retry re-reads every layout file
-- off disk.
local function clear_deferred(app_name)
    if not deferred then
        return
    end
    deferred[app_name] = nil
    if next(deferred) == nil then
        deferred = nil
    end
end

-- The reset's narrower form of the same rule. A reset that got past the guard settles the GEOMETRY
-- question for that app and nothing else, so it drops its own pending intent and leaves a pending
-- add/remove standing -- those decide what is on SCREEN, and every visibility caller spends a one-shot,
-- so a dropped one is gone for good. The other direction is unchanged: an add or a remove calls the
-- plain clear_deferred above, because it IS the newer decision about that app and supersedes a reset
-- waiting behind it.
local function clear_deferred_reset(app_name)
    if deferred and deferred[app_name] == "reset" then
        clear_deferred(app_name)
    end
end

-- The current layout as freshly read from disk: filename from the (possibly stale) in-memory
-- current layout, content re-resolved via getAvailableLayouts. Returns the layout table, or
-- nil + reason. No current layout happens briefly after a UI boot, before the Vue store has
-- pushed the gamestate layout down to ui_appLayouts.
local function current_layout_from_disk(api)
    local current = type(api.getCurrentLayout) == "function" and api.getCurrentLayout() or nil
    local filename = type(current) == "table" and current.filename or nil
    if type(filename) ~= "string" or filename == "" then
        return nil, "no current layout selected yet"
    end
    for _, layout in ipairs(api.getAvailableLayouts() or {}) do
        if layout.filename == filename then
            return layout
        end
    end
    return nil, "current layout not on disk: " .. filename
end

-- All 1-based positions of app_name in the layout's app list (multiple when duplicated).
local function app_indices(layout, app_name)
    local indices = {}
    if type(layout.apps) == "table" then
        for i, app in ipairs(layout.apps) do
            if type(app) == "table" and app.appName == app_name then
                indices[#indices + 1] = i
            end
        end
    end
    return indices
end

-- addApp/removeApp write the layout file silently; this poke makes the Vue store re-read and
-- re-render. ui_apps.notifyLayoutsChanged is exactly that trigger (lua/ge/extensions/ui/apps.lua);
-- fall back to the raw guihook it wraps if ui_apps is somehow absent.
local function notify_layouts_changed()
    local ok, ui_apps = pcall(function()
        return extensions.ui_apps
    end)
    if ok and type(ui_apps) == "table" and type(ui_apps.notifyLayoutsChanged) == "function" then
        ui_apps.notifyLayoutsChanged()
        return
    end
    if guihooks then
        guihooks.trigger("UiAppLayoutsChanged")
    end
end

-- ===== placement derivation (round 2, see the header) ====================================

-- Reference viewport for evaluating vw/vh/%-of-viewport in css expressions. Oversize on smaller
-- screens is harmless: the 0.39 overlay clamps every rect into the real frame at render time.
local REF_VIEWPORT_W = 1920
local REF_VIEWPORT_H = 1080
local FONT_SIZE_PX = 16

-- Every placement key the px resolver reads, mapped to whether it measures the horizontal axis
-- (for %/viewport-relative evaluation).
local AXIS_BY_KEY = {
    left = true, right = true, width = true, ["min-width"] = true, ["max-width"] = true,
    top = false, bottom = false, height = false, ["min-height"] = false, ["max-height"] = false,
}

-- Whether a raw css value already survives 0.39's placement parser (number, or a plain
-- px/%/em/rem/bare-number string -- placementResolve.js parsePlacementValue).
local function is_parseable_value(raw)
    if type(raw) == "number" then
        return true
    end
    if type(raw) ~= "string" then
        return false
    end
    return raw:lower():match("^%s*-?%d*%.?%d+%s*(px)%s*$") ~= nil
        or raw:lower():match("^%s*-?%d*%.?%d+%s*(%%)%s*$") ~= nil
        or raw:lower():match("^%s*-?%d*%.?%d+%s*(r?em)%s*$") ~= nil
        or raw:match("^%s*-?%d*%.?%d+%s*$") ~= nil
end

local eval_css_length -- recursive: terms reference nested function expressions

-- One css length term to px: "660px" | "92vw" | "50%" | "1.5em" | bare number (= px).
local function term_to_px(term, axis_px)
    local number_str = term:match("^(-?%d*%.?%d+)")
    local value = number_str and tonumber(number_str)
    if not value then
        return nil
    end
    local unit = term:sub(#number_str + 1):lower():match("^%s*(.-)%s*$")
    if unit == "" or unit == "px" then
        return value
    end
    if unit == "vw" then
        return value * REF_VIEWPORT_W / 100
    end
    if unit == "vh" then
        return value * REF_VIEWPORT_H / 100
    end
    if unit == "%" then
        return value * axis_px / 100
    end
    if unit == "em" or unit == "rem" then
        return value * FONT_SIZE_PX
    end
    return nil
end

-- Split a function argument list at top-level commas (nested parentheses kept intact).
local function split_args(inner)
    local args = {}
    local depth = 0
    local start = 1
    for i = 1, #inner do
        local char = inner:sub(i, i)
        if char == "(" then
            depth = depth + 1
        elseif char == ")" then
            depth = depth - 1
        elseif char == "," and depth == 0 then
            args[#args + 1] = inner:sub(start, i - 1)
            start = i + 1
        end
    end
    args[#args + 1] = inner:sub(start)
    return args
end

-- Left-to-right top-level " + " / " - " arithmetic (css calc requires the spaces around the
-- operator, which disambiguates from negative numbers). * and / are unsupported -> nil.
local function eval_arith(expr, axis_px)
    local parts = {}
    local ops = {}
    local depth = 0
    local start = 1
    local i = 1
    while i <= #expr do
        local char = expr:sub(i, i)
        if char == "(" then
            depth = depth + 1
        elseif char == ")" then
            depth = depth - 1
        elseif depth == 0 and (char == "+" or char == "-")
            and expr:sub(i - 1, i - 1) == " " and expr:sub(i + 1, i + 1) == " " then
            parts[#parts + 1] = expr:sub(start, i - 2)
            ops[#ops + 1] = char
            start = i + 2
        end
        i = i + 1
    end
    parts[#parts + 1] = expr:sub(start)

    local total = eval_css_length(parts[1], axis_px)
    for k = 2, #parts do
        if total == nil then
            return nil
        end
        local value = eval_css_length(parts[k], axis_px)
        if value == nil then
            return nil
        end
        total = (ops[k - 1] == "+") and (total + value) or (total - value)
    end
    return total
end

-- A css length expression to px: nested min()/max()/clamp()/calc(), " + "/" - " arithmetic, and
-- the unit terms above. nil for anything else (the caller keeps the raw value).
eval_css_length = function(expr, axis_px)
    expr = expr:match("^%s*(.-)%s*$")
    local fname, inner = expr:match("^(%a+)%s*%((.*)%)$")
    if not fname then
        return term_to_px(expr, axis_px)
    end
    fname = fname:lower()
    if fname == "calc" then
        return eval_arith(inner, axis_px)
    end
    local values = {}
    for _, arg in ipairs(split_args(inner)) do
        local value = eval_arith(arg, axis_px)
        if value == nil then
            return nil
        end
        values[#values + 1] = value
    end
    if fname == "min" and #values > 0 then
        return math.min(unpack(values))
    end
    if fname == "max" and #values > 0 then
        return math.max(unpack(values))
    end
    if fname == "clamp" and #values == 3 then
        return math.max(values[1], math.min(values[2], values[3]))
    end
    return nil
end

-- Parser-compatible form of one css value: parseable values pass through verbatim, function
-- expressions are evaluated to whole px. nil when unresolvable.
local function normalize_css_value(raw, is_horizontal)
    if is_parseable_value(raw) then
        return raw
    end
    if type(raw) ~= "string" then
        return nil
    end
    local px = eval_css_length(raw, is_horizontal and REF_VIEWPORT_W or REF_VIEWPORT_H)
    if px == nil then
        return nil
    end
    return string.format("%dpx", math.floor(px + 0.5))
end

-- The app's own app.json css block -- the single geometry source, read at call time so mod-side
-- geometry updates keep flowing into fresh adds/repairs. Folder convention: appName
-- "beamCompSetup" -> /ui/modules/apps/BeamCompSetup/app.json (all BeamComp apps follow it).
local function read_app_css(app_name)
    local file = "/ui/modules/apps/" .. app_name:sub(1, 1):upper() .. app_name:sub(2) .. "/app.json"
    local app_json = jsonReadFile(file)
    if type(app_json) ~= "table" or type(app_json.css) ~= "table" then
        return nil, file
    end
    return app_json.css, file
end

-- Build the explicit placement for an add: the app.json css, normalized to values the 0.39 px
-- resolver understands. nil (add without placement, round-1 behavior) only when the css is
-- unreadable; an individual unresolvable value stays raw -- never worse than the css fallback.
local function derive_placement(app_name)
    local css, source = read_app_css(app_name)
    if not css then
        log("W", LOG_TAG, "no app.json css for '" .. app_name .. "' (" .. source
            .. "); adding without placement")
        return nil
    end
    local placement = {position = type(css.position) == "string" and css.position or "absolute"}
    for key, is_horizontal in pairs(AXIS_BY_KEY) do
        if css[key] ~= nil then
            local value = normalize_css_value(css[key], is_horizontal)
            if value == nil then
                log("W", LOG_TAG, "unresolvable css " .. key .. " for '" .. app_name .. "': "
                    .. tostring(css[key]))
                value = css[key]
            end
            placement[key] = value
        end
    end
    return placement
end

-- Classify an existing entry's placement:
--   "missing" -- absent/empty (a stale round-1 add)      -> repair with a derived placement
--   "legacy"  -- carries css-function values ("(")       -> repair by normalizing in place
--   "custom"  -- any other parseable form: em/50% from   -> never touched
--                a drag/resize, px from us or a legacy
--                layout (see the header)
local function placement_state(placement)
    if type(placement) ~= "table" or next(placement) == nil then
        return "missing"
    end
    for key in pairs(AXIS_BY_KEY) do
        local value = placement[key]
        if type(value) == "string" and value:find("(", 1, true) then
            return "legacy"
        end
    end
    return "custom"
end

-- Normalized copy of a legacy css-function placement: only the offending values are evaluated,
-- every other value stays byte-identical (it may be user-authored).
local function normalized_placement_copy(placement)
    local copy = {}
    for key, value in pairs(placement) do
        copy[key] = value
    end
    for key, is_horizontal in pairs(AXIS_BY_KEY) do
        local value = copy[key]
        if type(value) == "string" and value:find("(", 1, true) then
            copy[key] = normalize_css_value(value, is_horizontal) or value
        end
    end
    return copy
end

-- Repair the placement of the already-on-layout instances that need it (see placement_state);
-- returns whether anything was written. Never touches a "custom" placement.
local function repair_placements(api, layout, app_name, indices)
    if type(api.applyPlacementPatch) ~= "function" then
        return false
    end
    local patched = false
    for _, idx in ipairs(indices) do
        local entry = layout.apps[idx]
        local state = placement_state(entry.placement)
        local replacement = nil
        if state == "missing" then
            replacement = derive_placement(app_name)
        elseif state == "legacy" then
            replacement = normalized_placement_copy(entry.placement)
        end
        -- the patch API expects 0-based indices, like removeApp
        if replacement
            and api.applyPlacementPatch(layout.filename, idx - 1, replacement) == true then
            patched = true
            log("I", LOG_TAG, "repaired " .. state .. " placement of '" .. app_name
                .. "' in " .. tostring(layout.filename))
        end
    end
    return patched
end

-- ===== reset to the app.json geometry ====================================================
-- The explicit counterpart to repair_placements: it replaces the whole placement of every BeamComp
-- entry in the CURRENT layout, "custom" included. See the header for why that is a player action and
-- not a wider automatic repair.

-- Every BeamComp app, listed exactly ONCE: the apps a reset covers and the apps the session sweep takes off the
-- layouts (M.sweep). Both reset doors (the setup panel's gear, the controls window's gear) call one GE function which
-- calls this, so neither door can widen or narrow the set, and an app added later is swept without a second list.
local BEAMCOMP_APPS = {"beamCompSetup", "beamCompGridEditor", "beamCompHud", "beamCompControls", "beamCompTrackEditor"}

-- Put every instance of ONE app in ONE layout back to the geometry its app.json describes. Size and
-- position together -- the placement is replaced wholesale, which is what "default" means to the player
-- pressing the button. Returns written, skipped.
local function reset_placements(api, layout, app_name)
    local indices = app_indices(layout, app_name)
    if #indices == 0 then
        return 0, 0
    end
    local placement = derive_placement(app_name)
    if not placement then
        -- derive_placement has logged the unreadable app.json. Skipping mirrors the add path, which
        -- adds without a placement rather than inventing geometry nobody described.
        return 0, #indices
    end
    local written = 0
    for _, idx in ipairs(indices) do
        -- the patch API expects 0-based indices, like removeApp
        if api.applyPlacementPatch(layout.filename, idx - 1, placement) == true then
            written = written + 1
        end
    end
    return written, #indices - written
end

-- One app's share of the log line: what happened to it, not what was asked of it.
local function reset_note(app_name, written, skipped)
    if written + skipped == 0 then
        return app_name .. " not on layout"
    end
    if skipped == 0 then
        return app_name .. " " .. written .. " reset"
    end
    return app_name .. " " .. written .. " reset, " .. skipped .. " refused"
end

-- Reset the given apps in the current layout and say which of five things happened. The caller turns
-- the status into the one line the player reads; it never has to know how this works.
--
--   "unavailable" -- the layout system did not answer (no API, no patch call, no readable current
--                    layout). NOT the same as "nothing to reset", and that is the whole point of
--                    having it: a fallback that mimics its main path's failure hides that failure
--                    (ADR-0058).
--   "deferred"    -- the HUD-apps UI holds the document; one intent per app is recorded and M.step
--                    replays it. Nothing is written.
--   "none"        -- the layout was read and carries no BeamComp entry at all.
--   "reset"       -- `count` placements were written.
--   "failed"      -- entries were found and not one could be written. Same reasoning as "unavailable"
--                    one level down: a total write failure must not be able to wear "none"'s clothes.
local function do_reset_layout(app_names)
    local api = layout_api()
    if not api then
        log("W", LOG_TAG, "cannot reset placements: ui_appLayouts unavailable")
        return {status = "unavailable"}
    end
    if type(api.applyPlacementPatch) ~= "function" then
        log("W", LOG_TAG, "cannot reset placements: ui_appLayouts.applyPlacementPatch missing")
        return {status = "unavailable"}
    end
    local blocked = layout_ui_blocked_by(api)
    if blocked then
        for _, app_name in ipairs(app_names) do
            defer(app_name, "reset", blocked)
        end
        log("I", LOG_TAG, "reset deferred for " .. #app_names .. " app(s): " .. blocked)
        return {status = "deferred"}
    end
    local layout, reason = current_layout_from_disk(api)
    if not layout then
        log("W", LOG_TAG, "cannot reset placements: " .. reason)
        return {status = "unavailable"}
    end

    local written = 0
    local found = 0
    local notes = {}
    for _, app_name in ipairs(app_names) do
        clear_deferred_reset(app_name)
        local app_written, app_skipped = reset_placements(api, layout, app_name)
        written = written + app_written
        found = found + app_written + app_skipped
        notes[#notes + 1] = reset_note(app_name, app_written, app_skipped)
    end
    if written > 0 then
        notify_layouts_changed()
    end
    -- The FILENAME is why this line exists: "current" is resolved at call time, and merely opening the
    -- radial menu makes radial.uilayout.json current (core/quickAccess.lua). Without it there is no way
    -- to see which document a reset went into.
    log("I", LOG_TAG, "reset " .. written .. " placement(s) in " .. tostring(layout.filename)
        .. " -- " .. table.concat(notes, ", "))

    if found == 0 then
        return {status = "none"}
    end
    if written == 0 then
        return {status = "failed"}
    end
    return {status = "reset", count = written}
end

-- ===== show / remove =====================================================================

-- The appContainer:ensureAppVisible replacement: add app_name to the current layout unless it is
-- already there. True when the app is (now) on the layout.
local function do_ensure_visible(app_name)
    local api = layout_api()
    if not api then
        log("W", LOG_TAG, "cannot show '" .. app_name .. "': ui_appLayouts unavailable")
        return false
    end
    local blocked = layout_ui_blocked_by(api)
    if blocked then
        defer(app_name, "add", blocked)
        return false
    end
    clear_deferred(app_name)
    local layout, reason = current_layout_from_disk(api)
    if not layout then
        log("W", LOG_TAG, "cannot show '" .. app_name .. "': " .. reason)
        return false
    end
    local indices = app_indices(layout, app_name)
    if #indices > 0 then
        -- Already on the layout (manual add or an earlier show): repair a missing/legacy
        -- placement so the panel renders full-size, leave a user-authored one untouched.
        if repair_placements(api, layout, app_name, indices) then
            notify_layouts_changed()
        end
        return true
    end
    if api.addApp(layout.filename, app_name, derive_placement(app_name)) ~= true then
        log("W", LOG_TAG, "addApp refused '" .. app_name .. "' for " .. tostring(layout.filename))
        return false
    end
    notify_layouts_changed()
    log("I", LOG_TAG, "added '" .. app_name .. "' to layout " .. tostring(layout.filename))
    return true
end

-- Every layout on disk that currently carries app_name. Writable ones only: a layout with no
-- filename cannot be addressed by the removeApp API.
local function layouts_carrying(api, app_name)
    local carrying = {}
    for _, layout in ipairs(api.getAvailableLayouts() or {}) do
        if type(layout.filename) == "string" and #app_indices(layout, app_name) > 0 then
            carrying[#carrying + 1] = layout
        end
    end
    return carrying
end

-- Take every instance of app_name out of ONE layout. Back-to-front, so the earlier positions stay
-- valid across the successive writes (each removeApp re-reads the file from disk). The API expects
-- 0-based indices, hence the -1. Returns whether anything was written.
local function remove_from_layout(api, layout, app_name)
    local removed = false
    local indices = app_indices(layout, app_name)
    for i = #indices, 1, -1 do
        if api.removeApp(layout.filename, indices[i] - 1) == true then
            removed = true
        end
    end
    return removed
end

-- The appContainer:removeApp replacement: take every instance of app_name out of EVERY layout on
-- disk, not just the current one (see the asymmetry note in the header). True when the app is (or
-- already was) gone. Layouts that do not carry the app are never written, so an original-only layout
-- -- which getAvailableLayouts reports under its not-yet-existing user path -- is not materialised.
local function do_remove(app_name)
    local api = layout_api()
    if not api then
        log("W", LOG_TAG, "cannot remove '" .. app_name .. "': ui_appLayouts unavailable")
        return false
    end
    local blocked = layout_ui_blocked_by(api)
    if blocked then
        defer(app_name, "remove", blocked)
        return false
    end
    clear_deferred(app_name)
    local carrying = layouts_carrying(api, app_name)
    if #carrying == 0 then
        return true
    end
    local cleaned = {}
    for _, layout in ipairs(carrying) do
        if remove_from_layout(api, layout, app_name) then
            cleaned[#cleaned + 1] = tostring(layout.filename)
        end
    end
    if #cleaned == 0 then
        log("W", LOG_TAG, "removeApp refused every instance of '" .. app_name .. "'")
        return false
    end
    notify_layouts_changed()
    log("I", LOG_TAG, "removed '" .. app_name .. "' from " .. #cleaned .. " layout(s): "
        .. table.concat(cleaned, ", "))
    return #cleaned == #carrying
end

-- Take every BeamComp app out of every layout on disk, in one pass and one log line naming what went and from
-- where. The session boundary (round 2 of the track editor, 2026-12-04): at a join BeamMP activates the mod again,
-- and the UI reloads every app that is still MOUNTED from a layout over its unfinished first load, which ends in
-- the game's red compile box (`missing in moduleCache`). An app of ours is only of use inside a session, so none
-- stays on a layout past it, a manual copy included. Each app goes through the remove path's own rules: the
-- HUD-apps UI's window defers it like any remove (M.step replays it), and a call that gets through clears the app's
-- pending intent. Returns whether every app is off every layout now.
local function do_sweep(reason)
    local api = layout_api()
    if not api then
        log("W", LOG_TAG, "cannot sweep the BeamComp apps (" .. reason .. "): ui_appLayouts unavailable")
        return false
    end
    local blocked = layout_ui_blocked_by(api)
    if blocked then
        for _, app_name in ipairs(BEAMCOMP_APPS) do
            defer(app_name, "remove", blocked)
        end
        log("I", LOG_TAG, "sweep of the BeamComp apps deferred (" .. reason .. "): " .. blocked)
        return false
    end
    local removed, refused = {}, {}
    for _, app_name in ipairs(BEAMCOMP_APPS) do
        clear_deferred(app_name)
        for _, layout in ipairs(layouts_carrying(api, app_name)) do
            local where = app_name .. " from " .. tostring(layout.filename)
            if remove_from_layout(api, layout, app_name) then
                removed[#removed + 1] = where
            else
                refused[#refused + 1] = where
            end
        end
    end
    if #removed > 0 then
        notify_layouts_changed()
    end
    local line = "BeamComp apps swept off every layout (" .. reason .. "): "
        .. (#removed > 0 and ("removed " .. table.concat(removed, ", ")) or "none was on a layout")
    if #refused > 0 then
        log("W", LOG_TAG, line .. "; removeApp refused " .. table.concat(refused, ", "))
        return false
    end
    log("I", LOG_TAG, line)
    return true
end

-- ===== deferred replay (see the header) ==================================================

local function replay_one(app_name, action)
    log("I", LOG_TAG, "replaying deferred " .. action .. " of '" .. app_name
        .. "' (HUD-apps UI released the layout)")
    if action == "add" then
        return do_ensure_visible(app_name)
    end
    if action == "reset" then
        -- The button's own path, one app wide: the guard is rechecked there and the log line names the
        -- layout that was actually written. No second way of resetting exists.
        return do_reset_layout({app_name}).status == "reset"
    end
    return do_remove(app_name)
end

-- Retry every call the HUD-apps UI swallowed, once it is out of the way. The book is taken first, so
-- a replayed call that finds the UI busy again simply re-defers itself; each replay is isolated, so
-- one failing app cannot strand the others.
local function replay_deferred()
    local api = layout_api()
    if not api then
        deferred = nil
        return
    end
    if layout_ui_blocked_by(api) then
        return
    end
    local todo = deferred
    deferred = nil
    for app_name, action in pairs(todo) do
        local ok, err = pcall(replay_one, app_name, action)
        if not ok then
            log("W", LOG_TAG, "replay of " .. action .. " '" .. app_name .. "' failed: "
                .. tostring(err))
        end
    end
end

-- Public, crash-proof entry points (see the defensive-posture note in the header).

-- Per-frame tick from init.lua's onUpdate. One nil check while nothing is pending.
function M.step()
    if not deferred then
        return
    end
    local ok, err = pcall(replay_deferred)
    if not ok then
        log("W", LOG_TAG, "deferred replay failed: " .. tostring(err))
    end
end

-- Whether the UI shows the HUD apps on the route the player is on, read the way the UI itself decides
-- it: the current router entry's resolved `ui.uiApps.shown` is the very field
-- ui/entrypoints/main/globalRouter.js emitUiAppsRouteUpdate hands to the apps store
-- (ui-vue/src/modules/apps/appLayoutsStore.js), which unmounts the whole apps overlay when it is false
-- (UiAppsOverlay.vue v-if). A route that sets nothing inherits the router default {shown = false}
-- (ui/router/constants.lua UiAppsDefaults) -- the vehicle config menu and its parts / tuning / paint
-- children are such routes, so the HUD apps, and every BeamComp app with them, are gone while it is open.
--
-- Returns (shown, route) when the router answers, or (nil, why) when it cannot: no router, no current
-- route, or an entry without the field. nil is "unknown", never "hidden" -- the caller keeps what it did
-- before the router could be asked. No route name list anywhere: route strings are engine strings the
-- engine never validates, and this field is what the engine itself reads.
function M.hud_apps_shown()
    local ok, shown, route = pcall(function()
        local entry, why = current_ui_entry()
        if not entry then
            return nil, why
        end
        local resolved = type(entry.resolved) == "table" and entry.resolved or nil
        local ui = resolved and type(resolved.ui) == "table" and resolved.ui or nil
        local apps = ui and type(ui.uiApps) == "table" and ui.uiApps or nil
        local name = entry_route_name(entry) or "unnamed route"
        if not apps or type(apps.shown) ~= "boolean" then
            return nil, "route " .. name .. " carries no ui.uiApps.shown"
        end
        return apps.shown, name
    end)
    if not ok then
        return nil, "reading the route failed: " .. tostring(shown)
    end
    return shown, route
end

-- Whether a layout write would be swallowed right now. The seam checks this itself; public so the
-- state is readable from the GE console as beamcomp_init.uilayout.is_layout_ui_open().
function M.is_layout_ui_open()
    local api = layout_api()
    if not api then
        return false
    end
    local ok, reason = pcall(layout_ui_blocked_by, api)
    return ok and reason ~= nil
end

function M.ensure_visible(app_name)
    if type(app_name) ~= "string" or app_name == "" then
        return false
    end
    local ok, shown = pcall(do_ensure_visible, app_name)
    if not ok then
        log("W", LOG_TAG, "ensure_visible('" .. app_name .. "') failed: " .. tostring(shown))
        return false
    end
    return shown == true
end

function M.remove(app_name)
    if type(app_name) ~= "string" or app_name == "" then
        return false
    end
    local ok, removed = pcall(do_remove, app_name)
    if not ok then
        log("W", LOG_TAG, "remove('" .. app_name .. "') failed: " .. tostring(removed))
        return false
    end
    return removed == true
end

-- Put every BeamComp window back to the size and position its own app.json describes, in the current
-- layout only. Returns do_reset_layout's result table; a throw becomes "failed" rather than
-- "unavailable", because by then the layout system had answered and it is the write that did not
-- happen.
-- Every BeamComp app off every layout, at the session's edges (init.lua: extension load, leaving the level,
-- extension unload). `reason` names the edge in the log line.
function M.sweep(reason)
    local ok, swept = pcall(do_sweep, tostring(reason))
    if not ok then
        log("W", LOG_TAG, "sweep(" .. tostring(reason) .. ") failed: " .. tostring(swept))
        return false
    end
    return swept == true
end

function M.reset_to_defaults()
    local ok, result = pcall(do_reset_layout, BEAMCOMP_APPS)
    if not ok then
        log("W", LOG_TAG, "reset_to_defaults() failed: " .. tostring(result))
        return {status = "failed"}
    end
    return result
end

return M
