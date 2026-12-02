// UI -> GE calls for every BeamComp Vue app (ADR-0068). The one copy of what each Angular app carried as
// geLua / geLuaArg / geLuaArgs / geLuaNum / geCall.
//
// The payload strings are byte-identical to the Angular apps': the panels call `beamcomp_init.<fn>(<args>)`,
// the HUD and the controls window `if beamcomp_init then beamcomp_init.<fn>(<args>) end`, every string argument
// single-quoted with backslash and single quote escaped. Each app keeps the form it had.
//
// The channel is the bridge's `api.engineLua`, the object the Angular apps reached as the global `bngApi`
// (ui/lib/int/vueService.js sets window.bngApi = window.bridge.api). Without a callback it sends the statement as
// is; the bridge's `lua.*` proxy cannot reach beamcomp_init, and its promise form wraps the code in an
// expression, which an `if ... end` statement is not. Inert when the bridge is missing, never throws.

import { useBridge } from '@/bridge';

function bridgeApi() {
    try {
        const api = useBridge().api;
        return api && typeof api.engineLua === 'function' ? api : null;
    } catch {
        return null;
    }
}

// One Lua statement to GE, exactly as given. Returns whether it was handed over.
export function engineLua(code) {
    const api = bridgeApi();
    if (!api) {
        return false;
    }
    api.engineLua(code);
    return true;
}

// A single-quoted Lua string literal. Line breaks pass through: a caller whose text may carry one runs it
// through oneLine first (every log note does), because a raw line break inside a Lua string is a syntax error
// and the whole call would be lost.
export function luaQuote(value) {
    return `'${String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}

// Line breaks become a space. For a note whose text is not ours alone, such as an exception's message.
export function oneLine(text) {
    return String(text).replace(/[\r\n]+/g, ' ');
}

export function callInit(fn, ...args) {
    return engineLua(`beamcomp_init.${fn}(${args.map(luaQuote).join(', ')})`);
}

export function callInitIfLoaded(fn, ...args) {
    return engineLua(`if beamcomp_init then beamcomp_init.${fn}(${args.map(luaQuote).join(', ')}) end`);
}

// beamcomp_init.<fn>(<number>), unquoted; a value that is not a finite number sends nothing.
export function callInitNumber(fn, value) {
    const number = Number(value);
    if (!Number.isFinite(number)) {
        return false;
    }
    return engineLua(`beamcomp_init.${fn}(${number})`);
}
