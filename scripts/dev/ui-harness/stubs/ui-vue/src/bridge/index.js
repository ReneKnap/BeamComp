// Stub of the game's "@/bridge" (ui-vue/src/bridge/index.js): useBridge() hands out the harness world's bridge,
// whose `api.engineLua` records every GE payload and whose `events` is the hook bus.
// Only what BeamComp's apps use is here; importing anything else fails loudly at load time.

function world() {
    const current = globalThis.__bcWorld;
    if (!current) {
        throw new Error('@/bridge stub: no harness world installed');
    }
    return current;
}

export const useBridge = () => world().bridge;
