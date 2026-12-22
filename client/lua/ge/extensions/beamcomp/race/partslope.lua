-- BeamComp -- the slope of the ground under a custom track's part (ADR-0069 amendment 2026-12-22, round 2).
--
-- Lives at lua/ge/extensions/beamcomp/race/partslope.lua inside the client mod zip. Target: client GE (LuaJIT 5.1).
-- Stateless, no engine calls: the caller hands in `surface` (x, y, hint, window) -> the height of the surface met from
-- `window` metres above `hint` downwards, or nil for none (race/partscene.lua surface_z). It is asked in the track editor
-- only. What it finds is stored in the track, so the race never measures (race/trackparts.lua).
--
-- The car's footprint in race/placement.lua cannot be used here: a part is measured under its own box, and beside a wall,
-- over a kerb or at the edge of a bridge some of that box is over something that is not its ground. So many points are
-- read, and the plane most of them agree on counts. Where they do not agree there is no slope, and the part stands upright.

local M = {}

-- The middle of the footprint is looked for this far above and below the part's spot, in metres.
local SPOT_REACH = 0.5
-- A point further up or down than it is away from the middle is not the part's ground: rise per metre, and the slope a
-- part follows at most.
local MAX_RISE = 1.0
-- The least a footprint reaches from its middle, in metres: under a thin fence the points would lie so close together
-- that a pebble tilts it.
local MIN_REACH = 0.3
-- How far a point may lie off a plane and still belong to it: metres, and metres per metre from the middle.
local TOLERANCE = 0.02
local TOLERANCE_PER_METRE = 0.03
-- Of the points that can be the part's ground, this share has to lie in the plane.
local MIN_SHARE = 0.5
-- Two points whose directions from the middle differ by less than this (the sine) do not make a plane with it.
local MIN_SPREAD = 0.3

-- Where the points lie, as shares of the reach to either side.
local STEPS = {-1, -0.5, 0, 0.5, 1}

local function round(value)
    return math.floor(value + 0.5)
end

local function tolerance(distance)
    return TOLERANCE + TOLERANCE_PER_METRE * distance
end

-- The height of the ground at the middle of a footprint, near `point`, or nil.
local function middle_height(point, surface)
    local height = surface(point.x, point.y, point.z, SPOT_REACH)
    return height and math.abs(height - point.z) <= SPOT_REACH and height or nil
end

-- The ground at (x, y), `distance` from the middle, as its rise over the middle's height, or nil when it is not ground
-- the part stands on.
local function rise_at(x, y, distance, height, surface)
    local limit = distance * MAX_RISE
    local z = surface(x, y, height, limit)
    local rise = z and z - height
    return rise and math.abs(rise) <= limit and rise or nil
end

-- How well the plane rising by gx and gy per metre fits: 1 for a point in it, down to 0 at the tolerance and beyond.
local function score_of(points, gx, gy)
    local score = 0
    for _, point in ipairs(points) do
        local off = (point.rise - gx * point.x - gy * point.y) / point.tolerance
        score = score + math.max(0, 1 - off * off)
    end
    return score
end

-- The plane through the middle that fits the most points best: the level one, or one through two of the points.
local function best_plane(points)
    local best_x, best_y, best = 0, 0, score_of(points, 0, 0)
    for i = 1, #points - 1 do
        for j = i + 1, #points do
            local a, b = points[i], points[j]
            local spread = a.x * b.y - a.y * b.x
            if math.abs(spread) >= MIN_SPREAD * a.distance * b.distance then
                local gx = (a.rise * b.y - b.rise * a.y) / spread
                local gy = (b.rise * a.x - a.rise * b.x) / spread
                local score = score_of(points, gx, gy)
                if score > best + 1e-6 then
                    best_x, best_y, best = gx, gy, score
                end
            end
        end
    end
    return best_x, best_y
end

