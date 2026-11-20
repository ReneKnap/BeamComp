// A Lua list as a JavaScript array, at the transition where a push arrives (ADR-0068, CLAUDE.md "An empty Lua
// list arrives in JavaScript as {}"). Lua cannot tell an empty list from an empty map, so every encoder sends
// an empty list as `{}`: truthy, without `.length`, past both `|| []` and a length guard.
//
// A NON-empty non-list becomes [] too and disappears without a sound. That is acceptable because every list GE
// sends is built gap-free with t[#t+1] = ..., and it is why this must never be pointed at a map: normalise the
// value, not the container (configsByModel's values are lists, the map is not).
export function asArray(value) {
    return Array.isArray(value) ? value : [];
}