-- The plane of least squares through the middle and the points that lie in (gx, gy), or nil when they are too few or
-- all in one line.
local function refined(points, gx, gy)
    local count, xx, xy, yy, xr, yr = 0, 0, 0, 0, 0, 0
    for _, point in ipairs(points) do
        if math.abs(point.rise - gx * point.x - gy * point.y) <= point.tolerance then
            count = count + 1
            xx, xy, yy = xx + point.x * point.x, xy + point.x * point.y, yy + point.y * point.y
            xr, yr = xr + point.x * point.rise, yr + point.y * point.rise
        end
    end
    local spread = xx * yy - xy * xy
    if count < math.max(2, #points * MIN_SHARE) or spread <= 1e-6 * (xx + yy) * (xx + yy) then
        return nil
    end
    return (xr * yy - yr * xy) / spread, (yr * xx - xr * xy) / spread
end

-- The slope under a box that stands at `point`: `along` is the unit direction of its long side on the map, `half_long` and
-- `half_wide` are half its sides in metres. Returns the ground's rise per metre towards +X and towards +Y, or nil when
-- there is no plane to stand on.
function M.under_box(point, along, half_long, half_wide, surface)
    local height = middle_height(point, surface)
    if not height then
        return nil
    end
    half_long, half_wide = math.max(MIN_REACH, half_long), math.max(MIN_REACH, half_wide)
    local points = {}
    for _, long_step in ipairs(STEPS) do
        for _, wide_step in ipairs(STEPS) do
            local u, v = long_step * half_long, wide_step * half_wide
            local x, y = along.x * u + along.y * v, along.y * u - along.x * v
            local distance = math.sqrt(u * u + v * v)
            local rise = distance > 0 and rise_at(point.x + x, point.y + y, distance, height, surface)
            if rise then
                points[#points + 1] = {x = x, y = y, rise = rise, distance = distance, tolerance = tolerance(distance)}
            end
        end
    end
    local gx, gy = refined(points, best_plane(points))
    if not gx or gx * gx + gy * gy > MAX_RISE * MAX_RISE then
        return nil
    end
    return gx, gy
end

-- The slope across a row at `point`: the rise per metre towards the unit direction `right`, or nil when the ground on the
-- two sides does not agree on one.
local function across(point, right, half_wide, surface)
    local height = middle_height(point, surface)
    if not height then
        return nil
    end
    local points = {}
    for _, step in ipairs(STEPS) do
        local offset = step * half_wide
        local distance = math.abs(offset)
        local rise = distance > 0
            and rise_at(point.x + right.x * offset, point.y + right.y * offset, distance, height, surface)
        if rise then
            points[#points + 1] = {x = offset, y = 0, rise = rise, tolerance = tolerance(distance)}
        end
    end
    local best_slope, best = 0, score_of(points, 0, 0)
    for _, point_there in ipairs(points) do
        local slope = point_there.rise / point_there.x
        local score = score_of(points, slope, 0)
        if score > best + 1e-6 then
            best_slope, best = slope, score
        end
    end
    local count, xx, xr = 0, 0, 0
    for _, point_there in ipairs(points) do
        if math.abs(point_there.rise - best_slope * point_there.x) <= point_there.tolerance then
            count = count + 1
            xx, xr = xx + point_there.x * point_there.x, xr + point_there.x * point_there.rise
        end
    end
    if count < math.max(2, #points * MIN_SHARE) then
        return nil
    end
    return xr / xx
end

local function median(values)
    table.sort(values)
    return #values % 2 == 1 and values[(#values + 1) / 2] or (values[#values / 2] + values[#values / 2 + 1]) / 2
end

-- The values around index `i` of a list with holes, from `reach` before it to `reach` behind it.
local function around(list, i, reach)
    local values, weights = {}, {}
    for j = i - reach, i + reach do
        if list[j] then
            values[#values + 1] = list[j]
            weights[#weights + 1] = reach + 1 - math.abs(j - i)
        end
    end
    return values, weights
end

-- `slopes` (one per piece, false for none) without the odd one out and evened over the neighbours, so two pieces side by
-- side do not step. A piece without a slope takes its neighbours', and 0 when they have none either.
local function evened(slopes)
    local calm = {}
    for i = 1, #slopes do
        local values = around(slopes, i, 1)
        calm[i] = #values > 0 and median(values) or false
    end
    local result = {}
    for i = 1, #slopes do
        local values, weights = around(calm, i, 2)
        local sum, total = 0, 0
        for k, value in ipairs(values) do
            sum, total = sum + value * weights[k], total + weights[k]
        end
        result[i] = total > 0 and sum / total or 0
    end
    return result
end

-- The slope across a row at each of `middles` (the middles of its pieces on the ground), evened along the row. `right` is
-- the unit direction to the right of the row on the map, `half_wide` half a piece's width in metres.
function M.across_row(middles, right, half_wide, surface)
    half_wide = math.max(MIN_REACH, half_wide)
    local slopes = {}
    for i, point in ipairs(middles) do
        slopes[i] = across(point, right, half_wide, surface) or false
    end
    return evened(slopes)
end

-- A slope as an item stores it: thousandths, or metres of rise per kilometre.
function M.stored(slope)
    return round(slope * 1000)
end

return M
